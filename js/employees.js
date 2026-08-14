(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employees";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const ROLE_LABELS = { Admin: "Admin Dashboard", HR: "HR Admin", Manager: "Manager Portal", Employee: "Employee Portal" };
    let employees = [];

    const byId = function (id) { return document.getElementById(id); };
    const form = byId("employeeForm");
    const fields = {
        fullName: byId("fullName"), email: byId("email"), password: byId("password"), phone: byId("phone"),
        position: byId("position"), department: byId("department"), manager: byId("manager"), startDate: byId("startDate"),
        workEmail: byId("workEmail"), role: byId("role"), template: byId("template"), status: byId("status")
    };
    const requiredFields = ["fullName", "email", "password", "phone", "position", "department", "startDate", "workEmail", "role", "template", "status"];

    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();
        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";
        return "";
    }

    function getUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
        catch (error) { localStorage.removeItem(STORAGE_KEY); return null; }
    }

    const user = getUser();
    if (!user) {
        window.location.replace("login.html");
        return;
    }

    const nativeFetch = window.fetch.bind(window);
    function authFetch(url, options) {
        options = options || {};
        options.headers = Object.assign({}, options.headers || {}, { "X-OnboardFlow-User-Email": user.email, "X-OnboardFlow-User-Role": user.role });
        return nativeFetch(url, options);
    }
    const fetch = authFetch;

    function initials(name) {
        return String(name || "User").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "U";
    }

    function setupIdentity() {
        const role = normalizeRole(user.role) || "Employee";
        const name = String(user.fullName || "User").trim();
        byId("profileName").textContent = name;
        byId("profileRole").textContent = role;
        byId("profileAvatar").textContent = initials(name);
        const dashboardLink = byId("dashboardLink");
        const sidebarRole = byId("sidebarRole");
        if (dashboardLink) dashboardLink.href = ROLE_PAGES[role];
        if (sidebarRole) sidebarRole.textContent = ROLE_LABELS[role];
    }

    function logout() {
        localStorage.removeItem(STORAGE_KEY);
        window.location.href = "login.html";
    }

    function setupNavigation() {
        const toggle = byId("menuToggle");
        const backdrop = byId("sidebarBackdrop");
        function setMenu(open) {
            document.body.classList.toggle("sidebar-open", open);
            toggle.setAttribute("aria-expanded", String(open));
        }
        toggle.addEventListener("click", function () { setMenu(!document.body.classList.contains("sidebar-open")); });
        backdrop.addEventListener("click", function () { setMenu(false); });
        document.querySelectorAll("[data-logout]").forEach(function (button) { button.addEventListener("click", logout); });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setMenu(false); });
    }

    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    function showMessage(message, type) {
        const element = byId("pageMessage");
        element.textContent = message || "";
        element.className = "page-message" + (type === "error" ? " page-message--error" : "");
        element.hidden = !message;
    }

    function statusClass(status) {
        if (status === "Completed") return "status-completed";
        if (status === "In Progress") return "status-in-progress";
        return "status-not-started";
    }

    function updateStats() {
        byId("totalCount").textContent = employees.length;
        byId("progressCount").textContent = employees.filter(function (item) { return item.Status === "In Progress"; }).length;
        byId("completedCount").textContent = employees.filter(function (item) { return item.Status === "Completed"; }).length;
        byId("notStartedCount").textContent = employees.filter(function (item) { return item.Status === "Not Started"; }).length;
    }

    function updateDepartmentFilter() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(employees.map(function (item) { return item.Department; }).filter(Boolean))).sort();
        select.innerHTML = '<option value="">All departments</option>' + departments.map(function (department) {
            return '<option value="' + escapeHtml(department) + '">' + escapeHtml(department) + "</option>";
        }).join("");
        if (departments.indexOf(selected) !== -1) select.value = selected;
    }

    function filteredEmployees() {
        const query = byId("employeeSearch").value.trim().toLowerCase();
        const department = byId("departmentFilter").value;
        const status = byId("statusFilter").value;
        return employees.filter(function (employee) {
            const haystack = [employee.FullName, employee.Email, employee.Position].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) &&
                (!department || employee.Department === department) &&
                (!status || employee.Status === status);
        });
    }

    function renderEmployees() {
        const visible = filteredEmployees();
        const body = byId("employeeTableBody");
        byId("resultsSummary").textContent = "Showing " + visible.length + " of " + employees.length + " employees";
        if (!visible.length) {
            body.innerHTML = '<tr><td colspan="7" class="empty-table">No employees match the current filters.</td></tr>';
            return;
        }
        body.innerHTML = visible.map(function (employee) {
            const id = Number(employee.Id);
            return "<tr><td>#" + escapeHtml(employee.Id) + '</td><td><span class="employee-name">' + escapeHtml(employee.FullName) +
                "</span></td><td>" + escapeHtml(employee.Email) + "</td><td>" + escapeHtml(employee.Position) +
                "</td><td>" + escapeHtml(employee.Department) + '</td><td><span class="status-badge ' + statusClass(employee.Status) + '">' +
                escapeHtml(employee.Status || "Not Started") + '</span></td><td><div class="action-buttons">' +
                '<button class="edit-btn" type="button" data-edit-id="' + id + '">Edit</button>' +
                '<button class="delete-btn" type="button" data-delete-id="' + id + '">Delete</button></div></td></tr>';
        }).join("");
    }

    async function readResponse(response) {
        let data;
        try { data = await response.json(); }
        catch (error) { data = null; }
        if (!response.ok) throw new Error((data && data.error) || "The server returned status " + response.status + ".");
        return data;
    }

    async function loadEmployees(options) {
        const refreshButton = byId("refreshBtn");
        refreshButton.disabled = true;
        if (!options || !options.silent) showMessage("", "");
        try {
            const data = await readResponse(await fetch(API_URL, { headers: { Accept: "application/json" } }));
            if (!Array.isArray(data)) throw new Error("The employee API returned an unexpected response.");
            employees = data;
            updateStats();
            updateDepartmentFilter();
            renderEmployees();
            if (options && options.notify) showMessage("Employee records refreshed.", "success");
        } catch (error) {
            employees = [];
            updateStats();
            byId("resultsSummary").textContent = "Employee records unavailable";
            byId("employeeTableBody").innerHTML = '<tr><td colspan="7" class="empty-table empty-table--error">Unable to load employees. Make sure the backend server is running.</td></tr>';
            showMessage("Could not connect to the employee service. Make sure the backend is running on localhost:5000.", "error");
            console.error("Load employees error:", error);
        } finally {
            refreshButton.disabled = false;
        }
    }

    function clearErrors() {
        requiredFields.forEach(function (name) {
            const error = byId(name + "Error");
            if (error) error.textContent = "";
            fields[name].classList.remove("input-error");
        });
    }

    function addError(name, message) {
        byId(name + "Error").textContent = message;
        fields[name].classList.add("input-error");
    }

    function validEmail(value) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }

    function validateForm() {
        clearErrors();
        let valid = true;
        requiredFields.forEach(function (name) {
            if (!fields[name].value.trim()) {
                addError(name, name === "startDate" ? "Start date is required." : "This field is required.");
                valid = false;
            }
        });
        if (fields.email.value && !validEmail(fields.email.value.trim())) { addError("email", "Enter a valid email address."); valid = false; }
        if (fields.workEmail.value && !validEmail(fields.workEmail.value.trim())) { addError("workEmail", "Enter a valid work email."); valid = false; }
        if (fields.password.value && fields.password.value.length < 6) { addError("password", "Password must be at least 6 characters."); valid = false; }
        return valid;
    }

    function formData() {
        return {
            fullName: fields.fullName.value.trim(), email: fields.email.value.trim(), password: fields.password.value,
            phone: fields.phone.value.trim(), position: fields.position.value.trim(), department: fields.department.value,
            manager: fields.manager.value.trim(), startDate: fields.startDate.value, workEmail: fields.workEmail.value.trim(),
            role: fields.role.value, template: fields.template.value, status: fields.status.value
        };
    }

    function resetForm() {
        form.reset();
        byId("employeeId").value = "";
        byId("submitBtn").textContent = "Create Employee";
        byId("formTitle").textContent = "Add Employee";
        byId("editingChip").hidden = true;
        clearErrors();
    }

    function editEmployee(id) {
        const employee = employees.find(function (item) { return Number(item.Id) === Number(id); });
        if (!employee) { showMessage("That employee record could not be found. Refresh and try again.", "error"); return; }
        byId("employeeId").value = employee.Id;
        const mapping = {
            fullName: "FullName", email: "Email", password: "Password", phone: "Phone", position: "Position",
            department: "Department", manager: "Manager", startDate: "StartDate", workEmail: "WorkEmail",
            role: "Role", template: "Template", status: "Status"
        };
        Object.keys(mapping).forEach(function (name) {
            const value = employee[mapping[name]] || "";
            fields[name].value = name === "startDate" ? String(value).slice(0, 10) : value;
        });
        byId("submitBtn").textContent = "Update Employee";
        byId("formTitle").textContent = "Edit Employee";
        byId("editingChip").hidden = false;
        clearErrors();
        byId("employeeFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
    }

    async function deleteEmployee(id) {
        const employee = employees.find(function (item) { return Number(item.Id) === Number(id); });
        if (!window.confirm("Delete " + (employee ? employee.FullName : "this employee") + "? This action cannot be undone.")) return;
        try {
            await readResponse(await fetch(API_URL + "/" + id, { method: "DELETE", headers: { Accept: "application/json" } }));
            if (String(byId("employeeId").value) === String(id)) resetForm();
            await loadEmployees({ silent: true });
            showMessage("Employee deleted successfully.", "success");
        } catch (error) {
            showMessage("The employee could not be deleted. " + error.message, "error");
            console.error("Delete employee error:", error);
        }
    }

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!validateForm()) return;
        const id = byId("employeeId").value;
        const submitButton = byId("submitBtn");
        submitButton.disabled = true;
        try {
            await readResponse(await fetch(id ? API_URL + "/" + id : API_URL, {
                method: id ? "PUT" : "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(formData())
            }));
            const message = id ? "Employee updated successfully." : "Employee created successfully.";
            resetForm();
            await loadEmployees({ silent: true });
            showMessage(message, "success");
        } catch (error) {
            showMessage("The employee could not be saved. " + error.message, "error");
            console.error("Save employee error:", error);
        } finally {
            submitButton.disabled = false;
        }
    });

    Object.keys(fields).forEach(function (name) {
        fields[name].addEventListener("input", function () {
            const error = byId(name + "Error");
            if (error) error.textContent = "";
            fields[name].classList.remove("input-error");
        });
    });
    ["employeeSearch", "departmentFilter", "statusFilter"].forEach(function (id) {
        byId(id).addEventListener(id === "employeeSearch" ? "input" : "change", renderEmployees);
    });
    byId("employeeTableBody").addEventListener("click", function (event) {
        const editButton = event.target.closest("[data-edit-id]");
        const deleteButton = event.target.closest("[data-delete-id]");
        if (editButton) editEmployee(editButton.dataset.editId);
        if (deleteButton) deleteEmployee(deleteButton.dataset.deleteId);
    });
    byId("addEmployeeBtn").addEventListener("click", function () {
        resetForm();
        byId("employeeFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
        fields.fullName.focus({ preventScroll: true });
    });
    byId("refreshBtn").addEventListener("click", function () { loadEmployees({ notify: true }); });
    byId("clearBtn").addEventListener("click", function (event) {
        event.preventDefault();
        resetForm();
    });

    setupIdentity();
    setupNavigation();
    loadEmployees();
}());
