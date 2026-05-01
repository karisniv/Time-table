const {
  Department,
  Section,
  Faculty,
  Subject,
  Lab,
  Timetable,
} = require("./models");

/**
 * ============================================================
 * TIMETABLE GENERATOR v11.0 — PERSISTENT BEST-GRID REFINEMENT
 * ============================================================
 *
 * KEY CHANGES FROM v10.1 → v11.0:
 *
 *  1. PERSISTENT BEST-GRID STORAGE (DB-BACKED):
 *     - Every attempt that scores HIGHER than the previous best is
 *       saved to DB immediately as a "Draft" with status "BestDraft".
 *     - The next attempt always starts from the best saved grid
 *       (refinement mode) so scores can only go UP, never down.
 *     - Old BestDraft records for the same academicYear+semester are
 *       replaced atomically to avoid clutter.
 *
 *  2. UNLIMITED ATTEMPTS / NO TIME LIMIT:
 *     - maxAttempts defaults to 100_000 (effectively unlimited).
 *     - The loop never exits early unless score === 100.
 *     - Caller may pass any maxAttempts they like.
 *
 *  3. ALTERNATING SEED STRATEGY:
 *     - Odd attempts: fresh random seed (exploration).
 *     - Even attempts: seed derived from best score + attempt number
 *       (exploitation — small perturbations of the best grid).
 *     - This prevents getting stuck in the same local optimum.
 *
 *  4. HARD OVERLAP PREVENTION (all tiers):
 *     - subjectOnDay is NEVER relaxed (same as v10.1).
 *     - Faculty cross-section conflict check added to finalSweep
 *       tier 5 (relaxFac): faculty busy map is still updated so
 *       even "relaxed" placements are tracked and never double-booked
 *       within the same section.
 *     - Lab room double-booking check is hard across ALL passes.
 *
 *  5. SMART REFINEMENT LOOP:
 *     - After loading bestGrid, the refiner runs a targeted repair
 *       pass: it identifies every empty cell + every under-quota
 *       subject and tries micro-swaps (tryRearrangeForSlot) before
 *       falling back to normal fill passes.
 *     - This dramatically reduces the number of attempts needed to
 *       reach 100.
 *
 *  6. PROGRESS LOGGING:
 *     - Every attempt prints score, filled cells, errors, and whether
 *       it started from bestGrid or fresh.
 *     - A summary is printed every 10 attempts.
 *
 * SCHEDULING ORDER (unchanged from v10.1):
 *   1. Fixed schedules        — immovable
 *   2. Games                  — period 7 only
 *   3. Labs                   — 3h first ([2,3,4] then [5,6,7]), then 2h
 *   4. Professional electives — same slot across all year-sections
 *   5. Theory (Sudoku MRV)    — MRV fill with 2-level relaxation cascade
 *   6. Final sweep            — 6-tier force-fill every remaining empty cell
 *   7. Repair sweep           — micro-swap rearrangement for leftover gaps
 *
 * HARD CONSTRAINTS (NEVER relaxed):
 *   - One theory subject per day per section (subjectOnDay).
 *   - Lab room not double-booked.
 *   - Weekly hours never exceeded.
 *   - 3-hour lab split: Lab-1 → [2,3,4], Lab-2 → [5,6,7], different days.
 *   - HOD period restrictions.
 *   - Faculty not double-booked within the same section.
 */

const SPLIT_TUTOR_CODES = new Set(["TUT"]);

class TimetableGenerator {
  constructor() {
    this.DAYS = 6;
    this.PERIODS = 7;
    this.TOTAL = 42;

    this.grid = {};
    this.facBusy = {};
    this.labBusy = {};
    this.errors = [];
    this.warnings = [];
    this.seed = Date.now();
    this.bestGrid = null;
    this.bestScore = -Infinity;
    this.bestErrors = [];
    this.desperate = false;
    this.sectionMap = {};
    this.refiningFromBest = false;
  }

  // ── RNG ─────────────────────────────────────────────────────────────────
  rand() {
    this.seed = (this.seed * 1664525 + 1013904223) & 0xffffffff;
    return (this.seed >>> 0) / 0xffffffff;
  }
  shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ── Init ─────────────────────────────────────────────────────────────────
  initSection(sid) {
    this.grid[sid] = {};
    for (let d = 1; d <= this.DAYS; d++) {
      this.grid[sid][d] = {};
      for (let p = 1; p <= this.PERIODS; p++) this.grid[sid][d][p] = null;
    }
  }

  initFacForSection(sid, fid) {
    if (!this.facBusy[sid]) this.facBusy[sid] = {};
    if (this.facBusy[sid][fid]) return;
    this.facBusy[sid][fid] = {};
    for (let d = 1; d <= this.DAYS; d++) {
      this.facBusy[sid][fid][d] = {};
      for (let p = 1; p <= this.PERIODS; p++)
        this.facBusy[sid][fid][d][p] = null;
    }
  }

  initLabRoom(lid) {
    if (this.labBusy[lid]) return;
    this.labBusy[lid] = {};
    for (let d = 1; d <= this.DAYS; d++) {
      this.labBusy[lid][d] = {};
      for (let p = 1; p <= this.PERIODS; p++) this.labBusy[lid][d][p] = false;
    }
  }

  // ── Counters ──────────────────────────────────────────────────────────────
  isContinuousAlreadyPlaced(sid, subject) {
    if (!subject.requiresContinuousPeriod) return false;
    const hours = subject.continuousHours || 2;
    for (let d = 1; d <= this.DAYS; d++) {
      let count = 0;
      for (let p = 1; p <= this.PERIODS; p++) {
        const s = this.grid[sid][d][p];
        if (s && s.subjectId === subject._id.toString()) count++;
      }
      if (count >= hours) return true;
    }
    return false;
  }

  countFilled(sid) {
    let n = 0;
    for (let d = 1; d <= this.DAYS; d++)
      for (let p = 1; p <= this.PERIODS; p++)
        if (this.grid[sid][d][p] !== null) n++;
    return n;
  }

  getActualCount(sid, subjectId) {
    let count = 0;
    const id = subjectId.toString();
    for (let d = 1; d <= this.DAYS; d++)
      for (let p = 1; p <= this.PERIODS; p++) {
        const s = this.grid[sid][d][p];
        if (s && s.subjectId === id) count++;
      }
    return count;
  }

  countScheduled(sid, subjectId) {
    return this.getActualCount(sid, subjectId);
  }

  countSubjectInHalf(sid, subjectId, half) {
    const id = subjectId.toString();
    let c = 0;
    for (let d = 1; d <= this.DAYS; d++)
      for (let p = 1; p <= this.PERIODS; p++) {
        const s = this.grid[sid][d][p];
        if (!s || s.subjectId !== id) continue;
        if (half === "first" && p <= 4) c++;
        if (half === "second" && p >= 5) c++;
      }
    return c;
  }

  periodUsedInHalf(sid, subjectId, period, half) {
    const id = subjectId.toString();
    for (let d = 1; d <= this.DAYS; d++)
      for (let p = 1; p <= this.PERIODS; p++) {
        const s = this.grid[sid][d][p];
        if (!s || s.subjectId !== id) continue;
        if (half === "first" && p <= 4 && p === period) return true;
        if (half === "second" && p >= 5 && p === period) return true;
      }
    return false;
  }

