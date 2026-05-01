const mongoose = require("mongoose");

// Department Schema
const departmentSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  code: { type: String, required: true, unique: true },
  createdAt: { type: Date, default: Date.now },
});

// Section Schema
const sectionSchema = new mongoose.Schema({
  department: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Department",
    required: true,
  },
  year: { type: Number, required: true, min: 1, max: 4 },
  section: { type: String, required: true },
  strength: { type: Number, default: 60 },
  createdAt: { type: Date, default: Date.now },
});

// Faculty Schema - REMOVED useFixedSchedule and fixedSchedule
const facultySchema = new mongoose.Schema({
  name: { type: String, required: true },
  employeeId: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  phone: { type: String },
  subjects: [{ type: mongoose.Schema.Types.ObjectId, ref: "Subject" }],
  allowedDays: {
    type: [Number],
    default: [1, 2, 3, 4, 5, 6], // 1=Monday to 6=Saturday
    validate: {
      validator: function (v) {
        return v.every((day) => day >= 1 && day <= 6);
      },
      message: "Days must be between 1 (Monday) and 6 (Saturday)",
    },
  },
  allowedPeriods: {
    type: [Number],
    default: [1, 2, 3, 4, 5, 6, 7],
    validate: {
      validator: function (v) {
        return v.every((period) => period >= 1 && period <= 7);
      },
      message: "Periods must be between 1 and 7",
    },
  },
  freeDays: {
    type: [Number],
    default: [],
    validate: {
      validator: function (v) {
        return v.every((day) => day >= 1 && day <= 6);
      },
      message: "Free days must be between 1 (Monday) and 6 (Saturday)",
    },
  },
  freePeriods: [
    {
      day: { type: Number, min: 1, max: 6 },
      period: { type: Number, min: 1, max: 7 },
    },
  ],
  createdAt: { type: Date, default: Date.now },
});

// Subject Schema - ADDED useFixedSchedule, fixedSchedule, and sectionFacultyAllocation
const subjectSchema = new mongoose.Schema({
  name: { type: String, required: true },
  code: { type: String, required: true },
  hasGroup: { type: Boolean, default: false },

groupNumber: { type: Number, default: null },
  department: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Department",
    required: true,
  },

  year: { type: Number, required: true, min: 1, max: 4 },
  subjectType: {
    type: String,
    enum: ["Theory", "Lab", "Games"],
    required: true,
  },
  isProfessionalElective: { type: Boolean, default: false },
  requiresContinuousPeriod: { type: Boolean, default: false },
  continuousHours: {
    type: Number,
    enum: [1, 2, 3],
    default: 1,
  },
  labType: {
  type: String,
  enum: ["normal", "inbuilt", "three"],
  default: "normal",
},

  weeklyHours: { type: Number, required: true, min: 1, max: 10 },
  lab: {
  type: mongoose.Schema.Types.ObjectId,
  ref: "Lab",
},
  faculty: [{ type: mongoose.Schema.Types.ObjectId, ref: "Faculty" }],

  // OLD: For professional electives (backward compatibility)
  facultySectionMapping: [
    {
      faculty: { type: mongoose.Schema.Types.ObjectId, ref: "Faculty" },
      sections: [{ type: mongoose.Schema.Types.ObjectId, ref: "Section" }],
    },
  ],

  // NEW: Section-based faculty allocation (for any subject type)
 // NEW: Section-based faculty allocation (for any subject type)
sectionFacultyAllocation: [
  {
    section: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Section",
      required: true,
    },

    faculty: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Faculty",
        required: true,
      },
    ],
     lab: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Lab",
    },

    // ✅ HOD FLAG
    isHOD: {
      type: Boolean,
      default: false,
    },

    // ✅ HOD ALLOWED PERIODS (eg: [2,3,4,6])
    hodAllowedPeriods: [
      {
        type: Number,
        min: 1,
        max: 7,
      },
    ],

    // ✅ FIXED SCHEDULE
    useFixedSchedule: {
      type: Boolean,
      default: false,
    },

    fixedSchedule: [
      {
        day: { type: Number, min: 1, max: 6 },
        periods: [{ type: Number, min: 1, max: 7 }],
      },
    ],

    // ✅ DAY CONSTRAINTS
    allowedDays: {
      type: [Number],
      default: [1, 2, 3, 4, 5, 6],
    },

    freeDays: {
      type: [Number],
      default: [],
    },
  },
],





  labFacultyCount: { type: Number, default: 1, min: 1, max: 3 },

  // NEW: Fixed Schedule moved from Faculty to Subject
  

  createdAt: { type: Date, default: Date.now },
});

// Lab Schema
const labSchema = new mongoose.Schema({
  name: { type: String, required: true },
  code: { type: String, required: true, unique: true },
  department: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Department",
    required: true,
  },
  capacity: { type: Number, default: 30 },
  createdAt: { type: Date, default: Date.now },
});

// Timetable Entry Schema
const timetableEntrySchema = new mongoose.Schema({
  section: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Section",
    required: true,
  },
  day: { type: Number, required: true, min: 1, max: 6 },
  period: { type: Number, required: true, min: 1, max: 7 },
  subject: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Subject",
    required: true,
  },
  faculty: [{ type: mongoose.Schema.Types.ObjectId, ref: "Faculty" }],
  lab: { type: mongoose.Schema.Types.ObjectId, ref: "Lab" },
  isElective: { type: Boolean, default: false },
  electiveGroup: { type: String },
  continuousSlot: { type: Number },
  createdAt: { type: Date, default: Date.now },
});

// Timetable Schema (Master)
const timetableSchema = new mongoose.Schema({
  academicYear: { type: String, required: true },
  semester: { type: Number, required: true, min: 1, max: 2 },
  generatedAt: { type: Date, default: Date.now },
  entries: [timetableEntrySchema],
  status: {
    type: String,
    enum: ["Draft", "Active", "Archived"],
    default: "Draft",
  },
});

// Create indexes for performance
sectionSchema.index({ department: 1, year: 1, section: 1 }, { unique: true });
subjectSchema.index(
  { department: 1, year: 1, code: 1, subjectType: 1 },
  { unique: true }
);
timetableEntrySchema.index({ section: 1, day: 1, period: 1 });

// Export models
module.exports = {
  Department: mongoose.model("Department", departmentSchema),
  Section: mongoose.model("Section", sectionSchema),
  Faculty: mongoose.model("Faculty", facultySchema),
  Subject: mongoose.model("Subject", subjectSchema),
  Lab: mongoose.model("Lab", labSchema),
  Timetable: mongoose.model("Timetable", timetableSchema),
};