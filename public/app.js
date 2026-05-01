// API Base URL
const API_URL = "http://localhost:3000/api";

// Global data storage
let departments = [];
let sections = [];
let faculty = [];
let subjects = [];
let labs = [];
let currentEditId = null;

// Days and Periods mapping
const DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const PERIODS = 7;

document.addEventListener("change", (e) => {
  if (e.target.classList.contains("section-use-fixed")) {
    const secId = e.target.dataset.section;
    const grid = document.querySelector(
      `.section-fixed-schedule[data-section="${secId}"]`
    );
    if (grid) {
      grid.style.display = e.target.checked ? "block" : "none";
    }
  }
});
document.addEventListener("change", (e) => {
  if (e.target.classList.contains("section-is-hod")) {
    const secId = e.target.dataset.section;
    const panel = document.querySelector(
      `.hod-periods[data-section="${secId}"]`
    );
    if (panel) {
      panel.style.display = e.target.checked ? "block" : "none";
    }
  }
});
// Initialize app
document.addEventListener("DOMContentLoaded", () => {
  loadAllData();
});
document.addEventListener("change", (e) => {
  if (e.target.id === "subject-lab-type") {
    toggleSubjectFields();
  }
});

// ==================== TAB MANAGEMENT ====================

function showTab(tabName, event) {
  // Hide all tabs
  const tabs = document.querySelectorAll(".tab-content");
  tabs.forEach((tab) => tab.classList.remove("active"));

  // Remove active class from buttons
  const buttons = document.querySelectorAll(".tab-button");
  buttons.forEach((btn) => btn.classList.remove("active"));

  // Show selected tab
  document.getElementById(tabName).classList.add("active");
  event.target.classList.add("active");

  // Load specific data for tab
  if (tabName === "timetable") {
    updateTimetableView();
  }
}

// ==================== DATA LOADING ====================