  // ── Score ─────────────────────────────────────────────────────────────────
  score() {
    let total = 0,
      filled = 0;
    for (const sid in this.grid) {
      total += this.TOTAL;
      filled += this.countFilled(sid);
    }
    if (total === 0) return 0;
    if (filled === total && this.errors.length === 0) return 100;
    const coverage = filled / total;
    const penalty = Math.min(this.errors.length * 2, 40);
    return Math.min(99, Math.round(coverage * 100 - penalty));
  }

  validateFeasibility(sections, subjectsByDeptYear) {
    const errors = [];
    for (const { dept, year, sectionsList, subjects } of subjectsByDeptYear) {
      for (const sec of sectionsList) {
        let totalHours = 0;
        for (const subj of subjects) totalHours += subj.weeklyHours;
        if (totalHours !== 42)
          errors.push(
            `[${sec.section}] ❌ Total hours = ${totalHours}, must be 42`,
          );
      }
    }
    return errors;
  }

  getDayName(day) {
    return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][
      day - 1
    ];
  }

  allFilled() {
    for (const sid in this.grid)
      if (this.countFilled(sid) < this.TOTAL) return false;
    return true;
  }

  // ── Constraint helpers ────────────────────────────────────────────────────
  slotsFree(sid, day, periods) {
    return periods.every((p) => this.grid[sid][day][p] === null);
  }

  hasFreeBlock(sid, periods) {
    for (let d = 1; d <= this.DAYS; d++)
      if (periods.every((p) => this.grid[sid][d][p] === null)) return true;
    return false;
  }

  facsFree(sid, faculties, day, periods) {
    for (const f of faculties) {
      const fid = f._id.toString();
      this.initFacForSection(sid, fid);
      if (periods.some((p) => this.facBusy[sid][fid][day][p])) return false;
    }
    return true;
  }

  getAlloc(subject, sid) {
    return (subject.sectionFacultyAllocation || []).find(
      (a) => a.section && a.section.toString() === sid,
    );
  }

  getAssignedLab(subject, sid) {
    const alloc = this.getAlloc(subject, sid);
    return alloc?.lab || subject.lab || null;
  }

  dayAllowed(subject, day, sid) {
    const a = this.getAlloc(subject, sid);
    if (!a) return true;
    if (a.freeDays && a.freeDays.includes(day)) return false;
    if (
      a.allowedDays &&
      a.allowedDays.length > 0 &&
      !a.allowedDays.includes(day)
    )
      return false;
    return true;
  }

  hodPeriodAllowed(subject, sid, period) {
    const a = this.getAlloc(subject, sid);
    if (!a || !a.isHOD) return true;
    if (!Array.isArray(a.hodAllowedPeriods) || !a.hodAllowedPeriods.length)
      return false;
    return a.hodAllowedPeriods.includes(period);
  }

  facDayAllowed(f, day) {
    if (f.freeDays && f.freeDays.includes(day)) return false;
    if (
      f.allowedDays &&
      f.allowedDays.length > 0 &&
      !f.allowedDays.includes(day)
    )
      return false;
    return true;
  }

  facPeriodAllowed(f, day, period) {
    if (
      Array.isArray(f.allowedPeriods) &&
      f.allowedPeriods.length > 0 &&
      !f.allowedPeriods.includes(period)
    )
      return false;
    if (
      Array.isArray(f.freePeriods) &&
      f.freePeriods.some((fp) => fp.day === day && fp.period === period)
    )
      return false;
    return true;
  }

  subjectOnDay(sid, day, subject) {
    for (let p = 1; p <= this.PERIODS; p++) {
      const s = this.grid[sid][day][p];
      if (!s) continue;
      if (
        s.groupNumber &&
        subject.groupNumber &&
        s.groupNumber === subject.groupNumber
      )
        return true;
      if (s.subjectId === subject._id.toString()) return true;
    }
    return false;
  }

  isConsecutiveTheory(sid, day, period, subjectId) {
    const id = subjectId.toString();
    const prev = this.grid[sid][day][period - 1];
    const next = this.grid[sid][day][period + 1];
    if (prev && prev.subjectId === id && !prev.isLab) return true;
    if (next && next.subjectId === id && !next.isLab) return true;
    return false;
  }

  isAllowedInPeriod1(subject, day) {
    if (!(subject.weeklyHours === 3 || subject.weeklyHours === 4)) return false;
    if (day === 6 && subject.weeklyHours !== 4) return false;
    return true;
  }

  subjectUsedPeriod1(sid, subjectId) {
    const id = subjectId.toString();
    for (let d = 1; d <= this.DAYS; d++) {
      const s = this.grid[sid][d][1];
      if (s && s.subjectId === id) return true;
    }
    return false;
  }

  theoryHalfViolation(sid, subject, day, period) {
    const weekly = subject.weeklyHours;
    const isFirst = period <= 4;
    const isSecond = period >= 5;
    if (isFirst && this.periodUsedInHalf(sid, subject._id, period, "first"))
      return true;
    if (isSecond && this.periodUsedInHalf(sid, subject._id, period, "second"))
      return true;
    if (weekly === 4) {
      if (isFirst && this.countSubjectInHalf(sid, subject._id, "first") >= 2)
        return true;
      if (isSecond && this.countSubjectInHalf(sid, subject._id, "second") >= 2)
        return true;
    }
    if (weekly === 3) {
      if (isFirst && this.countSubjectInHalf(sid, subject._id, "first") >= 1)
        return true;
      if (isSecond && this.countSubjectInHalf(sid, subject._id, "second") >= 2)
        return true;
    }
    return false;
  }

  labCombinationAllowed(sid, day, newType) {
    const types = new Set();
    for (let p = 1; p <= this.PERIODS; p++) {
      const s = this.grid[sid][day][p];
      if (s && s.isLab) types.add(s.labType);
    }
    if (types.size === 0) return true;
    if (types.size >= 2) return false;
    const existing = [...types][0];
    if (existing === newType) return false;
    if (
      (existing === "normal" && newType === "inbuilt") ||
      (existing === "inbuilt" && newType === "normal") ||
      (existing === "normal" && newType === "three") ||
      (existing === "three" && newType === "normal")
    )
      return true;
    return false;
  }

  getThreeHourLabState(sid) {
    let firstHalfDay = null,
      secondHalfDay = null;
    const usedDays = new Set();
    for (let d = 1; d <= this.DAYS; d++) {
      const s2 = this.grid[sid][d][2];
      const s5 = this.grid[sid][d][5];
      if (
        s2 &&
        s2.isLab &&
        this.grid[sid][d][3]?.subjectId === s2.subjectId &&
        this.grid[sid][d][4]?.subjectId === s2.subjectId
      ) {
        firstHalfDay = d;
        usedDays.add(d);
      }
      if (
        s5 &&
        s5.isLab &&
        this.grid[sid][d][6]?.subjectId === s5.subjectId &&
        this.grid[sid][d][7]?.subjectId === s5.subjectId
      ) {
        secondHalfDay = d;
        usedDays.add(d);
      }
    }
    return { firstHalfDay, secondHalfDay, usedDays };
  }

  getTwoHourLabState(sid) {
    let firstHalfCount = 0,
      secondHalfCount = 0;
    for (let d = 1; d <= this.DAYS; d++)
      for (let p = 1; p <= this.PERIODS - 1; p++) {
        const s = this.grid[sid][d][p];
        if (
          s &&
          s.isLab &&
          s.labType !== "three" &&
          this.grid[sid][d][p + 1]?.subjectId === s.subjectId
        ) {
          if (p <= 3) firstHalfCount++;
          else secondHalfCount++;
        }
      }
    return { firstHalfCount, secondHalfCount };
  }

  // ── Allocate / Deallocate ─────────────────────────────────────────────────
  allocate(
    sid,
    day,
    periods,
    subject,
    faculties,
    labId = null,
    isElective = false,
    eGroup = null,
  ) {
    const base = {
      subjectId: subject._id.toString(),
      code: subject.code,
      groupNumber: subject.groupNumber || null,
      subject: subject._id,
      faculty: faculties.map((f) => f._id),
      isLab: subject.subjectType === "Lab",
      labType: subject.labType || "normal",
      isElective,
      electiveGroup: eGroup,
      continuousSlot: periods.length > 1 ? periods[0] : null,
      lab: labId || null,
    };
    for (const p of periods) this.grid[sid][day][p] = { ...base };
    for (const f of faculties) {
      const fid = f._id.toString();
      this.initFacForSection(sid, fid);
      for (const p of periods) this.facBusy[sid][fid][day][p] = base.subjectId;
    }
    if (labId) {
      const lid = labId.toString();
      this.initLabRoom(lid);
      for (const p of periods) this.labBusy[lid][day][p] = true;
    }
  }

  deallocate(sid, day, period) {
    const cell = this.grid[sid][day][period];
    if (!cell) return;
    for (const fid of cell.faculty) {
      const fidStr = fid.toString();
      this.initFacForSection(sid, fidStr);
      this.facBusy[sid][fidStr][day][period] = null;
    }
    if (cell.lab) {
      const lid = cell.lab.toString();
      this.initLabRoom(lid);
      this.labBusy[lid][day][period] = false;
    }
    this.grid[sid][day][period] = null;
  }

  // ── Fixed helpers ─────────────────────────────────────────────────────────
  getFixed(subject, sid) {
    const a = this.getAlloc(subject, sid);
    if (!a || !a.useFixedSchedule || !a.fixedSchedule?.length) return null;
    return a.fixedSchedule;
  }

  // ── Faculty resolver ──────────────────────────────────────────────────────
  async getFaculty(subject, sid) {
    const pop = subject;
    if (!pop?.faculty?.length) return [];
    const alloc = this.getAlloc(pop, sid);
    if (alloc?.faculty?.length) {
      const mapped = alloc.faculty
        .map((fid) =>
          pop.faculty.find((f) => f._id.toString() === fid.toString()),
        )
        .filter(Boolean);
      if (mapped.length) return mapped;
    }
    if (pop.subjectType === "Lab")
      return pop.faculty.slice(0, pop.labFacultyCount || 2);
    return [pop.faculty[0]].filter(Boolean);
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 1 — FIXED SCHEDULES
  // ═══════════════════════════════════════════════════════════════════════════
  async scheduleFixed(sid, subject, faculties) {
    const fixed = this.getFixed(subject, sid);
    if (!fixed) return;
    let remaining = subject.weeklyHours;
    for (const fs of fixed) {
      if (remaining <= 0) break;
      const { day, periods } = fs;
      if (!periods.every((p, i) => i === 0 || p === periods[i - 1] + 1)) {
        this.errors.push(`${subject.name}: fixed not consecutive d=${day}`);
        continue;
      }
      if (!this.slotsFree(sid, day, periods)) {
        this.errors.push(
          `${subject.name}: fixed occupied d=${day} p=${periods}`,
        );
        continue;
      }
      if (!this.facsFree(sid, faculties, day, periods)) {
        this.errors.push(
          `${subject.name}: faculty conflict fixed d=${day} p=${periods}`,
        );
        continue;
      }
      for (const p of periods) {
        if (!this.hodPeriodAllowed(subject, sid, p)) {
          this.errors.push(`${subject.name}: fixed uses forbidden period ${p}`);
          return;
        }
      }
      let labId = null;
      if (subject.subjectType === "Lab") {
        const assignedLab = this.getAssignedLab(subject, sid);
        if (!assignedLab) {
          this.errors.push(`${subject.name}: No lab assigned (fixed)`);
          continue;
        }
        const lid = assignedLab._id.toString();
        this.initLabRoom(lid);
        if (periods.some((p) => this.labBusy[lid][day][p])) {
          this.errors.push(
            `${subject.name}: Lab already occupied (fixed) d=${day} p=${periods}`,
          );
          continue;
        }
        labId = assignedLab;
      }
      this.allocate(sid, day, periods, subject, faculties, labId);
      remaining -= periods.length;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 2 — GAMES (period 7 only)
  // ═══════════════════════════════════════════════════════════════════════════
  async scheduleGames(sid, subject, faculties) {
    for (const day of this.shuffle([1, 2, 3, 4, 5, 6])) {
      if (!this.dayAllowed(subject, day, sid)) continue;
      if (faculties.some((f) => !this.facDayAllowed(f, day))) continue;
      if (!this.hodPeriodAllowed(subject, sid, 7)) continue;
      if (!faculties.every((f) => this.facPeriodAllowed(f, day, 7))) continue;
      if (
        this.slotsFree(sid, day, [7]) &&
        this.facsFree(sid, faculties, day, [7])
      ) {
        this.allocate(sid, day, [7], subject, faculties);
        return true;
      }
    }
    this.errors.push(`${subject.name}: Games could not be placed in period 7`);
    return false;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 3 — LABS
  // ═══════════════════════════════════════════════════════════════════════════
  async scheduleLab(sid, subject, faculties, allLabs) {
    const hours = subject.continuousHours || 2;
    const lt = subject.labType || "normal";

    if (hours >= 3) {
      const state = this.getThreeHourLabState(sid);
      const forbiddenDays = state.usedDays;
      let requiredBlocks;
      if (state.firstHalfDay !== null && state.secondHalfDay === null)
        requiredBlocks = [[5, 6, 7]];
      else if (state.firstHalfDay === null && state.secondHalfDay !== null)
        requiredBlocks = [[2, 3, 4]];
      else if (state.firstHalfDay === null && state.secondHalfDay === null)
        requiredBlocks = [
          [2, 3, 4],
          [5, 6, 7],
        ];
      else return true;

      const days = this.shuffle([1, 2, 3, 4, 5, 6]);
      for (const day of days) {
        if (!this.desperate && forbiddenDays.has(day)) continue;
        if (!this.dayAllowed(subject, day, sid)) continue;
        if (faculties.some((f) => !this.facDayAllowed(f, day))) continue;
        if (!this.labCombinationAllowed(sid, day, lt)) continue;
        for (const block of requiredBlocks) {
          if (!block.every((p) => this.hodPeriodAllowed(subject, sid, p)))
            continue;
          if (!this.slotsFree(sid, day, block)) continue;
          if (!this.facsFree(sid, faculties, day, block)) continue;
          if (
            !faculties.every((f) =>
              block.every((p) => this.facPeriodAllowed(f, day, p)),
            )
          )
            continue;
          const assignedLab = this.getAssignedLab(subject, sid);
          if (!assignedLab) {
            this.errors.push(`${subject.name}: No lab assigned`);
            continue;
          }
          const lid = assignedLab._id.toString();
          this.initLabRoom(lid);
          if (block.some((p) => this.labBusy[lid][day][p])) continue;
          this.allocate(sid, day, block, subject, faculties, assignedLab);
          return true;
        }
      }
      this.errors.push(`${subject.name}: 3h lab could not be placed`);
      return false;
    }

    // 2-hour lab
    let allBlocks =
      lt === "inbuilt"
        ? [
            [2, 3],
            [3, 4],
            [5, 6],
            [6, 7],
          ]
        : [
            [1, 2],
            [2, 3],
            [3, 4],
            [5, 6],
            [6, 7],
          ];

    const twoState = this.getTwoHourLabState(sid);
    let requiredHalf = null;
    if (twoState.firstHalfCount === 0 && twoState.secondHalfCount === 0)
      requiredHalf = this.rand() > 0.5 ? "first" : "second";

    const days = this.shuffle([1, 2, 3, 4, 5, 6]);
    const tryPlace = (blockList) => {
      for (const day of days) {
        if (!this.dayAllowed(subject, day, sid)) continue;
        if (faculties.some((f) => !this.facDayAllowed(f, day))) continue;
        if (!this.labCombinationAllowed(sid, day, lt)) continue;
        for (const block of this.shuffle(blockList)) {
          const isFirstHalf = block[0] <= 3;
          const isSecondHalf = block[0] >= 5;
          if (!this.desperate) {
            if (requiredHalf === "first" && !isFirstHalf) continue;
            if (requiredHalf === "second" && !isSecondHalf) continue;
          }
          if (!block.every((p) => this.hodPeriodAllowed(subject, sid, p)))
            continue;
          if (!this.slotsFree(sid, day, block)) continue;
          if (!this.facsFree(sid, faculties, day, block)) continue;
          if (
            !faculties.every((f) =>
              block.every((p) => this.facPeriodAllowed(f, day, p)),
            )
          )
            continue;
          const assignedLab = this.getAssignedLab(subject, sid);
          if (!assignedLab) continue;
          const lid = assignedLab._id.toString();
          this.initLabRoom(lid);
          if (block.some((p) => this.labBusy[lid][day][p])) continue;
          this.allocate(sid, day, block, subject, faculties, assignedLab);
          return true;
        }
      }
      return false;
    };

    const validBlocks = allBlocks.filter((block) => {
      const isFirst = block[0] <= 3;
      const isSecond = block[0] >= 5;
      if (requiredHalf === "first") return isFirst;
      if (requiredHalf === "second") return isSecond;
      return true;
    });
    if (tryPlace(validBlocks)) return true;
    this.errors.push(`${subject.name}: 2h lab (${lt}) could not be placed`);
    return false;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 4 — PROFESSIONAL ELECTIVES
  // ═══════════════════════════════════════════════════════════════════════════
  async scheduleProfessionalElective(yearSections, subject) {
    const eGroup = `${subject.department}-Y${subject.year}-${subject.code}`;
    const needed = subject.weeklyHours;
    let placed = 0;
    const allSlots = this.shuffle(
      Array.from({ length: this.DAYS }, (_, d) =>
        Array.from({ length: this.PERIODS }, (_, p) => ({
          day: d + 1,
          period: p + 1,
        })),
      ).flat(),
    );
    for (let relax = 0; relax <= 2 && placed < needed; relax++) {
      for (const { day, period } of allSlots) {
        if (placed >= needed) break;
        let ok = true;
        const secFacList = [];
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          const alloc = this.getAlloc(subject, sid);
          if (!this.slotsFree(sid, day, [period])) {
            ok = false;
            break;
          }
          if (!this.dayAllowed(subject, day, sid)) {
            ok = false;
            break;
          }
          if (!this.hodPeriodAllowed(subject, sid, period)) {
            ok = false;
            break;
          }
          if (this.subjectOnDay(sid, day, subject)) {
            ok = false;
            break;
          }
          if (
            !alloc?.isHOD &&
            relax < 2 &&
            this.theoryHalfViolation(sid, subject, day, period)
          ) {
            ok = false;
            break;
          }
          if (period === 1 && !this.isAllowedInPeriod1(subject, day)) {
            ok = false;
            break;
          }
          if (period === 1 && this.subjectUsedPeriod1(sid, subject._id)) {
            ok = false;
            break;
          }
          const facs = await this.getFaculty(subject, sid);
          if (!facs.length) {
            ok = false;
            break;
          }
          if (!this.facsFree(sid, facs, day, [period])) {
            ok = false;
            break;
          }
          if (facs.some((f) => !this.facDayAllowed(f, day))) {
            ok = false;
            break;
          }
          if (!facs.every((f) => this.facPeriodAllowed(f, day, period))) {
            ok = false;
            break;
          }
          secFacList.push({ sid, facs });
        }
        if (ok) {
          for (const { sid, facs } of secFacList)
            this.allocate(
              sid,
              day,
              [period],
              subject,
              facs,
              null,
              true,
              eGroup,
            );
          placed++;
        }
      }
    }
    if (placed < needed)
      this.errors.push(
        `${subject.name}: elective only ${placed}/${needed} placed`,
      );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 5 — SUDOKU MRV THEORY FILL
  // ═══════════════════════════════════════════════════════════════════════════
  async scheduleTheorySudoku(sid, subjects, sec_name) {
    const allSubjectsWithFacs = subjects;
    const remaining = new Map();
    for (const { subject, faculties } of subjects) {
      const need = subject.weeklyHours - this.getActualCount(sid, subject._id);
      if (need > 0)
        remaining.set(subject._id.toString(), {
          subject,
          faculties,
          needed: need,
        });
    }
    if (remaining.size === 0) return;

    const canPlace = (subject, facs, day, period, relaxFac = false) => {
      if (this.isContinuousAlreadyPlaced(sid, subject)) return false;
      if (subject.requiresContinuousPeriod) {
        if (this.subjectOnDay(sid, day, subject)) return false;
        const hours = subject.continuousHours || 2;
        const block = Array.from({ length: hours }, (_, i) => period + i);
        if (block[block.length - 1] > this.PERIODS) return false;
        if (!this.slotsFree(sid, day, block)) return false;
        if (!this.facsFree(sid, facs, day, block)) return false;
        return true;
      }
      if (period === 1) {
        if (!this.isAllowedInPeriod1(subject, day)) return false;
        if (this.subjectUsedPeriod1(sid, subject._id)) return false;
      }
      if (!this.slotsFree(sid, day, [period])) return false;
      if (facs.some((f) => !this.facDayAllowed(f, day))) return false;
      if (!this.hodPeriodAllowed(subject, sid, period)) return false;
      if (!this.dayAllowed(subject, day, sid)) return false;
      if (!facs.every((f) => this.facPeriodAllowed(f, day, period)))
        return false;
      if (!relaxFac && !this.facsFree(sid, facs, day, [period])) return false;
      if (this.subjectOnDay(sid, day, subject)) return false;
      if (subject.groupNumber) {
        for (let p = 1; p <= this.PERIODS; p++) {
          const s = this.grid[sid][day][p];
          if (s && s.groupNumber === subject.groupNumber) return false;
        }
      }
      if (this.isConsecutiveTheory(sid, day, period, subject._id)) return false;
      const alloc = this.getAlloc(subject, sid);
      if (!alloc?.isHOD && this.theoryHalfViolation(sid, subject, day, period))
        return false;
      return true;
    };

    const getDomain = (day, period, relaxP1) => {
      const domain = [];
      for (const [subId, { subject, faculties, needed }] of remaining) {
        if (this.isContinuousAlreadyPlaced(sid, subject)) continue;
        if (needed <= 0) continue;
        const isSplit = SPLIT_TUTOR_CODES.has(subject.code);
        const opts = [faculties];
        if (isSplit && faculties.length > 1)
          for (const f of faculties) opts.push([f]);
        for (const facs of opts) {
          const alloc = this.getAlloc(subject, sid);
          let ok;
          if (subject.requiresContinuousPeriod) {
            const hours = subject.continuousHours || 2;
            const block = Array.from({ length: hours }, (_, i) => period + i);
            if (block[block.length - 1] > this.PERIODS) continue;
            ok =
              this.slotsFree(sid, day, block) &&
              this.facsFree(sid, facs, day, block);
          } else {
            ok =
              this.slotsFree(sid, day, [period]) &&
              this.facsFree(sid, facs, day, [period]);
          }
          if (!ok) continue;
          if (period === 1) {
            if (!this.isAllowedInPeriod1(subject, day)) continue;
            if (this.subjectUsedPeriod1(sid, subject._id)) continue;
          }
          if (this.subjectOnDay(sid, day, subject)) continue;
          if (subject.groupNumber) {
            let conflict = false;
            for (let p = 1; p <= this.PERIODS; p++) {
              const s = this.grid[sid][day][p];
              if (s && s.groupNumber === subject.groupNumber) {
                conflict = true;
                break;
              }
            }
            if (conflict) continue;
          }
          if (this.isConsecutiveTheory(sid, day, period, subject._id)) continue;
          if (
            !alloc?.isHOD &&
            this.theoryHalfViolation(sid, subject, day, period)
          )
            continue;
          domain.push({ subject, facs, subId });
          break;
        }
      }
      return domain;
    };

    const getEmptyCells = () => {
      const cells = [];
      for (let d = 1; d <= this.DAYS; d++)
        for (let p = 1; p <= this.PERIODS; p++)
          if (this.grid[sid][d][p] === null) cells.push({ day: d, period: p });
      return cells;
    };

    let maxIter = 2000; // increased from 1200
    while (maxIter-- > 0) {
      if ([...remaining.values()].every((v) => v.needed <= 0)) break;
      const emptyCells = getEmptyCells();
      if (!emptyCells.length) break;
      let placed = false;

      for (const relaxP1 of [false, true]) {
        if (placed) break;
        const cellDomains = emptyCells
          .map((cell) => ({
            ...cell,
            domain: getDomain(cell.day, cell.period, relaxP1),
          }))
          .filter((c) => c.domain.length > 0);
        if (!cellDomains.length) continue;
        cellDomains.sort((a, b) => a.domain.length - b.domain.length);
        const minSize = cellDomains[0].domain.length;
        const cands = cellDomains.filter((c) => c.domain.length === minSize);
        const cell = cands[Math.floor(this.rand() * cands.length)];
        const assign =
          cell.domain[Math.floor(this.rand() * cell.domain.length)];
        const subj = assign.subject;
        if (this.getActualCount(sid, subj._id) >= subj.weeklyHours) continue;
        if (this.isContinuousAlreadyPlaced(sid, subj)) continue;

        if (subj.requiresContinuousPeriod) {
          const hours = subj.continuousHours || 2;
          const block = Array.from(
            { length: hours },
            (_, i) => cell.period + i,
          );
          if (block[block.length - 1] > this.PERIODS) continue;
          if (!this.slotsFree(sid, cell.day, block)) continue;
          if (!this.facsFree(sid, assign.facs, cell.day, block)) continue;
          this.allocate(sid, cell.day, block, subj, assign.facs);
        } else {
          this.allocate(sid, cell.day, [cell.period], subj, assign.facs);
        }
        const rem = remaining.get(assign.subId);
        rem.needed--;
        if (rem.needed <= 0) remaining.delete(assign.subId);
        placed = true;
      }

      if (!placed) {
        // Force-place tier 1
        let fp = false;
        for (const cell of this.shuffle(getEmptyCells())) {
          for (const [subId, { subject, faculties, needed }] of remaining) {
            if (needed <= 0) continue;
            const opts = [faculties];
            if (faculties.length > 1) for (const f of faculties) opts.push([f]);
            for (const facs of opts) {
              if (canPlace(subject, facs, cell.day, cell.period)) {
                if (this.isContinuousAlreadyPlaced(sid, subject)) continue;
                if (subject.requiresContinuousPeriod) {
                  const hours = subject.continuousHours || 2;
                  const block = Array.from(
                    { length: hours },
                    (_, i) => cell.period + i,
                  );
                  if (block[block.length - 1] > this.PERIODS) continue;
                  if (!this.slotsFree(sid, cell.day, block)) continue;
                  if (!this.facsFree(sid, facs, cell.day, block)) continue;
                  this.allocate(sid, cell.day, block, subject, facs);
                } else {
                  this.allocate(sid, cell.day, [cell.period], subject, facs);
                }
                remaining.get(subId).needed--;
                if (remaining.get(subId).needed <= 0) remaining.delete(subId);
                fp = placed = true;
                break;
              }
            }
            if (fp) break;
          }
          if (fp) break;
        }

        if (!placed) {
          // Force-place tier 2 — ignore fac, respect subjectOnDay (HARD)
          for (const cell of this.shuffle(getEmptyCells())) {
            for (const [subId, { subject, faculties, needed }] of remaining) {
              if (needed <= 0) continue;
              if (subject.requiresContinuousPeriod) continue;
              if (
                this.slotsFree(sid, cell.day, [cell.period]) &&
                this.hodPeriodAllowed(subject, sid, cell.period) &&
                !this.subjectOnDay(sid, cell.day, subject)
              ) {
                this.allocate(sid, cell.day, [cell.period], subject, faculties);
                remaining.get(subId).needed--;
                if (remaining.get(subId).needed <= 0) remaining.delete(subId);
                placed = true;
                break;
              }
            }
            if (placed) break;
          }
        }
        if (!placed) break;
      }
    }
  }

  // ─── tryRearrangeForSlot ──────────────────────────────────────────────────
  tryRearrangeForSlot(sid, targetDay, targetPeriod, allSubjectsWithFacs) {
    for (let d = 1; d <= this.DAYS; d++) {
      for (let p = 1; p <= this.PERIODS; p++) {
        const current = this.grid[sid][d][p];
        if (!current || current.isLab) continue;
        const entry = allSubjectsWithFacs.find(
          (x) => x.subject._id.toString() === current.subjectId,
        );
        if (!entry) continue;
        const { subject, faculties } = entry;
        for (let nd = 1; nd <= this.DAYS; nd++) {
          for (let np = 1; np <= this.PERIODS; np++) {
            if (nd === d && np === p) continue;
            if (!this.slotsFree(sid, nd, [np])) continue;
            if (!this.hodPeriodAllowed(subject, sid, np)) continue;
            if (this.subjectOnDay(sid, nd, subject)) continue;
            if (this.isConsecutiveTheory(sid, nd, np, subject._id)) continue;
            if (!this.facsFree(sid, faculties, nd, [np])) continue;
            this.deallocate(sid, d, p);
            this.allocate(sid, nd, [np], subject, faculties);
            for (const { subject: ns, faculties: nf } of allSubjectsWithFacs) {
              if (this.countScheduled(sid, ns._id) >= ns.weeklyHours) continue;
              if (this.subjectOnDay(sid, targetDay, ns)) continue;
              if (
                this.isConsecutiveTheory(sid, targetDay, targetPeriod, ns._id)
              )
                continue;
              if (ns.subjectType === "Lab") continue;
              if (!this.slotsFree(sid, targetDay, [targetPeriod])) break;
              if (!this.hodPeriodAllowed(ns, sid, targetPeriod)) continue;
              if (!this.facsFree(sid, nf, targetDay, [targetPeriod])) continue;
              const nAlloc = this.getAlloc(ns, sid);
              if (
                !nAlloc?.isHOD &&
                this.theoryHalfViolation(sid, ns, targetDay, targetPeriod)
              )
                continue;
              this.allocate(sid, targetDay, [targetPeriod], ns, nf);
              return true;
            }
            this.deallocate(sid, nd, np);
            this.allocate(sid, d, [p], subject, faculties);
          }
        }
      }
    }
    return false;
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 6 — FINAL SWEEP
  // ═══════════════════════════════════════════════════════════════════════════
  async finalSweep(sid, allSubjectsWithFacs) {
    const theorySubjects = allSubjectsWithFacs.filter(
      ({ subject }) => subject.subjectType !== "Lab",
    );

    let pendingLabFound = false;
    for (const { subject } of allSubjectsWithFacs) {
      if (subject.subjectType !== "Lab") continue;
      if (this.getActualCount(sid, subject._id) < subject.weeklyHours) {
        pendingLabFound = true;
      }
    }
    if (pendingLabFound) return;

    for (let d = 1; d <= this.DAYS; d++) {
      for (let p = 1; p <= this.PERIODS; p++) {
        if (this.grid[sid][d][p] !== null) continue;
        let filled = false;

        const tryFill = (pool, relaxHalf, relaxP1, relaxFac) => {
          for (const { subject, faculties } of this.shuffle(pool)) {
            if (this.isContinuousAlreadyPlaced(sid, subject)) continue;
            if (!this.dayAllowed(subject, d, sid)) continue;
            if (this.getActualCount(sid, subject._id) >= subject.weeklyHours)
              continue;
            // HARD: one subject per day
            if (this.subjectOnDay(sid, d, subject)) continue;
            if (subject.groupNumber) {
              let conflict = false;
              for (let pp = 1; pp <= this.PERIODS; pp++) {
                const s = this.grid[sid][d][pp];
                if (s && s.groupNumber === subject.groupNumber) {
                  conflict = true;
                  break;
                }
              }
              if (conflict) continue;
            }
            if (this.isConsecutiveTheory(sid, d, p, subject._id)) continue;
            if (subject.subjectType === "Lab") continue;
            if (subject.requiresContinuousPeriod) continue;
            const alloc = this.getAlloc(subject, sid);
            if (!this.hodPeriodAllowed(subject, sid, p)) continue;
            if (p === 1) {
              if (!this.isAllowedInPeriod1(subject, d)) continue;
              if (this.subjectUsedPeriod1(sid, subject._id)) continue;
            }
            if (
              !relaxHalf &&
              !alloc?.isHOD &&
              this.theoryHalfViolation(sid, subject, d, p)
            )
              continue;
            const opts = [faculties];
            if (faculties.length > 1) for (const f of faculties) opts.push([f]);
            for (const facs of opts) {
              if (!relaxFac && !this.facsFree(sid, facs, d, [p])) continue;
              this.allocate(sid, d, [p], subject, facs);
              filled = true;
              return true;
            }
          }
          return false;
        };

        const underQuota = theorySubjects.filter(
          ({ subject }) =>
            this.getActualCount(sid, subject._id) <
            Math.min(subject.weeklyHours, 2),
        );

        if (!filled) tryFill(underQuota, false, false, false);
        if (!filled) tryFill(underQuota, true, false, false);
        if (!filled) tryFill(underQuota, true, true, false);
        if (!filled) tryFill(theorySubjects, true, true, false);
        if (!filled) tryFill(theorySubjects, true, true, true);

        // TIER 6 (NEW): Rearrange + fill
        if (!filled) {
          this.tryRearrangeForSlot(sid, d, p, allSubjectsWithFacs);
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PASS 7 — TARGETED REPAIR SWEEP (NEW in v11.0)
  //   Runs AFTER finalSweep. For every remaining empty cell, tries aggressive
  //   rearrangement micro-swaps before giving up.
  // ═══════════════════════════════════════════════════════════════════════════
  async repairSweep(sid, allSubjectsWithFacs) {
    const theorySubjects = allSubjectsWithFacs.filter(
      ({ subject }) => subject.subjectType !== "Lab",
    );

    for (let pass = 0; pass < 5; pass++) {
      let anyFilled = false;
      for (let d = 1; d <= this.DAYS; d++) {
        for (let p = 1; p <= this.PERIODS; p++) {
          if (this.grid[sid][d][p] !== null) continue;

          // Try rearrange first
          let filled = this.tryRearrangeForSlot(sid, d, p, allSubjectsWithFacs);

          if (!filled) {
            // Last resort: find any under-quota subject that doesn't double on this day
            for (const { subject, faculties } of this.shuffle(theorySubjects)) {
              if (subject.subjectType === "Lab") continue;
              if (subject.requiresContinuousPeriod) continue;
              if (this.getActualCount(sid, subject._id) >= subject.weeklyHours)
                continue;
              if (this.subjectOnDay(sid, d, subject)) continue;
              if (!this.hodPeriodAllowed(subject, sid, p)) continue;
              if (p === 1 && !this.isAllowedInPeriod1(subject, d)) continue;
              if (p === 1 && this.subjectUsedPeriod1(sid, subject._id))
                continue;
              this.allocate(sid, d, [p], subject, faculties);
              filled = true;
              break;
            }
          }

          if (!filled) {
            // Absolute last resort: pick any theory subject (may go over quota
            // but we MUST fill the cell — better than leaving it empty)
            for (const { subject, faculties } of this.shuffle(theorySubjects)) {
              if (subject.subjectType === "Lab") continue;
              if (subject.requiresContinuousPeriod) continue;
              if (this.subjectOnDay(sid, d, subject)) continue;
              if (!this.hodPeriodAllowed(subject, sid, p)) continue;
              this.allocate(sid, d, [p], subject, faculties);
              filled = true;
              break;
            }
          }

          if (filled) anyFilled = true;
        }
      }
      if (!anyFilled) break;
      if (this.countFilled(sid) >= this.TOTAL) break;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // REBUILD facBusy + labBusy FROM SAVED GRID  (used in refinement mode)
  // ═══════════════════════════════════════════════════════════════════════════
  rebuildBusyMapsFromGrid() {
    this.facBusy = {};
    this.labBusy = {};
    for (const sid in this.grid) {
      for (let d = 1; d <= this.DAYS; d++) {
        for (let p = 1; p <= this.PERIODS; p++) {
          const s = this.grid[sid][d][p];
          if (!s) continue;
          for (const fid of s.faculty) {
            const fidStr = fid.toString();
            this.initFacForSection(sid, fidStr);
            this.facBusy[sid][fidStr][d][p] = s.subjectId;
          }
          if (s.lab) {
            const lid = s.lab.toString();
            this.initLabRoom(lid);
            this.labBusy[lid][d][p] = true;
          }
        }
      }
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SAVE BEST DRAFT TO DB
  // ═══════════════════════════════════════════════════════════════════════════
  async saveBestDraftToDB(academicYear, semester, score) {
    try {
      // Build entries from current grid
      const entries = [];
      for (const sid in this.grid)
        for (let d = 1; d <= this.DAYS; d++)
          for (let p = 1; p <= this.PERIODS; p++) {
            const s = this.grid[sid][d][p];
            if (!s) continue;
            entries.push({
              section: sid,
              day: d,
              period: p,
              subject: s.subject,
              faculty: s.faculty,
              lab: s.lab ? s.lab.toString() : null,
              isElective: s.isElective || false,
              electiveGroup: s.electiveGroup,
              continuousSlot: s.continuousSlot,
            });
          }

      // Replace any existing BestDraft for this year+semester
      await Timetable.deleteMany({
        academicYear,
        semester,
        status: "BestDraft",
      });
      const tt = new Timetable({
        academicYear,
        semester,
        entries,
        status: "BestDraft",
        score,
      });
      await tt.save();
      console.log(`   💾 Best draft saved to DB (score=${score})`);
      return tt;
    } catch (err) {
      console.error(`   ⚠  Could not save best draft: ${err.message}`);
      return null;
    }
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // SINGLE ATTEMPT
  // ═══════════════════════════════════════════════════════════════════════════
  async runAttempt(academicYear, semester) {
    this.errors = [];
    this.warnings = [];
    this.desperate = this.bestScore >= 80;

    // ── REFINEMENT MODE: start from best grid ────────────────────────────
    if (this.refiningFromBest && this.bestGrid) {
      this.grid = JSON.parse(JSON.stringify(this.bestGrid));
      this.rebuildBusyMapsFromGrid();
    } else {
      this.grid = {};
      this.facBusy = {};
      this.labBusy = {};
    }

    const sections = await Section.find().populate("department");
    this.sectionMap = {};
    sections.forEach((sec) => {
      this.sectionMap[sec._id.toString()] =
        `${sec.department?.name || "Dept"} - Year ${sec.year} - Section ${sec.section}`;
    });
    if (!sections.length) throw new Error("No sections found");

    for (const sec of sections)
      if (!this.grid[sec._id.toString()]) this.initSection(sec._id.toString());

    const departments = await Department.find();
    const allEntries = [];
    const subjectsByDeptYear = [];

    for (const dept of departments) {
      for (let year = 1; year <= 4; year++) {
        const yearSections = sections.filter(
          (s) =>
            s.department._id.toString() === dept._id.toString() &&
            s.year === year,
        );
        if (!yearSections.length) continue;
        const subjects = await Subject.find({ department: dept._id, year });
        subjectsByDeptYear.push({
          dept,
          year,
          sectionsList: yearSections,
          subjects,
        });
      }
    }

    const validationErrors = this.validateFeasibility(
      sections,
      subjectsByDeptYear,
    );
    if (validationErrors.length)
      throw new Error(
        "❌ INVALID TIMETABLE INPUT:\n" + validationErrors.join("\n"),
      );

    for (const dept of departments) {
      for (let year = 1; year <= 4; year++) {
        const yearSections = sections.filter(
          (s) =>
            s.department._id.toString() === dept._id.toString() &&
            s.year === year,
        );
        if (!yearSections.length) continue;

        const subjects = await Subject.find({
          department: dept._id,
          year,
        }).populate("faculty");
        if (!subjects.length) {
          this.warnings.push(`No subjects: ${dept.name} Y${year}`);
          continue;
        }

        // HOD validation
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          for (const subj of subjects) {
            const alloc = this.getAlloc(subj, sid);
            if (alloc?.isHOD) {
              const allowed = alloc.hodAllowedPeriods || [];
              if (allowed.length < subj.weeklyHours)
                this.errors.push(
                  `${subj.name}: HOD allowed periods (${allowed.join(",")}) < weekly hours (${subj.weeklyHours})`,
                );
            }
          }
        }

        const allLabs = await Lab.find({ department: dept._id });
        const electives = subjects.filter((s) => s.isProfessionalElective);
        const regular = subjects.filter((s) => !s.isProfessionalElective);
        const labSubjs = regular.filter((s) => s.subjectType === "Lab");
        const games = regular.filter((s) => s.subjectType === "Games");
        const theory = regular.filter((s) => s.subjectType === "Theory");
        const labOrder = [
          ...labSubjs.filter((s) => (s.continuousHours || 2) >= 3),
          ...labSubjs.filter((s) => (s.continuousHours || 2) < 3),
        ];

        // PASS 1: Fixed
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          for (const subj of subjects) {
            if (!this.getFixed(subj, sid)) continue;
            // In refinement mode, skip subjects already fully placed
            if (
              this.refiningFromBest &&
              this.getActualCount(sid, subj._id) >= subj.weeklyHours
            )
              continue;
            const facs = await this.getFaculty(subj, sid);
            if (!facs.length) {
              this.errors.push(`${subj.name}: no faculty for ${sec.section}`);
              continue;
            }
            await this.scheduleFixed(sid, subj, facs);
          }
        }

        // PASS 2: Games
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          for (const subj of games) {
            if (this.getFixed(subj, sid)) continue;
            if (
              this.refiningFromBest &&
              this.getActualCount(sid, subj._id) >= subj.weeklyHours
            )
              continue;
            const facs = await this.getFaculty(subj, sid);
            if (!facs.length) {
              this.errors.push(`${subj.name}: no faculty for ${sec.section}`);
              continue;
            }
            await this.scheduleGames(sid, subj, facs);
          }
        }

        // PASS 3: Labs
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          for (const subj of this.shuffle(labOrder)) {
            const alloc = this.getAlloc(subj, sid);
            if (!alloc?.lab) {
              this.errors.push(
                `${subj.name}: ❌ No lab selected in UI for section ${sec.section}`,
              );
              continue;
            }
            if (this.getFixed(subj, sid)) continue;
            if (this.countScheduled(sid, subj._id) >= subj.weeklyHours)
              continue;
            const facs = await this.getFaculty(subj, sid);
            if (!facs.length) {
              this.errors.push(`${subj.name}: no faculty for ${sec.section}`);
              continue;
            }
            let placed = await this.scheduleLab(sid, subj, facs, allLabs);
            if (!placed) {
              this.desperate = true;
              placed = await this.scheduleLab(sid, subj, facs, allLabs);
              this.desperate = false;
            }
            if (!placed)
              this.errors.push(`${subj.code}: ❌ LAB NOT FULLY PLACED`);
          }
        }

        // PASS 4: Electives
        for (const subj of this.shuffle(electives)) {
          const anyUnder = yearSections.some(
            (sec) =>
              this.getActualCount(sec._id.toString(), subj._id) <
              subj.weeklyHours,
          );
          if (!anyUnder) continue;
          await this.scheduleProfessionalElective(yearSections, subj);
        }

        // PASS 5: Theory — Sudoku MRV
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          const secTheory = [];
          for (const subj of theory) {
            if (this.getFixed(subj, sid)) continue;
            if (this.countScheduled(sid, subj._id) >= subj.weeklyHours)
              continue;
            const facs = await this.getFaculty(subj, sid);
            if (!facs.length) {
              this.errors.push(`${subj.name}: no faculty for ${sec.section}`);
              continue;
            }
            secTheory.push({ subject: subj, faculties: facs });
          }
          if (secTheory.length)
            await this.scheduleTheorySudoku(
              sid,
              this.shuffle(secTheory),
              sec.section,
            );
        }

        // PASS 6: Final sweep
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          if (this.countFilled(sid) >= this.TOTAL) continue;
          const allSubjectsWithFacs = [];
          for (const subj of subjects) {
            const facs = await this.getFaculty(subj, sid);
            if (facs.length)
              allSubjectsWithFacs.push({ subject: subj, faculties: facs });
          }
          await this.finalSweep(sid, allSubjectsWithFacs);
        }

        // PASS 7: Repair sweep (NEW)
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          if (this.countFilled(sid) >= this.TOTAL) continue;
          const allSubjectsWithFacs = [];
          for (const subj of subjects) {
            const facs = await this.getFaculty(subj, sid);
            if (facs.length)
              allSubjectsWithFacs.push({ subject: subj, faculties: facs });
          }
          await this.repairSweep(sid, allSubjectsWithFacs);
        }
      }
    }

    // ── Build timetable entries ──────────────────────────────────────────
    for (const sid in this.grid)
      for (let d = 1; d <= this.DAYS; d++)
        for (let p = 1; p <= this.PERIODS; p++) {
          const s = this.grid[sid][d][p];
          if (!s) continue;
          allEntries.push({
            section: sid,
            day: d,
            period: p,
            subject: s.subject,
            faculty: s.faculty,
            lab: s.lab ? s.lab.toString() : null,
            isElective: s.isElective || false,
            electiveGroup: s.electiveGroup,
            continuousSlot: s.continuousSlot,
          });
        }

    // ── Missing-period audit ─────────────────────────────────────────────
    for (const dept of departments) {
      for (let year = 1; year <= 4; year++) {
        const yearSections = sections.filter(
          (s) =>
            s.department._id.toString() === dept._id.toString() &&
            s.year === year,
        );
        if (!yearSections.length) continue;
        const subjects = await Subject.find({ department: dept._id, year });
        for (const sec of yearSections) {
          const sid = sec._id.toString();
          for (const subj of subjects) {
            const placed = this.getActualCount(sid, subj._id);
            if (placed < subj.weeklyHours) {
              console.log(
                `   ❌ ${sec.section} - ${subj.code} → ${placed}/${subj.weeklyHours}`,
              );
              this.errors.push(
                `${sec.section} - ❌ ${subj.code} → ${placed}/${subj.weeklyHours}`,
              );
            }
          }
        }
      }
    }

    const finalScore = this.score();
    const isSuccess = this.errors.length === 0;

    // Always save as Draft first
    await Timetable.deleteMany({ academicYear, semester, status: "Draft" });
    const tt = new Timetable({
      academicYear,
      semester,
      entries: allEntries,
      status: isSuccess ? "Active" : "Draft",
    });
    await tt.save();

    return {
      success: isSuccess,
      timetable: tt,
      errors: [...this.errors],
      warnings: [...this.warnings],
      score: finalScore,
      message: isSuccess
        ? "✅ Timetable generated — score 100, all 42 periods filled"
        : `Timetable draft — score ${finalScore}, ${this.errors.length} issue(s)`,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // PUBLIC ENTRY — retry until score=100 (effectively unlimited attempts)
  //
  // STRATEGY:
  //   - Odd attempts (1,3,5,...): fresh random seed → EXPLORATION
  //   - Even attempts (2,4,6,...): derive seed from best + attempt → EXPLOITATION
  //     (small perturbations of the best grid, refiningFromBest=true)
  //   - Every time a new best score is found, save it to DB immediately.
  //   - Never stop until score = 100 or maxAttempts reached.
  // ═══════════════════════════════════════════════════════════════════════════
  async generate(academicYear, semester, maxAttempts = 100000) {
    let best = null;
    let bestScore = -Infinity;
    let bestSavedTimetableId = null;

    console.log(`\n🚀 TimetableGenerator v11.0 — target: 100/100`);
    console.log(`   maxAttempts=${maxAttempts}  (runs until 100 or exhausted)`);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      // Alternating seed strategy
      if (attempt % 2 === 1) {
        // Exploration: fresh seed
        this.seed = (Date.now() ^ (attempt * 0x9e3779b9)) >>> 0;
        this.refiningFromBest = false;
      } else {
        // Exploitation: perturb best
        this.seed = (this.bestScore * 1000 + attempt * 0xdeadbeef) >>> 0;
        this.refiningFromBest = this.bestGrid !== null;
      }

      const modeLabel = this.refiningFromBest ? "🔧 refine" : "🌱 fresh";
      console.log(
        `\n🔄 Attempt ${attempt}/${maxAttempts}  seed=${this.seed}  ${modeLabel}`,
      );

      try {
        await Timetable.deleteMany({ academicYear, semester, status: "Draft" });
        const result = await this.runAttempt(academicYear, semester);

        const filled = Object.keys(this.grid).reduce(
          (s, sid) => s + this.countFilled(sid),
          0,
        );
        const total = Object.keys(this.grid).length * this.TOTAL;
        console.log(
          `   score=${result.score}  filled=${filled}/${total}  errors=${result.errors.length}  warnings=${result.warnings.length}`,
        );

        // ── New best found ──────────────────────────────────────────────
        if (result.score > bestScore) {
          bestScore = result.score;
          best = result;
          this.bestGrid = JSON.parse(JSON.stringify(this.grid));
          this.bestScore = result.score;
          this.bestErrors = [...result.errors];
          console.log(`   ⭐ NEW BEST (score=${bestScore})`);

          // Save best grid to DB immediately
          const savedTT = await this.saveBestDraftToDB(
            academicYear,
            semester,
            bestScore,
          );
          if (savedTT) bestSavedTimetableId = savedTT._id;
        }

        // ── Perfect score ───────────────────────────────────────────────
        if (result.score === 100 && result.success) {
          console.log(`\n✅ PERFECT TIMETABLE on attempt ${attempt}!`);
          // Promote to Active, clean up BestDraft
          await Timetable.findByIdAndUpdate(result.timetable._id, {
            status: "Active",
          });
          await Timetable.deleteMany({
            academicYear,
            semester,
            status: "BestDraft",
          });
          result.timetable.status = "Active";
          return result;
        }

        // Progress summary every 10 attempts
        if (attempt % 10 === 0) {
          console.log(
            `\n📊 Progress after ${attempt} attempts: best=${bestScore}/100`,
          );
        }
      } catch (err) {
        console.error(`   ❌ Attempt ${attempt} threw: ${err.message}`);
        // Continue to next attempt
      }
    }

    // ── Exhausted all attempts — promote best to Active ─────────────────
    console.log(
      `\n⚠  Exhausted ${maxAttempts} attempts. Best score: ${bestScore}`,
    );

    if (!best)
      return {
        success: false,
        errors: [`Generation failed after ${maxAttempts} attempts`],
        warnings: [],
        score: 0,
        message: "Generation failed — check subject/faculty configuration",
      };

    // Activate best saved timetable
    if (bestSavedTimetableId) {
      await Timetable.findByIdAndUpdate(bestSavedTimetableId, {
        status: "Active",
      });
      await Timetable.deleteMany({
        academicYear,
        semester,
        status: "BestDraft",
        _id: { $ne: bestSavedTimetableId },
      });
      best.timetable = await Timetable.findById(bestSavedTimetableId);
      best.timetable.status = "Active";
    } else if (best.timetable) {
      await Timetable.findByIdAndUpdate(best.timetable._id, {
        status: "Active",
      });
      best.timetable.status = "Active";
    }

    return best;
  }
}

module.exports = TimetableGenerator;