const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
const bodyParser = require("body-parser");
const path = require("path");

const {
  Department,
  Section,
  Faculty,
  Subject,
  Lab,
  Timetable,
} = require("./models");
const TimetableGenerator = require("./timetableGenerator");

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));

// MongoDB Connection
const MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://localhost:27017/college_timetable";

mongoose
  .connect(MONGODB_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => console.log("✅ Connected to MongoDB"))
  .catch((err) => console.error("❌ MongoDB connection error:", err));

// ==================== DEPARTMENT ROUTES ====================

// Get all departments
app.get("/api/departments", async (req, res) => {
  try {
    const departments = await Department.find().sort({ name: 1 });
    res.json({ success: true, data: departments });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single department
app.get("/api/departments/:id", async (req, res) => {
  try {
    const department = await Department.findById(req.params.id);
    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: "Department not found" });
    }
    res.json({ success: true, data: department });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create department
app.post("/api/departments", async (req, res) => {
  try {
    const department = new Department(req.body);
    await department.save();
    res.status(201).json({ success: true, data: department });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update department
app.put("/api/departments/:id", async (req, res) => {
  try {
    const department = await Department.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true, runValidators: true },
    );
    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: "Department not found" });
    }
    res.json({ success: true, data: department });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete department
app.delete("/api/departments/:id", async (req, res) => {
  try {
    const department = await Department.findByIdAndDelete(req.params.id);
    if (!department) {
      return res
        .status(404)
        .json({ success: false, message: "Department not found" });
    }
    res.json({ success: true, message: "Department deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== SECTION ROUTES ====================

// Get all sections
app.get("/api/sections", async (req, res) => {
  try {
    const sections = await Section.find()
      .populate("department")
      .sort({ department: 1, year: 1, section: 1 });
    res.json({ success: true, data: sections });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get sections by department and year
app.get("/api/sections/filter", async (req, res) => {
  try {
    const { department, year } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (year) filter.year = parseInt(year);

    const sections = await Section.find(filter)
      .populate("department")
      .sort({ year: 1, section: 1 });
    res.json({ success: true, data: sections });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create section
app.post("/api/sections", async (req, res) => {
  try {
    const section = new Section(req.body);
    await section.save();
    await section.populate("department");
    res.status(201).json({ success: true, data: section });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update section
app.put("/api/sections/:id", async (req, res) => {
  try {
    const section = await Section.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).populate("department");
    if (!section) {
      return res
        .status(404)
        .json({ success: false, message: "Section not found" });
    }
    res.json({ success: true, data: section });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete section
app.delete("/api/sections/:id", async (req, res) => {
  try {
    const section = await Section.findByIdAndDelete(req.params.id);
    if (!section) {
      return res
        .status(404)
        .json({ success: false, message: "Section not found" });
    }
    res.json({ success: true, message: "Section deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== FACULTY ROUTES ====================

// Get all faculty
app.get("/api/faculty", async (req, res) => {
  try {
    const faculty = await Faculty.find().populate("subjects").sort({ name: 1 });
    res.json({ success: true, data: faculty });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get single faculty
app.get("/api/faculty/:id", async (req, res) => {
  try {
    const faculty = await Faculty.findById(req.params.id).populate("subjects");
    if (!faculty) {
      return res
        .status(404)
        .json({ success: false, message: "Faculty not found" });
    }
    res.json({ success: true, data: faculty });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create faculty
app.post("/api/faculty", async (req, res) => {
  try {
    const faculty = new Faculty(req.body);
    await faculty.save();
    await faculty.populate("subjects");
    res.status(201).json({ success: true, data: faculty });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update faculty
app.put("/api/faculty/:id", async (req, res) => {
  try {
    const faculty = await Faculty.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).populate("subjects");
    if (!faculty) {
      return res
        .status(404)
        .json({ success: false, message: "Faculty not found" });
    }
    res.json({ success: true, data: faculty });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete faculty
app.delete("/api/faculty/:id", async (req, res) => {
  try {
    const faculty = await Faculty.findByIdAndDelete(req.params.id);
    if (!faculty) {
      return res
        .status(404)
        .json({ success: false, message: "Faculty not found" });
    }
    res.json({ success: true, message: "Faculty deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== SUBJECT ROUTES ====================

// Get all subjects
app.get("/api/subjects", async (req, res) => {
  try {
    const subjects = await Subject.find()
        .populate("department faculty lab")
      .populate({
        path: "facultySectionMapping.faculty",
        model: "Faculty",
      })
      .populate({
        path: "facultySectionMapping.sections",
        model: "Section",
      })
      .populate({
        path: "sectionFacultyAllocation.section",
        model: "Section",
      })
      .populate({
        path: "sectionFacultyAllocation.faculty",
        model: "Faculty",
      })
      .populate({
  path: "sectionFacultyAllocation.lab",
  model: "Lab",
})
      .sort({ department: 1, year: 1, name: 1 });
    res.json({ success: true, data: subjects });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get subjects by department and year
app.get("/api/subjects/filter", async (req, res) => {
  try {
    const { department, year } = req.query;
    const filter = {};
    if (department) filter.department = department;
    if (year) filter.year = parseInt(year);

    const subjects = await Subject.find(filter)
      .populate("department faculty lab")
      .populate({
        path: "facultySectionMapping.faculty",
        model: "Faculty",
      })
      .populate({
        path: "facultySectionMapping.sections",
        model: "Section",
      })
      .populate({
        path: "sectionFacultyAllocation.section",
        model: "Section",
      })
      .populate({
        path: "sectionFacultyAllocation.faculty",
        model: "Faculty",
      })
      .populate({
  path: "sectionFacultyAllocation.lab",
  model: "Lab",
})
      .sort({ name: 1 });
    res.json({ success: true, data: subjects });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create subject
app.post("/api/subjects", async (req, res) => {
  try {
    const { hasGroup, groupNumber } = req.body;

if (hasGroup && !groupNumber) {
  return res.status(400).json({
    success: false,
    message: "Group number required when linking theory & lab",
  });
}
    const subject = new Subject(req.body);
    await subject.save();
    await subject.populate("department faculty lab");
    res.status(201).json({ success: true, data: subject });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update subject
app.put("/api/subjects/:id", async (req, res) => {
  try {
    const subject = await Subject.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).populate("department faculty lab");
    if (!subject) {
      return res
        .status(404)
        .json({ success: false, message: "Subject not found" });
    }
    res.json({ success: true, data: subject });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete subject
app.delete("/api/subjects/:id", async (req, res) => {
  try {
    const subject = await Subject.findByIdAndDelete(req.params.id);
    if (!subject) {
      return res
        .status(404)
        .json({ success: false, message: "Subject not found" });
    }
    res.json({ success: true, message: "Subject deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== LAB ROUTES ====================

// Get all labs
app.get("/api/labs", async (req, res) => {
  try {
    const labs = await Lab.find().populate("department").sort({ name: 1 });
    res.json({ success: true, data: labs });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Create lab
app.post("/api/labs", async (req, res) => {
  try {
    const lab = new Lab(req.body);
    await lab.save();
    await lab.populate("department");
    res.status(201).json({ success: true, data: lab });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Update lab
app.put("/api/labs/:id", async (req, res) => {
  try {
    const lab = await Lab.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).populate("department");
    if (!lab) {
      return res.status(404).json({ success: false, message: "Lab not found" });
    }
    res.json({ success: true, data: lab });
  } catch (error) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// Delete lab
app.delete("/api/labs/:id", async (req, res) => {
  try {
    const lab = await Lab.findByIdAndDelete(req.params.id);
    if (!lab) {
      return res.status(404).json({ success: false, message: "Lab not found" });
    }
    res.json({ success: true, message: "Lab deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== TIMETABLE GENERATION ====================

// Generate timetable
app.post("/api/timetable/generate", async (req, res) => {
  try {
    const { academicYear, semester } = req.body;

    if (!academicYear || !semester) {
      return res.status(400).json({
        success: false,
        message: "Academic year and semester are required",
      });
    }

    const generator = new TimetableGenerator();
    const result = await generator.generate(academicYear, semester);

    res.json(result);
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
      errors: [error.message],
    });
  }
});

// Get latest timetable
app.get("/api/timetable/latest", async (req, res) => {
  try {
    const timetable = await Timetable.findOne()
      .sort({ generatedAt: -1 })
      .populate({
        path: "entries.section",
        populate: { path: "department" },
      })
       .populate({
    path: "entries.subject",
    populate: {
      path: "sectionFacultyAllocation.lab",
      model: "Lab",
    },
  })
      .populate("entries.faculty")
      .populate("entries.lab");

    if (!timetable) {
      return res.status(404).json({
        success: false,
        message: "No timetable found. Please generate one first.",
      });
    }

    res.json({ success: true, data: timetable });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get timetable by section
app.get("/api/timetable/section/:sectionId", async (req, res) => {
  try {
    const timetable = await Timetable.findOne().sort({ generatedAt: -1 });

    if (!timetable) {
      return res.status(404).json({
        success: false,
        message: "No timetable found",
      });
    }

    const sectionEntries = timetable.entries.filter(
      (entry) => entry.section.toString() === req.params.sectionId,
    );

    await Timetable.populate(sectionEntries, [
      { path: "section", populate: { path: "department" } },
      { path: "subject" },
      { path: "faculty" },
      { path: "lab" },
    ]);

    // Organize by day and period
    const organized = {};
    for (let day = 1; day <= 6; day++) {
      organized[day] = {};
      for (let period = 1; period <= 7; period++) {
        organized[day][period] = null;
      }
    }

    sectionEntries.forEach((entry) => {
      organized[entry.day][entry.period] = entry;
    });

    res.json({
      success: true,
      data: {
        timetableId: timetable._id,
        academicYear: timetable.academicYear,
        semester: timetable.semester,
        schedule: organized,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get timetable by faculty
app.get("/api/timetable/faculty/:facultyId", async (req, res) => {
  try {
    const timetable = await Timetable.findOne().sort({ generatedAt: -1 });

    if (!timetable) {
      return res.status(404).json({
        success: false,
        message: "No timetable found",
      });
    }

    const facultyEntries = timetable.entries.filter((entry) =>
      entry.faculty.some((f) => f.toString() === req.params.facultyId),
    );

    await Timetable.populate(facultyEntries, [
      { path: "section", populate: { path: "department" } },
      { path: "subject" },
      { path: "faculty" },
      { path: "lab" },
    ]);

    // Organize by day and period
    const organized = {};
    for (let day = 1; day <= 6; day++) {
      organized[day] = {};
      for (let period = 1; period <= 7; period++) {
        organized[day][period] = null;
      }
    }

    facultyEntries.forEach((entry) => {
      organized[entry.day][entry.period] = entry;
    });

    res.json({
      success: true,
      data: {
        timetableId: timetable._id,
        academicYear: timetable.academicYear,
        semester: timetable.semester,
        schedule: organized,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Get all timetables
app.get("/api/timetables", async (req, res) => {
  try {
    const timetables = await Timetable.find()
      .select("academicYear semester generatedAt status")
      .sort({ generatedAt: -1 });
    res.json({ success: true, data: timetables });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Delete timetable
app.delete("/api/timetables/:id", async (req, res) => {
  try {
    const timetable = await Timetable.findByIdAndDelete(req.params.id);
    if (!timetable) {
      return res.status(404).json({
        success: false,
        message: "Timetable not found",
      });
    }
    res.json({ success: true, message: "Timetable deleted successfully" });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// ==================== INITIALIZE SAMPLE DATA ====================

app.post("/api/init-sample-data", async (req, res) => {
  try {
    // Clear existing data
    await Promise.all([
      Department.deleteMany({}),
      Section.deleteMany({}),
      Faculty.deleteMany({}),
      Subject.deleteMany({}),
      Lab.deleteMany({}),
      Timetable.deleteMany({}),
    ]);

    // Create departments
    const cse = await Department.create({
      name: "Computer Science Engineering",
      code: "CSE",
    });
    const ece = await Department.create({
      name: "Electronics and Communication",
      code: "ECE",
    });

    // Create sections
    const sections = await Section.create([
      { department: cse._id, year: 1, section: "A", strength: 60 },
      { department: cse._id, year: 1, section: "B", strength: 60 },
      { department: cse._id, year: 2, section: "A", strength: 55 },
      { department: ece._id, year: 1, section: "A", strength: 50 },
    ]);

    // Create faculty
    const faculty = await Faculty.create([
      {
        name: "Dr. Rajesh Kumar",
        employeeId: "FAC001",
        email: "rajesh@college.edu",
        allowedDays: [1, 2, 3, 4, 5, 6],
        freeDays: [],
      },
      {
        name: "Dr. Priya Sharma",
        employeeId: "FAC002",
        email: "priya@college.edu",
        allowedDays: [1, 2, 3, 4, 5, 6],
        freeDays: [],
      },
      {
        name: "Prof. Amit Singh",
        employeeId: "FAC003",
        email: "amit@college.edu",
        allowedDays: [1, 2, 3, 4, 5],
        freeDays: [6],
      },
      {
        name: "Dr. Sunita Reddy",
        employeeId: "FAC004",
        email: "sunita@college.edu",
        allowedDays: [1, 2, 3, 4, 5, 6],
        freeDays: [],
      },
      {
        name: "Prof. Vijay Kumar",
        employeeId: "FAC005",
        email: "vijay@college.edu",
        allowedDays: [1, 2, 3, 4, 5, 6],
        freeDays: [],
      },
    ]);

    // Create labs
    const labs = await Lab.create([
      {
        name: "Programming Lab 1",
        code: "PL1",
        department: cse._id,
        capacity: 30,
      },
      {
        name: "Programming Lab 2",
        code: "PL2",
        department: cse._id,
        capacity: 30,
      },
      {
        name: "Electronics Lab 1",
        code: "EL1",
        department: ece._id,
        capacity: 25,
      },
    ]);

    // Create subjects for CSE Year 1
    const cseY1Subjects = await Subject.create([
      {
        name: "Programming in C",
        code: "CS101",
        department: cse._id,
        year: 1,
        subjectType: "Theory",
        weeklyHours: 4,
        requiresContinuousPeriod: false,
        faculty: [faculty[0]._id],
      },
      {
        name: "C Programming Lab",
        code: "CS101L",
        department: cse._id,
        year: 1,
        subjectType: "Lab",
        weeklyHours: 3,
        continuousHours: 3,
        labFacultyCount: 2,
        faculty: [faculty[0]._id, faculty[1]._id],
      },
      {
        name: "Engineering Mathematics",
        code: "MA101",
        department: cse._id,
        year: 1,
        subjectType: "Theory",
        weeklyHours: 5,
        requiresContinuousPeriod: false,
        faculty: [faculty[1]._id],
      },
      {
        name: "Digital Logic",
        code: "CS102",
        department: cse._id,
        year: 1,
        subjectType: "Theory",
        weeklyHours: 4,
        requiresContinuousPeriod: true,
        continuousHours: 2,
        faculty: [faculty[2]._id],
      },
      {
        name: "Physics",
        code: "PH101",
        department: cse._id,
        year: 1,
        subjectType: "Theory",
        weeklyHours: 3,
        requiresContinuousPeriod: false,
        faculty: [faculty[3]._id],
      },
      {
        name: "Games & Sports",
        code: "GAMES",
        department: cse._id,
        year: 1,
        subjectType: "Games",
        weeklyHours: 1,
        faculty: [faculty[4]._id],
      },
    ]);

    res.json({
      success: true,
      message: "Sample data initialized successfully",
      data: {
        departments: 2,
        sections: sections.length,
        faculty: faculty.length,
        subjects: cseY1Subjects.length,
        labs: labs.length,
      },
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
});

// Home route
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📚 MongoDB: ${MONGODB_URI}`);
});