async function loadAllData() {
  showLoading();
  try {
    await Promise.all([
      loadDepartments(),
      loadSections(),
      loadFaculty(),
      loadSubjects(),
      loadLabs(),
      loadRecentTimetables(),
    ]);
    updateStatistics();
  } catch (error) {
    showAlert("Error loading data: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

async function loadDepartments() {
  try {
    const response = await fetch(`${API_URL}/departments`);
    const result = await response.json();
    if (result.success) {
      departments = result.data;
      renderDepartments();
    }
  } catch (error) {
    console.error("Error loading departments:", error);
  }
}

async function loadSections() {
  try {
    const response = await fetch(`${API_URL}/sections`);
    const result = await response.json();
    if (result.success) {
      sections = result.data;
      renderSections();
    }
  } catch (error) {
    console.error("Error loading sections:", error);
  }
}

async function loadFaculty() {
  try {
    const response = await fetch(`${API_URL}/faculty`);
    const result = await response.json();
    if (result.success) {
      faculty = result.data;
      renderFaculty();
    }
  } catch (error) {
    console.error("Error loading faculty:", error);
  }
}

async function loadSubjects() {
  try {
    const response = await fetch(`${API_URL}/subjects`);
    const result = await response.json();
    if (result.success) {
      subjects = result.data;
      renderSubjects();
    }
  } catch (error) {
    console.error("Error loading subjects:", error);
  }
}

async function loadLabs() {
  try {
    const response = await fetch(`${API_URL}/labs`);
    const result = await response.json();
    if (result.success) {
      labs = result.data;
      renderLabs();
    }
  } catch (error) {
    console.error("Error loading labs:", error);
  }
}

async function loadRecentTimetables() {
  try {
    const response = await fetch(`${API_URL}/timetables`);
    const result = await response.json();
    if (result.success && result.data.length > 0) {
      renderRecentTimetables(result.data);
    }
  } catch (error) {
    console.error("Error loading timetables:", error);
  }
}

// ==================== RENDERING FUNCTIONS ====================

function renderDepartments() {
  const tbody = document.getElementById("departments-tbody");
  tbody.innerHTML = "";

  if (departments.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="3" class="text-muted">No departments found. Add one to get started.</td></tr>';
    return;
  }

  departments.forEach((dept) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${dept.name}</td>
            <td>${dept.code}</td>
            <td>
                <button class="btn btn-warning btn-sm" onclick="editDepartment('${dept._id}')">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteDepartment('${dept._id}')">Delete</button>
            </td>
        `;
    tbody.appendChild(row);
  });
}

function renderSections() {
  const tbody = document.getElementById("sections-tbody");
  tbody.innerHTML = "";

  if (sections.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-muted">No sections found. Add one to get started.</td></tr>';
    return;
  }

  sections.forEach((section) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${section.department ? section.department.name : "N/A"}</td>
            <td>Year ${section.year}</td>
            <td>${section.section}</td>
            <td>${section.strength}</td>
            <td>
                <button class="btn btn-warning btn-sm" onclick="editSection('${section._id}')">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteSection('${section._id}')">Delete</button>
            </td>
        `;
    tbody.appendChild(row);
  });
}

function renderFaculty() {
  const tbody = document.getElementById("faculty-tbody");
  tbody.innerHTML = "";

  if (faculty.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="text-muted">No faculty found. Add one to get started.</td></tr>';
    return;
  }

  faculty.forEach((fac) => {
    const allowedDays = (fac.allowedDays || [])
  .map((d) => DAYS[d - 1].substring(0, 3))
  .join(", ");
    const freeDays =
      fac.freeDays.length > 0
        ? fac.freeDays.map((d) => DAYS[d - 1].substring(0, 3)).join(", ")
        : "None";

    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${fac.name}</td>
            <td>${fac.employeeId}</td>
            <td>${fac.email}</td>
            
            <td>
                <button class="btn btn-warning btn-sm" onclick="editFaculty('${fac._id}')">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteFaculty('${fac._id}')">Delete</button>
            </td>
        `;
    tbody.appendChild(row);
  });
}

function renderSubjects() {
  const tbody = document.getElementById("subjects-tbody");
  tbody.innerHTML = "";

  if (subjects.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="7" class="text-muted">No subjects found. Add one to get started.</td></tr>';
    return;
  }

  subjects.forEach((subject) => {
    const badgeClass = `badge-${subject.subjectType.toLowerCase()}`;

    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${subject.name}</td>
            <td>${subject.code}</td>
            <td>${subject.department ? subject.department.name : "N/A"}</td>
            <td>Year ${subject.year}</td>
            <td><span class="badge ${badgeClass}">${subject.subjectType}</span></td>
         <td>
  ${
    subject.sectionFacultyAllocation && subject.sectionFacultyAllocation.length > 0
      ? subject.sectionFacultyAllocation
          .map(s => s.lab?.name || "-")
          .join(", ")
      : "-"
  }
</td>
            <td>${subject.weeklyHours}</td>
            <td>
                <button class="btn btn-warning btn-sm" onclick="editSubject('${subject._id}')">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteSubject('${subject._id}')">Delete</button>
            </td>
        `;
    tbody.appendChild(row);
  });
}

function renderLabs() {
  const tbody = document.getElementById("labs-tbody");
  tbody.innerHTML = "";

  if (labs.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="text-muted">No labs found. Add one to get started.</td></tr>';
    return;
  }

  labs.forEach((lab) => {
    const row = document.createElement("tr");
    row.innerHTML = `
            <td>${lab.name}</td>
            <td>${lab.code}</td>
            <td>${lab.department ? lab.department.name : "N/A"}</td>
            <td>${lab.capacity}</td>
            <td>
                <button class="btn btn-warning btn-sm" onclick="editLab('${lab._id}')">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteLab('${lab._id}')">Delete</button>
            </td>
        `;
    tbody.appendChild(row);
  });
}

function renderRecentTimetables(timetables) {
  const container = document.getElementById("recent-timetables");
  container.innerHTML = "";

  const recent = timetables.slice(0, 5);
  recent.forEach((tt) => {
    const div = document.createElement("div");
    div.className = "stat-item";
    div.innerHTML = `
            <span>${tt.academicYear} - Semester ${tt.semester}</span>
            <span class="badge badge-${tt.status === "Active" ? "theory" : "games"}">${tt.status}</span>
        `;
    container.appendChild(div);
  });
}

function updateStatistics() {
  document.getElementById("stat-departments").textContent = departments.length;
  document.getElementById("stat-sections").textContent = sections.length;
  document.getElementById("stat-faculty").textContent = faculty.length;
  document.getElementById("stat-subjects").textContent = subjects.length;
  document.getElementById("stat-labs").textContent = labs.length;
}

// ==================== DEPARTMENT CRUD ====================

function showDepartmentForm(id = null) {
  currentEditId = id;
  const dept = id ? departments.find((d) => d._id === id) : null;

  const form = `
        <h2>${id ? "Edit" : "Add"} Department</h2>
        <form onsubmit="saveDepartment(event)">
            <div class="form-group">
                <label>Department Name *</label>
                <input type="text" id="dept-name" value="${dept ? dept.name : ""}" required>
            </div>
            <div class="form-group">
                <label>Department Code *</label>
                <input type="text" id="dept-code" value="${dept ? dept.code : ""}" required>
            </div>
            <button type="submit" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
        </form>
    `;

  showModal(form);
}

async function saveDepartment(event) {
  event.preventDefault();

  const data = {
    name: document.getElementById("dept-name").value,
    code: document.getElementById("dept-code").value,
  };

  showLoading();
  try {
    const url = currentEditId
      ? `${API_URL}/departments/${currentEditId}`
      : `${API_URL}/departments`;
    const method = currentEditId ? "PUT" : "POST";

    const response = await fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert(
        `Department ${currentEditId ? "updated" : "created"} successfully!`,
        "success",
      );
      closeModal();
      await loadDepartments();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error saving department: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function editDepartment(id) {
  showDepartmentForm(id);
}

async function deleteDepartment(id) {
  if (!confirm("Are you sure you want to delete this department?")) return;

  showLoading();
  try {
    const response = await fetch(`${API_URL}/departments/${id}`, {
      method: "DELETE",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Department deleted successfully!", "success");
      await loadDepartments();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error deleting department: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== SECTION CRUD ====================

function showSectionForm(id = null) {
  currentEditId = id;
  const section = id ? sections.find((s) => s._id === id) : null;

  const deptOptions = departments
    .map(
      (d) =>
        `<option value="${d._id}" ${section && section.department && section.department._id === d._id ? "selected" : ""}>${d.name}</option>`,
    )
    .join("");

  const form = `
        <h2>${id ? "Edit" : "Add"} Section</h2>
        <form onsubmit="saveSection(event)">
            <div class="form-group">
                <label>Department *</label>
                <select id="section-dept" required>
                    <option value="">Select Department</option>
                    ${deptOptions}
                </select>
            </div>
            <div class="form-group">
                <label>Year *</label>
                <select id="section-year" required>
                    <option value="">Select Year</option>
                    <option value="1" ${section && section.year === 1 ? "selected" : ""}>1st Year</option>
                    <option value="2" ${section && section.year === 2 ? "selected" : ""}>2nd Year</option>
                    <option value="3" ${section && section.year === 3 ? "selected" : ""}>3rd Year</option>
                    <option value="4" ${section && section.year === 4 ? "selected" : ""}>4th Year</option>
                </select>
            </div>
            <div class="form-group">
                <label>Section *</label>
                <input type="text" id="section-name" value="${section ? section.section : ""}" placeholder="A, B, C, etc." required>
            </div>
            <div class="form-group">
                <label>Strength</label>
                <input type="number" id="section-strength" value="${section ? section.strength : 60}" min="1">
            </div>
            <button type="submit" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
        </form>
    `;

  showModal(form);
}

async function saveSection(event) {
  event.preventDefault();

  const data = {
    department: document.getElementById("section-dept").value,
    year: parseInt(document.getElementById("section-year").value),
    section: document.getElementById("section-name").value,
    strength: parseInt(document.getElementById("section-strength").value),
  };

  showLoading();
  try {
    const url = currentEditId
      ? `${API_URL}/sections/${currentEditId}`
      : `${API_URL}/sections`;
    const method = currentEditId ? "PUT" : "POST";

    const response = await fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert(
        `Section ${currentEditId ? "updated" : "created"} successfully!`,
        "success",
      );
      closeModal();
      await loadSections();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error saving section: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function editSection(id) {
  showSectionForm(id);
}

async function deleteSection(id) {
  if (!confirm("Are you sure you want to delete this section?")) return;

  showLoading();
  try {
    const response = await fetch(`${API_URL}/sections/${id}`, {
      method: "DELETE",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Section deleted successfully!", "success");
      await loadSections();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error deleting section: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== FACULTY CRUD (UPDATED - NO FIXED SCHEDULE) ====================

function showFacultyForm(id = null) {
  currentEditId = id;
  const fac = id ? faculty.find((f) => f._id === id) : null;

  const allowedDaysCheckboxes = DAYS.map((day, index) => {
    const dayNum = index + 1;
    const isChecked = fac ? fac.allowedDays.includes(dayNum) : true;
    return `
            <div class="checkbox-item">
                <input type="checkbox" id="allowed-day-${dayNum}" value="${dayNum}" ${isChecked ? "checked" : ""}>
                <label for="allowed-day-${dayNum}">${day}</label>
            </div>
        `;
  }).join("");

  const freeDaysCheckboxes = DAYS.map((day, index) => {
    const dayNum = index + 1;
    const isChecked = fac ? fac.freeDays.includes(dayNum) : false;
    return `
            <div class="checkbox-item">
                <input type="checkbox" id="free-day-${dayNum}" value="${dayNum}" ${isChecked ? "checked" : ""}>
                <label for="free-day-${dayNum}">${day}</label>
            </div>
        `;
  }).join("");

  const form = `
        <h2>${id ? "Edit" : "Add"} Faculty</h2>
        <form onsubmit="saveFaculty(event)">
            <div class="form-group">
                <label>Name *</label>
                <input type="text" id="faculty-name" value="${fac ? fac.name : ""}" required>
            </div>
            <div class="form-group">
                <label>Employee ID *</label>
                <input type="text" id="faculty-empid" value="${fac ? fac.employeeId : ""}" required>
            </div>
            <div class="form-group">
                <label>Email *</label>
                <input type="email" id="faculty-email" value="${fac ? fac.email : ""}" required>
            </div>
            <div class="form-group">
                <label>Phone</label>
                <input type="tel" id="faculty-phone" value="${fac ? fac.phone || "" : ""}">
            </div>
            
            

            <button type="submit" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
        </form>
    `;

  showModal(form);
}

async function saveFaculty(event) {
  event.preventDefault();

  

  const data = {
    name: document.getElementById("faculty-name").value,
    employeeId: document.getElementById("faculty-empid").value,
    email: document.getElementById("faculty-email").value,
    phone: document.getElementById("faculty-phone").value,
    
  };

  showLoading();
  try {
    const url = currentEditId
      ? `${API_URL}/faculty/${currentEditId}`
      : `${API_URL}/faculty`;
    const method = currentEditId ? "PUT" : "POST";

    const response = await fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert(
        `Faculty ${currentEditId ? "updated" : "created"} successfully!`,
        "success",
      );
      closeModal();
      await loadFaculty();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error saving faculty: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function editFaculty(id) {
  showFacultyForm(id);
}

async function deleteFaculty(id) {
  if (!confirm("Are you sure you want to delete this faculty member?")) return;

  showLoading();
  try {
    const response = await fetch(`${API_URL}/faculty/${id}`, {
      method: "DELETE",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Faculty deleted successfully!", "success");
      await loadFaculty();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error deleting faculty: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== SUBJECT CRUD (UPDATED WITH FIXED SCHEDULE & SECTION ALLOCATION) ====================

function showSubjectForm(id = null) {
  currentEditId = id;
  const subject = id ? subjects.find((s) => s._id === id) : null;

  const deptOptions = departments
    .map(
      (d) =>
        `<option value="${d._id}" ${subject && subject.department && subject.department._id === d._id ? "selected" : ""}>${d.name}</option>`,
    )
    .join("");

  const facultyOptions = faculty
    .map(
      (f) =>
        `<option value="${f._id}" ${subject && subject.faculty && subject.faculty.some((sf) => sf._id === f._id) ? "selected" : ""}>${f.name}</option>`,
    )
    .join("");

  

  const form = `
        <h2>${id ? "Edit" : "Add"} Subject</h2>
        <form onsubmit="saveSubject(event)">
            <div class="form-group">
                <label>Subject Name *</label>
                <input type="text" id="subject-name" value="${subject ? subject.name : ""}" required>
            </div>
            <div class="form-group">
                <label>Subject Code *</label>
                <input type="text" id="subject-code" value="${subject ? subject.code : ""}" required>
            </div>
            <div class="form-group">
                <label>Department *</label>
                <select id="subject-dept" onchange="updateSectionFacultyAllocation()" required>
                    <option value="">Select Department</option>
                    ${deptOptions}
                </select>
            </div>
            <div class="form-group">
                <label>Year *</label>
                <select id="subject-year" onchange="updateSectionFacultyAllocation()" required>
                    <option value="">Select Year</option>
                    <option value="1" ${subject && subject.year === 1 ? "selected" : ""}>1st Year</option>
                    <option value="2" ${subject && subject.year === 2 ? "selected" : ""}>2nd Year</option>
                    <option value="3" ${subject && subject.year === 3 ? "selected" : ""}>3rd Year</option>
                    <option value="4" ${subject && subject.year === 4 ? "selected" : ""}>4th Year</option>
                </select>
            </div>
           <div class="form-group">
  <label>
    <input type="checkbox" id="subject-has-group"
  ${subject?.hasGroup ? "checked" : ""}
  onchange="toggleGroupInput()">
    Link Theory & Lab (avoid same day)
  </label>
</div>

<div class="form-group" id="group-number-group"
  style="display:${subject?.hasGroup ? "block" : "none"};">
  <label>Group Number</label>
  <input type="number" id="subject-group-number"
  value="${subject?.groupNumber || ""}" min="1">
</div>

<div class="form-group">
               <label>Subject Type *</label>
            
          
<select id="subject-type" onchange="toggleSubjectFields(); updateSectionFacultyAllocation();" required>
            
            <option value="">Select Type</option>
                    <option value="Theory" ${subject && subject.subjectType === "Theory" ? "selected" : ""}>Theory</option>
                    <option value="Lab" ${subject && subject.subjectType === "Lab" ? "selected" : ""}>Lab</option>
                    <option value="Games" ${subject && subject.subjectType === "Games" ? "selected" : ""}>Games</option>
                </select>
            </div>

            <!-- MOVED FIXED SCHEDULE HERE - AFTER SUBJECT TYPE -->
      

            

            <div class="form-group">
                <label>Weekly Hours *</label>
                <input type="number" id="subject-hours" value="${subject ? subject.weeklyHours : 3}" min="1" max="10" required>
            </div>
            <div class="form-group" id="elective-group">
                <label>
                    <input type="checkbox" id="subject-elective" ${subject && subject.isProfessionalElective ? "checked" : ""}>
                    Professional Elective
                </label>
            </div>
            <div class="form-group" id="continuous-group">
                <label>
                    <input type="checkbox" id="subject-continuous" ${subject && subject.requiresContinuousPeriod ? "checked" : ""} onchange="toggleContinuousHours()">
                    Requires Continuous Period
                </label>
            </div>
            <div class="form-group" id="lab-type-group" style="display:none;">
  <label>Lab Type</label>
  <select id="subject-lab-type">
  <option value="normal" ${subject?.labType === "normal" ? "selected" : ""}>
    Normal Lab (2 Hours)
  </option>
  <option value="inbuilt" ${subject?.labType === "inbuilt" ? "selected" : ""}>
    Inbuilt Lab (2 Hours)
  </option>
  <option value="three" ${subject?.labType === "three" ? "selected" : ""}>
    3 Hour Lab
  </option>
</select>

</div>

            <div class="form-group" id="continuous-hours-group" style="display: ${subject && subject.requiresContinuousPeriod ? "block" : "none"};">
                <label>Continuous Hours</label>
                <select id="subject-continuous-hours">
                    <option value="2" ${subject && subject.continuousHours === 2 ? "selected" : ""}>2 Hours</option>
                    <option value="3" ${subject && subject.continuousHours === 3 ? "selected" : ""}>3 Hours</option>
                </select>
            </div>
            <div class="form-group" id="lab-faculty-group" style="display: none;">
                <label>Number of Lab Faculty</label>
                <input type="number" id="subject-lab-faculty" value="${subject ? subject.labFacultyCount : 2}" min="1" max="3">
            </div>
            <div class="form-group">
                <label>Assign Faculty *</label>
                <select id="subject-faculty" multiple size="5" required onchange="updateSectionFacultyAllocation()">
                    ${facultyOptions}
                </select>
                <small>Hold Ctrl/Cmd to select multiple faculty</small>
            </div>

            <!-- NEW: SECTION-BASED FACULTY ALLOCATION -->
            <!-- NEW: SECTION-BASED FACULTY ALLOCATION -->
<div class="form-group" id="section-faculty-allocation-group" style="display: none;">
  <label>Section-Based Faculty Allocation</label>
  <div id="section-faculty-container">
    <!-- Will be populated dynamically -->
  </div>
</div>

<!-- ✅ SAVE / CANCEL MUST BE OUTSIDE -->
<button type="submit" class="btn btn-primary">Save</button>
<button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
</form>

    `;

  showModal(form);

  // Store existing allocation for editing
  if (subject && subject.sectionFacultyAllocation) {
    window.currentSectionAllocation = subject.sectionFacultyAllocation;
  } else {
    window.currentSectionAllocation = [];
  }

  // Trigger field visibility
  setTimeout(() => {
    toggleSubjectFields();
    updateSectionFacultyAllocation();
  }, 100);
  document.getElementById("subject-lab-type")?.addEventListener("change", () => {
  toggleSubjectFields();
});
}



function updateSectionFacultyAllocation() {
  const subjectType = document.getElementById("subject-type").value;
  const selectedFaculty = Array.from(
    document.getElementById("subject-faculty").selectedOptions,
  );
  const deptId = document.getElementById("subject-dept").value;
  const year = document.getElementById("subject-year").value;

  const mappingContainer = document.getElementById("section-faculty-container");
  const mappingGroup = document.getElementById(
    "section-faculty-allocation-group",
  );

  // Show section allocation if we have faculty, dept, and year
  if (selectedFaculty.length > 0 && deptId && year) {
    mappingGroup.style.display = "block";

    // Get sections for this department and year
    const relevantSections = sections.filter(
      (s) =>
        s.department &&
        s.department._id === deptId &&
        s.year === parseInt(year),
    );

    if (relevantSections.length === 0) {
      mappingContainer.innerHTML =
        '<p class="text-muted">No sections found for this department and year. Please create sections first.</p>';
      return;
    }

   let html = '<div class="section-allocation-grid" style="display:flex;flex-direction:column;gap:16px;">';

    
   relevantSections.forEach((sec) => {
  const existing = window.currentSectionAllocation?.find(
  a =>
    (a.section?._id?.toString() || a.section.toString()) ===
    sec._id.toString()
);

  const useFixed = existing?.useFixedSchedule || false;
  const fixedSchedule = existing?.fixedSchedule || [];
  const savedFacultyIds = (existing?.faculty || []).map(f =>
  typeof f === "string"
    ? f
    : f._id
      ? f._id.toString()
      : f.toString()
);
const isHOD = existing?.isHOD || false;
const hodPeriods = existing?.hodAllowedPeriods || [];
const selectedLabId =
  existing?.lab?._id || existing?.lab || "";

const labOptions = labs.map(l => `
  <option value="${l._id}" 
    ${selectedLabId === l._id ? "selected" : ""}>
    ${l.name}
  </option>
`).join("");
const showLab = subjectType === "Lab";
  html += `
 
    <div class="section-allocation-item" style="width:100%;padding:16px;border:1px solid #ddd;border-radius:8px;">

      <strong>Section ${sec.section}</strong>

      <select class="section-faculty-select"

        data-section="${sec._id}"
        multiple
        size="4">
        
  ${selectedFaculty.map(f => `
    <option value="${f.value}"
      ${savedFacultyIds.includes(f.value) ? "selected" : ""}>
      ${f.textContent}
    </option>
  `).join("")}
</select>
  <!-- ✅ LAB SELECT (CORRECT PLACE) -->
  ${showLab ? `
<div style="margin-top:10px;">
  <label><strong>Select Lab</strong></label>
  <select class="section-lab-select" data-section="${sec._id}">
    <option value="">Select Lab</option>
    ${labOptions}
  </select>
</div>
` : ""}
<!-- ✅ HOD OPTION -->
<div style="margin-top:8px;padding:8px;border:1px dashed #aaa;border-radius:6px;">
  <label style="font-weight:600;">
    <input type="checkbox"
           class="section-is-hod"
           data-section="${sec._id}"
           ${isHOD ? "checked" : ""}>
    HOD
  </label>

  <div class="hod-periods"
       data-section="${sec._id}"
       style="margin-top:6px;display:${isHOD ? "block" : "none"}">

    <strong>Allowed Periods</strong>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:4px;">
      ${[1,2,3,4,5,6,7].map(p => `
        <label>
          <input type="checkbox"
                 class="hod-period"
                 data-section="${sec._id}"
                 value="${p}"
                 ${hodPeriods.includes(p) ? "checked" : ""}>
          P${p}
        </label>
      `).join("")}
    </div>
  </div>
</div>



      <!-- ✅ USE FIXED SCHEDULE (PER SECTION) -->
      <label style="display:block;margin-top:6px;">
        <input type="checkbox"
               class="section-use-fixed"
               data-section="${sec._id}"
               ${useFixed ? "checked" : ""}>
        Use Fixed Schedule (Subject taught only on specific days/periods)
      </label>
      <div class="section-fixed-schedule"
           data-section="${sec._id}"
           style="display:${useFixed ? "block" : "none"}">

        ${DAYS.map((day, dIdx) => {
          const dayNum = dIdx + 1;
          const sel =
            fixedSchedule.find(fs => fs.day === dayNum)?.periods || [];

         return `
  <div style="margin-bottom:10px;">
    <strong>${day}</strong>
    <div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:6px;">
      ${Array.from({ length: 7 }, (_, p) => p + 1).map(period => `
        <label style="display:flex;align-items:center;gap:4px;">
          <input type="checkbox"
                 class="section-fixed-period"
                 data-section="${sec._id}"
                 data-day="${dayNum}"
                 value="${period}"
                 ${sel.includes(period) ? "checked" : ""}>
          P${period}
        </label>
      `).join("")}
    </div>
  </div>
`;

        }).join("")}
      </div>
<div class="section-days" style="margin-top:10px;">

  <strong>Allowed Teaching Days</strong>
  <div class="checkbox-group" style="display:flex;gap:10px;flex-wrap:wrap;">
    ${DAYS.map((day, idx) => `
      <label>
     <input type="checkbox"
  class="section-allowed-day"
  data-section="${sec._id}"
  value="${idx + 1}"
  ${
    !existing || !Array.isArray(existing.allowedDays)
      ? "checked"
      : existing.allowedDays.includes(idx + 1)
        ? "checked"
        : ""
  }>





        ${day}
      </label>
    `).join("")}
  </div>

  <strong style="margin-top:8px;display:block;">Free Days (Days Off)</strong>
  <div class="checkbox-group" style="display:flex;gap:10px;flex-wrap:wrap;">
    ${DAYS.map((day, idx) => `
      <label>
        <input type="checkbox"
       class="section-free-day"
       data-section="${sec._id}"
       value="${idx + 1}"
       ${existing?.freeDays?.includes(idx + 1) ? "checked" : ""}>

        ${day}
      </label>
    `).join("")}
  </div>

</div>



      <!-- ✅ FIXED SCHEDULE GRID (PER SECTION) -->
      
    </div>
  `;
});



    html += "</div>";
    mappingContainer.innerHTML = html;
  } else {
    mappingGroup.style.display = "none";
    mappingContainer.innerHTML = "";
  }
}

function toggleSubjectFields() {
  const type = document.getElementById("subject-type").value;
  const continuousGroup = document.getElementById("continuous-group");
  const electiveGroup = document.getElementById("elective-group");
  const labFacultyGroup = document.getElementById("lab-faculty-group");
const labTypeGroup = document.getElementById("lab-type-group");

  if (type === "Lab") {
    continuousGroup.style.display = "block";
    electiveGroup.style.display = "none";
    labFacultyGroup.style.display = "block";
    labTypeGroup.style.display = "block";
   

    document.getElementById("subject-continuous").checked = true;
    document.getElementById("continuous-hours-group").style.display = "block";
  const labType = document.getElementById("subject-lab-type")?.value;
const hoursSelect = document.getElementById("subject-continuous-hours");

if (labType === "three") {
  hoursSelect.value = "3";
  hoursSelect.disabled = true;
} else {
  hoursSelect.disabled = false;
}

  } else if (type === "Theory") {
    continuousGroup.style.display = "block";
    electiveGroup.style.display = "block";
    labFacultyGroup.style.display = "none";
    labTypeGroup.style.display = "none";
   

  } else if (type === "Games") {
    continuousGroup.style.display = "none";
    electiveGroup.style.display = "none";
    labFacultyGroup.style.display = "none";
    labTypeGroup.style.display = "none";
    

    document.getElementById("subject-hours").value = 1;
  }
}

function toggleGroupInput() {
  const checked = document.getElementById("subject-has-group").checked;
  document.getElementById("group-number-group").style.display =
    checked ? "block" : "none";
}


function toggleContinuousHours() {
  const continuous = document.getElementById("subject-continuous").checked;
  document.getElementById("continuous-hours-group").style.display = continuous
    ? "block"
    : "none";
}

async function saveSubject(event) {
  event.preventDefault();
  const hasGroup =
  document.getElementById("subject-has-group")?.checked || false;

const groupNumber = hasGroup
  ? parseInt(document.getElementById("subject-group-number").value)
  : null;

if (hasGroup && !groupNumber) {
  showAlert("Enter group number", "error");
  return;
}
  

  const selectedFaculty = Array.from(
    document.getElementById("subject-faculty").selectedOptions,
  ).map((opt) => opt.value);

  // Collect fixed schedule data
  

  // Collect section faculty allocation
  const sectionFacultyAllocation = [];

document.querySelectorAll(".section-allocation-item").forEach(item => {
  const sectionId =
    item.querySelector(".section-faculty-select").dataset.section;
   const labElement = item.querySelector(".section-lab-select");
const subjectType = document.getElementById("subject-type").value;
const lab = subjectType === "Lab" && labElement ? labElement.value : null;
  const faculty = Array.from(
    item.querySelector(".section-faculty-select").selectedOptions
  ).map(o => o.value);
const allowedDays = Array.from(
  item.querySelectorAll(".section-allowed-day:checked")
).map(cb => parseInt(cb.value));

const freeDays = Array.from(
  item.querySelectorAll(".section-free-day:checked")
).map(cb => parseInt(cb.value));

  const useFixedSchedule =
    item.querySelector(".section-use-fixed")?.checked || false;

  let fixedSchedule = [];

  if (useFixedSchedule) {
    const map = {};
    item.querySelectorAll(".section-fixed-period:checked").forEach(cb => {
      const day = +cb.dataset.day;
      if (!map[day]) map[day] = [];
      map[day].push(+cb.value);
    });

    fixedSchedule = Object.entries(map).map(([day, periods]) => ({
      day: +day,
      periods
    }));
  }
  const isHOD =
    item.querySelector(".section-is-hod")?.checked || false;

  const hodAllowedPeriods = isHOD
    ? Array.from(item.querySelectorAll(".hod-period:checked")).map(cb =>
        parseInt(cb.value)
      )
    : [];
  
sectionFacultyAllocation.push({
  section: sectionId,
  faculty,
  lab, // ✅ IMPORTANT
  isHOD,
  hodAllowedPeriods,
  useFixedSchedule,
  fixedSchedule,
  allowedDays,
  freeDays
});

  
});
const code = document.getElementById("subject-code").value.toUpperCase();

if (!code) {
  showAlert("Subject code is required", "error");
  return;
}

  const data = {
    name: document.getElementById("subject-name").value,
    code: document.getElementById("subject-code").value.toUpperCase(),
    department: document.getElementById("subject-dept").value,
    year: parseInt(document.getElementById("subject-year").value),
    subjectType: document.getElementById("subject-type").value,
  hasGroup,
groupNumber,
    weeklyHours: parseInt(document.getElementById("subject-hours").value),
    isProfessionalElective: document.getElementById("subject-elective")
      ? document.getElementById("subject-elective").checked
      : false,
    requiresContinuousPeriod: document.getElementById("subject-continuous")
      ? document.getElementById("subject-continuous").checked
      : false,
    continuousHours: document.getElementById("subject-continuous")?.checked
  ? parseInt(document.getElementById("subject-continuous-hours").value)
  : null,
    ...(document.getElementById("subject-type").value === "Lab" && {
  labType: document.getElementById("subject-lab-type").value,
}),

    labFacultyCount: document.getElementById("subject-lab-faculty")
      ? parseInt(document.getElementById("subject-lab-faculty").value)
      : 1,
    faculty: selectedFaculty,
    
    sectionFacultyAllocation:
      sectionFacultyAllocation.length > 0
        ? sectionFacultyAllocation
        : undefined,
  };

  showLoading();
  try {
    const url = currentEditId
      ? `${API_URL}/subjects/${currentEditId}`
      : `${API_URL}/subjects`;
    const method = currentEditId ? "PUT" : "POST";

    const response = await fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert(
        `Subject ${currentEditId ? "updated" : "created"} successfully!`,
        "success",
      );
      closeModal();
      await loadSubjects();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error saving subject: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function editSubject(id) {
  showSubjectForm(id);
}

async function deleteSubject(id) {
  if (!confirm("Are you sure you want to delete this subject?")) return;

  showLoading();
  try {
    const response = await fetch(`${API_URL}/subjects/${id}`, {
      method: "DELETE",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Subject deleted successfully!", "success");
      await loadSubjects();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error deleting subject: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== LAB CRUD ====================

function showLabForm(id = null) {
  currentEditId = id;
  const lab = id ? labs.find((l) => l._id === id) : null;

  const deptOptions = departments
    .map(
      (d) =>
        `<option value="${d._id}" ${lab && lab.department && lab.department._id === d._id ? "selected" : ""}>${d.name}</option>`,
    )
    .join("");

  const form = `
        <h2>${id ? "Edit" : "Add"} Lab</h2>
        <form onsubmit="saveLab(event)">
            <div class="form-group">
                <label>Lab Name *</label>
                <input type="text" id="lab-name" value="${lab ? lab.name : ""}" required>
            </div>
            <div class="form-group">
                <label>Lab Code *</label>
                <input type="text" id="lab-code" value="${lab ? lab.code : ""}" required>
            </div>
            <div class="form-group">
                <label>Department *</label>
                <select id="lab-dept" required>
                    <option value="">Select Department</option>
                    ${deptOptions}
                </select>
            </div>
            <div class="form-group">
                <label>Capacity</label>
                <input type="number" id="lab-capacity" value="${lab ? lab.capacity : 30}" min="10">
            </div>
            <button type="submit" class="btn btn-primary">Save</button>
            <button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
        </form>
    `;

  showModal(form);
}

async function saveLab(event) {
  event.preventDefault();

  const data = {
    name: document.getElementById("lab-name").value,
    code: document.getElementById("lab-code").value,
    department: document.getElementById("lab-dept").value,
    capacity: parseInt(document.getElementById("lab-capacity").value),
  };

  showLoading();
  try {
    const url = currentEditId
      ? `${API_URL}/labs/${currentEditId}`
      : `${API_URL}/labs`;
    const method = currentEditId ? "PUT" : "POST";

    const response = await fetch(url, {
      method: method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert(
        `Lab ${currentEditId ? "updated" : "created"} successfully!`,
        "success",
      );
      closeModal();
      await loadLabs();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error saving lab: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function editLab(id) {
  showLabForm(id);
}

async function deleteLab(id) {
  if (!confirm("Are you sure you want to delete this lab?")) return;

  showLoading();
  try {
    const response = await fetch(`${API_URL}/labs/${id}`, {
      method: "DELETE",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Lab deleted successfully!", "success");
      await loadLabs();
      updateStatistics();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error deleting lab: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== TIMETABLE GENERATION ====================

function showGenerateModal() {
  const form = `
        <h2>Generate Timetable</h2>
        <p>This will generate timetable for all departments, years, and sections based on current data.</p>
        <form onsubmit="generateTimetable(event)">
            <div class="form-group">
                <label>Academic Year *</label>
                <input type="text" id="academic-year" placeholder="2024-2025" required>
            </div>
            <div class="form-group">
                <label>Semester *</label>
                <select id="semester" required>
                    <option value="">Select Semester</option>
                    <option value="1">Semester 1</option>
                    <option value="2">Semester 2</option>
                </select>
            </div>
            <div class="alert alert-info">
                <strong>Note:</strong> Generation may take a few moments. Please wait...
            </div>
            <button type="submit" class="btn btn-success">Generate</button>
            <button type="button" class="btn btn-danger" onclick="closeModal()">Cancel</button>
        </form>
    `;

  showModal(form);
}

async function generateTimetable(event) {
  event.preventDefault();

  const data = {
    academicYear: document.getElementById("academic-year").value,
    semester: parseInt(document.getElementById("semester").value),
  };

  showLoading();
  closeModal();

  try {
    const response = await fetch(`${API_URL}/timetable/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });

    const result = await response.json();

    if (result.success) {
      showAlert("✅ Timetable generated successfully!", "success");
      await loadRecentTimetables();

     if (result.errors && result.errors.length > 0) {
  const errorMsg = `
    <div style="padding:20px;">
      <h3 style="color:#e67e22;">⚠ Missing Periods</h3>
      
      <div style="
        margin-top:10px;
        padding:15px;
        background:#fff3cd;
        border-radius:8px;
        border:1px solid #ffeeba;
      ">
        ${result.errors
          .map(
            (err) => `
          <div style="
            padding:8px 0;
            border-bottom:1px solid #ddd;
            font-weight:500;
          ">
            ${err}
          </div>
        `,
          )
          .join("")}
      </div>
    </div>
  `;
  showModal(errorMsg);
}
    } else {
      const errorMsg = `
                <div class="alert alert-error">
                    <strong>Error generating timetable:</strong>
                    <ul>
                        ${result.errors.map((err) => `<li>${err}</li>`).join("")}
                    </ul>
                </div>
            `;
      showModal(errorMsg);
    }
  } catch (error) {
    showAlert("Error generating timetable: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// ==================== TIMETABLE VIEWING ====================

function updateTimetableView() {
  const viewType = document.getElementById("view-type").value;
  const select = document.getElementById("entity-select");
  select.innerHTML = '<option value="">Select...</option>';

  if (viewType === "section") {
    sections.forEach((section) => {
      const option = document.createElement("option");
      option.value = section._id;
      option.textContent = `${section.department ? section.department.name : "N/A"} - Year ${section.year} - Section ${section.section}`;
      select.appendChild(option);
    });
  } else if (viewType === "faculty") {
    faculty.forEach((fac) => {
      const option = document.createElement("option");
      option.value = fac._id;
      option.textContent = `${fac.name} (${fac.employeeId})`;
      select.appendChild(option);
    });
  }
}

async function loadTimetable() {
  const viewType = document.getElementById("view-type").value;
  const entityId = document.getElementById("entity-select").value;

  if (!entityId) {
    document.getElementById("timetable-view").innerHTML =
      '<p class="text-muted">Please select an option to view timetable.</p>';
    return;
  }

  showLoading();
  try {
    const url =
      viewType === "section"
        ? `${API_URL}/timetable/section/${entityId}`
        : `${API_URL}/timetable/faculty/${entityId}`;
if (labs.length === 0) {
  await loadLabs();
}
    const response = await fetch(url);
    const result = await response.json();

    if (result.success) {
      renderTimetableGrid(result.data);
    } else {
      document.getElementById("timetable-view").innerHTML =
        `<div class="alert alert-error">${result.message}</div>`;
    }
  } catch (error) {
    showAlert("Error loading timetable: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

function renderTimetableGrid(data) {
  const container = document.getElementById("timetable-view");

  let html = `
        <div class="timetable-info">
            <h3>Academic Year: ${data.academicYear} | Semester: ${data.semester}</h3>
        </div>
        <div class="timetable-grid">
            <table class="timetable-table">
                <thead>
                    <tr>
                        <th>Day/Period</th>
                        ${Array.from({ length: PERIODS }, (_, i) => `<th>Period ${i + 1}</th>`).join("")}
                    </tr>
                </thead>
                <tbody>
    `;

  for (let day = 1; day <= 6; day++) {
    html += `<tr><th>${DAYS[day - 1]}</th>`;

    for (let period = 1; period <= PERIODS; period++) {
      const slot = data.schedule[day][period];

      if (slot) {
       const cellClass =
  slot.subject && slot.subject.isProfessionalElective
    ? "timetable-cell-elective"
    : slot.subject && slot.subject.subjectType === "Lab"
    ? "timetable-cell-lab"
    : slot.subject && slot.subject.subjectType === "Games"
    ? "timetable-cell-games"
    : "timetable-cell-theory";

        const facultyNames = slot.faculty
          ? slot.faculty.map((f) => f.name).join(", ")
          : "TBA";
      let subjectName = slot.subject ? slot.subject.name : "N/A";

if (slot.lab) {
  subjectName += " - " + (slot.lab.code || slot.lab.name || "");
}
// ✅ ADD THIS BLOCK

        html += `
                    <td>
                        <div class="timetable-cell ${cellClass}">
                            <div class="subject-name">${subjectName}</div>
                            <div class="faculty-name">${facultyNames}</div>
                            ${slot.isElective ? "<small>Elective</small>" : ""}
                        </div>
                    </td>
                `;
      } else {
        html += "<td></td>";
      }
    }

    html += "</tr>";
  }

  html += `
                </tbody>
            </table>
        </div>
    `;

  container.innerHTML = html;
}

function printTimetable() {
  window.print();
}

// ==================== UTILITY FUNCTIONS ====================

function showModal(content) {
  const modal = document.getElementById("modal");
  document.getElementById("modal-body").innerHTML = content;
  modal.style.display = "block";
}

function closeModal() {
  document.getElementById("modal").style.display = "none";
  currentEditId = null;
}

function showLoading() {
  document.getElementById("loading").style.display = "flex";
}

function hideLoading() {
  document.getElementById("loading").style.display = "none";
}

function showAlert(message, type = "info") {
  const alertDiv = document.createElement("div");
  alertDiv.className = `alert alert-${type}`;
  alertDiv.textContent = message;
  alertDiv.style.position = "fixed";
  alertDiv.style.top = "20px";
  alertDiv.style.right = "20px";
  alertDiv.style.zIndex = "9999";
  alertDiv.style.minWidth = "300px";
  alertDiv.style.animation = "slideDown 0.3s ease";

  document.body.appendChild(alertDiv);

  setTimeout(() => {
    alertDiv.style.animation = "fadeOut 0.3s ease";
    setTimeout(() => alertDiv.remove(), 300);
  }, 3000);
}

async function initSampleData() {
  if (
    !confirm(
      "This will clear all existing data and load sample data. Continue?",
    )
  ) {
    return;
  }

  showLoading();
  try {
    const response = await fetch(`${API_URL}/init-sample-data`, {
      method: "POST",
    });

    const result = await response.json();

    if (result.success) {
      showAlert("Sample data initialized successfully!", "success");
      await loadAllData();
    } else {
      showAlert(result.message, "error");
    }
  } catch (error) {
    showAlert("Error initializing sample data: " + error.message, "error");
  } finally {
    hideLoading();
  }
}

// Close modal when clicking outside
window.onclick = function (event) {
  const modal = document.getElementById("modal");
  if (event.target === modal) {
    closeModal();
  }
};
