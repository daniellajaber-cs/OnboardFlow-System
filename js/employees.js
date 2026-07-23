// ==============================
// OnboardFlow Employee Page
// Week 4 - Forms + API + Database Integration
// ==============================

const API_URL = "http://localhost:5000/api/employees";

// Select form elements
const employeeForm = document.getElementById("employeeForm");
const employeeIdInput = document.getElementById("employeeId");

const fullNameInput = document.getElementById("fullName");
const emailInput = document.getElementById("email");
const passwordInput = document.getElementById("password");
const phoneInput = document.getElementById("phone");
const positionInput = document.getElementById("position");
const departmentInput = document.getElementById("department");
const managerInput = document.getElementById("manager");
const startDateInput = document.getElementById("startDate");
const workEmailInput = document.getElementById("workEmail");
const roleInput = document.getElementById("role");
const templateInput = document.getElementById("template");
const statusInput = document.getElementById("status");

const submitBtn = document.getElementById("submitBtn");
const formSuccess = document.getElementById("formSuccess");
const employeeTableBody = document.getElementById("employeeTableBody");

// Select error message elements
const fullNameError = document.getElementById("fullNameError");
const emailError = document.getElementById("emailError");
const passwordError = document.getElementById("passwordError");
const phoneError = document.getElementById("phoneError");
const positionError = document.getElementById("positionError");
const departmentError = document.getElementById("departmentError");
const startDateError = document.getElementById("startDateError");
const workEmailError = document.getElementById("workEmailError");
const roleError = document.getElementById("roleError");
const templateError = document.getElementById("templateError");
const statusError = document.getElementById("statusError");

// Clear all validation errors
function clearErrors() {
    fullNameError.textContent = "";
    emailError.textContent = "";
    passwordError.textContent = "";
    phoneError.textContent = "";
    positionError.textContent = "";
    departmentError.textContent = "";
    startDateError.textContent = "";
    workEmailError.textContent = "";
    roleError.textContent = "";
    templateError.textContent = "";
    statusError.textContent = "";

    fullNameInput.classList.remove("input-error");
    emailInput.classList.remove("input-error");
    passwordInput.classList.remove("input-error");
    phoneInput.classList.remove("input-error");
    positionInput.classList.remove("input-error");
    departmentInput.classList.remove("input-error");
    startDateInput.classList.remove("input-error");
    workEmailInput.classList.remove("input-error");
    roleInput.classList.remove("input-error");
    templateInput.classList.remove("input-error");
    statusInput.classList.remove("input-error");
}

// Show error message
function showError(input, errorElement, message) {
    errorElement.textContent = message;
    input.classList.add("input-error");
}

// Basic email validation
function isValidEmail(email) {
    return email.includes("@") && email.includes(".");
}

// Validate employee form
function validateForm() {
    clearErrors();

    let isValid = true;

    if (fullNameInput.value.trim() === "") {
        showError(fullNameInput, fullNameError, "Full name is required.");
        isValid = false;
    }

    if (emailInput.value.trim() === "") {
        showError(emailInput, emailError, "Email is required.");
        isValid = false;
    } else if (!isValidEmail(emailInput.value.trim())) {
        showError(emailInput, emailError, "Please enter a valid email address.");
        isValid = false;
    }

    if (passwordInput.value.trim() === "") {
        showError(passwordInput, passwordError, "Password is required.");
        isValid = false;
    } else if (passwordInput.value.trim().length < 6) {
        showError(passwordInput, passwordError, "Password must be at least 6 characters.");
        isValid = false;
    }

    if (phoneInput.value.trim() === "") {
        showError(phoneInput, phoneError, "Phone number is required.");
        isValid = false;
    }

    if (positionInput.value.trim() === "") {
        showError(positionInput, positionError, "Position is required.");
        isValid = false;
    }

    if (departmentInput.value === "") {
        showError(departmentInput, departmentError, "Department is required.");
        isValid = false;
    }

    if (startDateInput.value === "") {
        showError(startDateInput, startDateError, "Start date is required.");
        isValid = false;
    }

    if (workEmailInput.value.trim() === "") {
        showError(workEmailInput, workEmailError, "Work email is required.");
        isValid = false;
    } else if (!isValidEmail(workEmailInput.value.trim())) {
        showError(workEmailInput, workEmailError, "Please enter a valid work email.");
        isValid = false;
    }

    if (roleInput.value === "") {
        showError(roleInput, roleError, "Role is required.");
        isValid = false;
    }

    if (templateInput.value === "") {
        showError(templateInput, templateError, "Onboarding template is required.");
        isValid = false;
    }

    if (statusInput.value === "") {
        showError(statusInput, statusError, "Status is required.");
        isValid = false;
    }

    return isValid;
}

// Return CSS class based on employee status
function getStatusClass(status) {
    if (status === "Completed") {
        return "status-completed";
    }

    if (status === "In Progress") {
        return "status-in-progress";
    }

    return "status-not-started";
}

