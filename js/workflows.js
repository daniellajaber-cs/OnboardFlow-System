(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employees";
    const TASKS_API_URL = "http://localhost:5000/api/tasks";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const ROLE_LABELS = { Admin: "Admin Portal", HR: "HR Admin", Manager: "Manager Portal", Employee: "Employee Portal" };
    let employees = [];
    let tasks = [];

    const byId = function (id) { return document.getElementById(id); };

    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();
        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";
        return "";
    }

    function storedUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
        catch (error) { localStorage.removeItem(STORAGE_KEY); return null; }
    }

    const user = storedUser();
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

    function tasksFor(employee) {
        return tasks.filter(function (task) {
            return Number(task.EmployeeId) === Number(employee.Id) ||
                (!task.EmployeeId && String(task.EmployeeName || "") === String(employee.FullName || ""));
        });
    }

    function progressFor(employee) {
        const workflowTasks = tasksFor(employee);
        if (workflowTasks.length) {
            const completed = workflowTasks.filter(function (task) { return task.Status === "Completed"; }).length;
            return Math.round((completed / workflowTasks.length) * 100);
        }
        if (employee.Status === "Completed") return 100;
        if (employee.Status === "In Progress") return 60;
        return 0;
    }

    function statusSlug(status) {
        if (status === "Completed") return "completed";
        if (status === "In Progress") return "in-progress";
        return "not-started";
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date);
    }

    function populateFilter(id, values, label) {
        const select = byId(id);
        const selected = select.value;
        const unique = Array.from(new Set(values.filter(Boolean))).sort();
        select.innerHTML = '<option value="">All ' + label + "</option>" + unique.map(function (value) {
            return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + "</option>";
        }).join("");
        if (unique.indexOf(selected) !== -1) select.value = selected;
    }

    function updateSummary() {
        byId("totalWorkflows").textContent = employees.length;
        byId("activeWorkflows").textContent = employees.filter(function (employee) { return employee.Status === "In Progress"; }).length;
        byId("completedWorkflows").textContent = employees.filter(function (employee) { return employee.Status === "Completed"; }).length;
        byId("notStartedWorkflows").textContent = employees.filter(function (employee) { return employee.Status === "Not Started"; }).length;
    }

    function filteredEmployees() {
        const query = byId("workflowSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const template = byId("templateFilter").value;
        const department = byId("departmentFilter").value;
        return employees.filter(function (employee) {
            const haystack = [employee.FullName, employee.Position, employee.Template, employee.Department].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) &&
                (!status || employee.Status === status) &&
                (!template || employee.Template === template) &&
                (!department || employee.Department === department);
        });
    }

    function stepList(progress) {
        const steps = [];
        return steps.map(function (step, index) {
            const done = progress >= (index + 1) * 33;
            return '<li class="' + (done ? "done" : "") + '"><i>' + (done ? "✓" : "") + "</i>" + step + "</li>";
        }).join("");
    }

    function renderCards(visible) {
        const grid = byId("workflowCardGrid");
        if (!visible.length) {
            grid.innerHTML = '<div class="workflow-empty">No workflow journeys match the current filters.</div>';
            return;
        }
        grid.innerHTML = visible.map(function (employee) {
            const progress = progressFor(employee);
            const status = employee.Status || "Not Started";
            return '<article class="journey-card"><div class="journey-card__header"><span class="journey-avatar">' + escapeHtml(initials(employee.FullName)) +
                '</span><span class="journey-person"><strong>' + escapeHtml(employee.FullName || "Unnamed employee") + "</strong><small>" +
                escapeHtml(employee.Position || "Position not set") + '</small></span><span class="workflow-status workflow-status--' + statusSlug(status) + '">' +
                escapeHtml(status) + '</span></div><div class="journey-meta"><span>' + escapeHtml(employee.Department || "No department") + " · " +
                escapeHtml(employee.Template || "No template") + "</span><span>" + progress + '%</span></div><div class="workflow-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
                progress + '"><i style="width:' + progress + '%"></i></div><ul class="journey-steps">' + stepList(progress) + "</ul></article>";
        }).join("");
    }

    function renderTable(visible) {
        const body = byId("workflowTableBody");
        byId("workflowResults").textContent = "Showing " + visible.length + " of " + employees.length + " workflows";
        if (!visible.length) {
            body.innerHTML = '<tr><td colspan="7" class="workflow-empty-cell">No workflow records match the current filters.</td></tr>';
            return;
        }
        body.innerHTML = visible.map(function (employee) {
            const progress = progressFor(employee);
            const status = employee.Status || "Not Started";
            return '<tr><td><div class="workflow-table__person"><span class="journey-avatar">' + escapeHtml(initials(employee.FullName)) +
                "</span><span><strong>" + escapeHtml(employee.FullName || "Unnamed employee") + "</strong><small>" +
                escapeHtml(employee.Position || "Position not set") + "</small></span></div></td><td>" + escapeHtml(employee.Template || "Unassigned") +
                "</td><td>" + escapeHtml(employee.Department || "Unassigned") + '</td><td><div class="table-progress"><div class="workflow-progress"><i style="width:' +
                progress + '%"></i></div><strong>' + progress + '%</strong></div></td><td><span class="workflow-status workflow-status--' +
                statusSlug(status) + '">' + escapeHtml(status) + "</span></td><td>" + escapeHtml(formatDate(employee.StartDate)) +
                '</td><td><a class="workflow-action" href="employees.html">Edit</a></td></tr>';
        }).join("");
    }

    function render() {
        const visible = filteredEmployees();
        renderCards(visible);
        renderTable(visible);
    }

    async function loadWorkflows(showConfirmation) {
        const refreshButton = byId("refreshBtn");
        refreshButton.disabled = true;
        byId("workflowMessage").hidden = true;
        try {
            const responses = await Promise.all([
                fetch(API_URL, { headers: { Accept: "application/json" } }),
                fetch(TASKS_API_URL, { headers: { Accept: "application/json" } })
            ]);
            if (!responses[0].ok || !responses[1].ok) throw new Error("Workflow APIs returned status " + responses[0].status + "/" + responses[1].status);
            const data = await Promise.all([responses[0].json(), responses[1].json()]);
            if (!Array.isArray(data[0]) || !Array.isArray(data[1])) throw new Error("Workflow APIs returned an unexpected response.");
            employees = data[0].filter(function (employee) { return String(employee.Role || "").toLowerCase() === "employee"; });
            tasks = data[1];
            updateSummary();
            populateFilter("templateFilter", employees.map(function (employee) { return employee.Template; }), "templates");
            populateFilter("departmentFilter", employees.map(function (employee) { return employee.Department; }), "departments");
            render();
            if (showConfirmation) {
                byId("workflowMessage").textContent = "Workflow data refreshed.";
                byId("workflowMessage").className = "workflow-message workflow-message--success";
                byId("workflowMessage").hidden = false;
            }
        } catch (error) {
            employees = [];
            tasks = [];
            updateSummary();
            byId("workflowCardGrid").innerHTML = '<div class="workflow-empty">Unable to load workflow journeys. Make sure the backend server is running.</div>';
            byId("workflowTableBody").innerHTML = '<tr><td colspan="7" class="workflow-empty-cell">Workflow data is currently unavailable.</td></tr>';
            byId("workflowResults").textContent = "Workflow records unavailable";
            byId("workflowMessage").textContent = "Could not connect to the employee service on localhost:5000.";
            byId("workflowMessage").className = "workflow-message";
            byId("workflowMessage").hidden = false;
            console.error("Workflow load error:", error);
        } finally {
            refreshButton.disabled = false;
        }
    }

    ["workflowSearch", "statusFilter", "templateFilter", "departmentFilter"].forEach(function (id) {
        byId(id).addEventListener(id === "workflowSearch" ? "input" : "change", render);
    });
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("workflowSearch").value = "";
        byId("statusFilter").value = "";
        byId("templateFilter").value = "";
        byId("departmentFilter").value = "";
        render();
    });
    byId("refreshBtn").addEventListener("click", function () { loadWorkflows(true); });

    setupIdentity();
    setupNavigation();
    loadWorkflows(false);
}());