// Fetch employees from backend/database
async function loadEmployees() {
    try {
        const response = await fetch(API_URL);
        const employees = await response.json();

        renderEmployees(employees);
    } catch (error) {
        employeeTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">
                    Error loading employees. Make sure the backend server is running.
                </td>
            </tr>
        `;

        console.error("Fetch employees error:", error);
    }
}

// Render employees in the table
function renderEmployees(employees) {
    if (employees.length === 0) {
        employeeTableBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-table">No employees found in database.</td>
            </tr>
        `;
        return;
    }

    employeeTableBody.innerHTML = "";

    employees.forEach(function (employee) {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td>${employee.Id}</td>
            <td>${employee.FullName}</td>
            <td>${employee.Email}</td>
            <td>${employee.Position}</td>
            <td>${employee.Department}</td>
            <td>
                <span class="status-badge ${getStatusClass(employee.Status)}">
                    ${employee.Status}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="edit-btn" type="button" onclick="editEmployee(${employee.Id})">
                        Edit
                    </button>
                    <button class="delete-btn" type="button" onclick="deleteEmployee(${employee.Id})">
                        Delete
                    </button>
                </div>
            </td>
        `;

        employeeTableBody.appendChild(row);
    });
}

// Get form data
function getEmployeeFormData() {
    return {
        fullName: fullNameInput.value.trim(),
        email: emailInput.value.trim(),
        password: passwordInput.value.trim(),
        phone: phoneInput.value.trim(),
        position: positionInput.value.trim(),
        department: departmentInput.value,
        manager: managerInput.value.trim(),
        startDate: startDateInput.value,
        workEmail: workEmailInput.value.trim(),
        role: roleInput.value,
        template: templateInput.value,
        status: statusInput.value
    };
}

// Handle form submit for create/update
employeeForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    if (!validateForm()) {
        formSuccess.classList.add("hidden");
        return;
    }

    const employeeId = employeeIdInput.value;
    const employeeData = getEmployeeFormData();

    try {
        let response;

        if (employeeId) {
            // Update existing employee
            response = await fetch(`${API_URL}/${employeeId}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(employeeData)
            });
        } else {
            // Create new employee
            response = await fetch(API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(employeeData)
            });
        }

        const data = await response.json();

        if (!response.ok) {
            formSuccess.textContent = data.error || "Something went wrong.";
            formSuccess.classList.remove("hidden");
            return;
        }

        if (employeeId) {
            formSuccess.textContent = "Employee updated successfully.";
        } else {
            formSuccess.textContent = "Employee created successfully and saved in database.";
        }

        formSuccess.classList.remove("hidden");

        employeeForm.reset();
        employeeIdInput.value = "";
        submitBtn.textContent = "Create Employee";

        await loadEmployees();

    } catch (error) {
        formSuccess.textContent = "Error connecting to backend API. Make sure the server is running.";
        formSuccess.classList.remove("hidden");
        console.error("Save employee error:", error);
    }
});

// Edit employee
async function editEmployee(id) {
    try {
        const response = await fetch(API_URL);
        const employees = await response.json();

        const employee = employees.find(function (item) {
            return item.Id === id;
        });

        if (!employee) {
            alert("Employee not found.");
            return;
        }

        employeeIdInput.value = employee.Id;
        fullNameInput.value = employee.FullName;
        emailInput.value = employee.Email;
        passwordInput.value = employee.Password;
        phoneInput.value = employee.Phone;
        positionInput.value = employee.Position;
        departmentInput.value = employee.Department;
        managerInput.value = employee.Manager || "";
        startDateInput.value = employee.StartDate;
        workEmailInput.value = employee.WorkEmail;
        roleInput.value = employee.Role;
        templateInput.value = employee.Template;
        statusInput.value = employee.Status;

        submitBtn.textContent = "Update Employee";

        window.scrollTo({
            top: 0,
            behavior: "smooth"
        });

    } catch (error) {
        console.error("Edit employee error:", error);
        alert("Error loading employee data.");
    }
}

// Delete employee
async function deleteEmployee(id) {
    const confirmDelete = confirm("Are you sure you want to delete this employee?");

    if (!confirmDelete) {
        return;
    }

    try {
        const response = await fetch(`${API_URL}/${id}`, {
            method: "DELETE"
        });

        const data = await response.json();

        if (!response.ok) {
            alert(data.error || "Failed to delete employee.");
            return;
        }

        formSuccess.textContent = "Employee deleted successfully.";
        formSuccess.classList.remove("hidden");

        await loadEmployees();

    } catch (error) {
        console.error("Delete employee error:", error);
        alert("Error connecting to backend API.");
    }
}

// Clear errors while typing/selecting
const inputs = [
    fullNameInput,
    emailInput,
    passwordInput,
    phoneInput,
    positionInput,
    departmentInput,
    startDateInput,
    workEmailInput,
    roleInput,
    templateInput,
    statusInput
];

inputs.forEach(function (input) {
    input.addEventListener("input", function () {
        clearErrors();
    });

    input.addEventListener("change", function () {
        clearErrors();
    });
});

// Load employees when page opens
loadEmployees();