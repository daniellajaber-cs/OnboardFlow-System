(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employee/onboarding";
    const TASK_STATUS_URL = "http://localhost:5000/api/employee/tasks/";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = {
        Admin: "admin-dashboard.html",
        HR: "hr-dashboard.html",
        Manager: "manager-dashboard.html"
    };
    let onboardingData = null;

    function byId(id) { return document.getElementById(id); }
    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }
    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();
        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";
        return "";
    }
    function readUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
        catch (error) { localStorage.removeItem(STORAGE_KEY); return null; }
    }
    function initials(name) {
        return String(name || "Maya Hassan").trim().split(/\s+/).slice(0, 2)
            .map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "MH";
    }
    function logout() {
        localStorage.removeItem(STORAGE_KEY);
        window.location.href = "login.html";
    }

    const user = readUser();
    if (!user) {
        window.location.replace("login.html");
        return;
    }
    const userRole = normalizeRole(user.role);
    if (userRole !== "Employee") {
        window.location.replace(ROLE_PAGES[userRole] || "login.html");
        return;
    }
    function identityHeaders(json) {
        const headers = { Accept: "application/json", "X-OnboardFlow-User-Email": user.email, "X-OnboardFlow-User-Role": user.role };
        if (json) headers["Content-Type"] = "application/json";
        return headers;
    }
    function loadErrorMessage(error) {
        if (error.status === 401 || error.status === 403) return "Your Employee session could not be verified.";
        if (error.status === 404) return "Your employee onboarding profile has not been created yet.";
        if (error.status >= 500) return "Unable to load your onboarding information.";
        return "Unable to connect to the OnboardFlow backend.";
    }

    function statusSlug(value) {
        return String(value || "Pending").trim().toLowerCase().replace(/\s+/g, "-");
    }
    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" })
            .format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    function safeNumber(value) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }
    function setIdentity(name) {
        const fullName = String(name || user.fullName || "Maya Hassan").trim();
        byId("profileName").textContent = fullName;
        byId("profileRole").textContent = "Employee";
        byId("profileAvatar").textContent = initials(fullName);
    }
    function setMessage(message) {
        byId("pageMessage").textContent = message || "";
        byId("pageMessage").hidden = !message;
    }
    function renderOverview(employee, summary) {
        const progress = Math.min(100, Math.max(0, safeNumber(summary.progress)));
        const details = [
            ["Department", employee.department],
            ["Manager", employee.manager],
            ["Start date", formatDate(employee.startDate)],
            ["Work email", employee.workEmail]
        ];
        byId("employeeName").textContent = employee.fullName || "Employee";
        byId("employeePosition").textContent = employee.position || "Position not set";
        byId("employeeDetails").innerHTML = details.map(function (detail) {
            return '<div class="overview-detail"><small>' + escapeHtml(detail[0]) + '</small><strong>' +
                escapeHtml(detail[1] || "Not set") + "</strong></div>";
        }).join("");
        byId("employeeStatus").textContent = employee.status || "Not Started";
        byId("employeeStatus").className = "badge badge--" + statusSlug(employee.status || "Not Started");
        byId("progressValue").textContent = progress + "%";
        byId("progressBar").style.width = progress + "%";
        byId("progressTrack").setAttribute("aria-valuenow", String(progress));
    }
    function renderTemplate(template) {
        if (!template) {
            byId("templateDetails").innerHTML = '<p class="empty-state">No onboarding template found.</p>';
            return;
        }
        byId("templateDetails").innerHTML = '<h3 class="template-title">' + escapeHtml(template.templateName) +
            '</h3><div class="template-meta"><div><small>Category</small><strong>' +
            escapeHtml(template.category || "Not set") + '</strong></div><div><small>Departments</small><strong>' +
            escapeHtml(template.department || "Not set") + '</strong></div><div><small>Duration</small><strong>' +
            safeNumber(template.durationDays) + ' days</strong></div><div><small>Template ID</small><strong>#' +
            escapeHtml(template.id) + '</strong></div></div><p class="template-description">' +
            escapeHtml(template.description || "No template description available.") + "</p>";
    }
    function renderSummary(summary) {
        const metrics = [
            ["Total steps", summary.totalSteps],
            ["Completed", summary.completedSteps],
            ["Remaining", summary.pendingSteps],
            ["Progress", safeNumber(summary.progress) + "%"]
        ];
        byId("summaryMetrics").innerHTML = metrics.map(function (metric) {
            return '<div class="summary-metric"><span>' + escapeHtml(metric[0]) + '</span><strong>' +
                escapeHtml(metric[1]) + "</strong></div>";
        }).join("");
        byId("stepSummary").textContent = safeNumber(summary.completedSteps) + " of " +
            safeNumber(summary.totalSteps) + " steps completed";
    }
    function filteredSteps() {
        if (!onboardingData) return [];
        const query = byId("onboardingSearch").value.trim().toLowerCase();
        return onboardingData.steps.filter(function (step) {
            return !query || [step.stepTitle, step.responsibleDepartment, step.status].join(" ").toLowerCase().includes(query);
        });
    }
    function filteredTasks() {
        if (!onboardingData) return [];
        const query = byId("onboardingSearch").value.trim().toLowerCase();
        return onboardingData.tasks.filter(function (task) {
            return !query || [task.title, task.department, task.priority, task.status].join(" ").toLowerCase().includes(query);
        });
    }
    function renderSteps() {
        const steps = filteredSteps();
        if (!steps.length) {
            byId("onboardingSteps").innerHTML = '<li class="empty-state">No onboarding steps found.</li>';
            return;
        }
        byId("onboardingSteps").innerHTML = steps.map(function (step) {
            const status = step.status || "Pending";
            const completed = status === "Completed";
            return '<li class="onboarding-step onboarding-step--' + statusSlug(status) + '"><span class="step-marker">' +
                (completed ? "✓" : escapeHtml(step.stepOrder)) + '</span><div class="step-content"><div class="step-content__top"><div><h3>' +
                escapeHtml(step.stepTitle) + '</h3><div class="step-badges"><span class="department-badge">' +
                escapeHtml(step.responsibleDepartment || "Unassigned") + '</span><span class="requirement-badge">' +
                (Number(step.isRequired) === 1 ? "Required" : "Optional") + '</span></div><p class="step-order">Step ' +
                escapeHtml(step.stepOrder) + '</p></div><span class="badge badge--' + statusSlug(status) + '">' +
                escapeHtml(status) + "</span></div></div></li>";
        }).join("");
    }
    function prioritySlug(value) {
        const priority = String(value || "Low").toLowerCase();
        return priority === "high" ? "high" : priority === "medium" ? "medium" : "low";
    }
    function renderTasks() {
        const tasks = filteredTasks();
        if (!tasks.length) {
            byId("tasksBody").innerHTML = '<tr><td colspan="5" class="empty-state">No assigned tasks found.</td></tr>';
            return;
        }
        byId("tasksBody").innerHTML = tasks.map(function (task) {
            const completed = task.status === "Completed";
            return '<tr><td class="task-name"><strong>' + escapeHtml(task.title) + '</strong><small>' +
                escapeHtml(task.department || "Unassigned") + '</small></td><td><span class="badge badge--' +
                prioritySlug(task.priority) + '">' + escapeHtml(task.priority || "Low") + '</span></td><td>' +
                escapeHtml(formatDate(task.dueDate)) + '</td><td><span class="badge badge--' +
                statusSlug(task.status) + '">' + escapeHtml(task.status || "Pending") + '</span></td><td>' +
                (completed ? '<button class="task-action" type="button" disabled>Completed</button>' :
                    '<button class="task-action task-action--complete" type="button" data-complete-task="' +
                    escapeHtml(task.id) + '">Mark Complete</button>') + "</td></tr>";
        }).join("");
    }
    function renderSearchResults() {
        renderSteps();
        renderTasks();
    }
    async function readJson(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) { const error = new Error((data && (data.message || data.error)) || "Request failed."); error.status = response.status; throw error; }
        return data;
    }
    async function loadOnboarding() {
        setMessage("");
        try {
            const data = await readJson(await fetch(API_URL, { headers: identityHeaders(false) }));
            if (!data || !data.employee || !data.summary || !Array.isArray(data.steps) || !Array.isArray(data.tasks)) {
                throw new Error("The onboarding API returned an unexpected response.");
            }
            onboardingData = data;
            setIdentity(data.employee.fullName);
            renderOverview(data.employee, data.summary);
            renderTemplate(data.template);
            renderSummary(data.summary);
            renderSearchResults();
        } catch (error) {
            console.error("Employee onboarding load error:", error);
            onboardingData = { steps: [], tasks: [] };
            byId("employeeName").textContent = "Onboarding unavailable";
            byId("employeePosition").textContent = "";
            byId("employeeDetails").innerHTML = "";
            renderTemplate(null);
            renderSummary({ totalSteps: 0, completedSteps: 0, pendingSteps: 0, progress: 0 });
            document.querySelectorAll("#summaryMetrics strong").forEach(function (value) { value.textContent = "—"; });
            byId("stepSummary").textContent = "Onboarding progress is unavailable";
            renderSearchResults();
            setMessage(loadErrorMessage(error));
        }
    }
    async function markComplete(taskId, button) {
        button.disabled = true;
        button.textContent = "Updating...";
        setMessage("");
        try {
            await readJson(await fetch(TASK_STATUS_URL + encodeURIComponent(taskId) + "/status", {
                method: "PUT",
                headers: identityHeaders(true),
                body: JSON.stringify({ status: "Completed" })
            }));
            await loadOnboarding();
        } catch (error) {
            console.error("Employee onboarding task update error:", error);
            button.disabled = false;
            button.textContent = "Mark Complete";
            setMessage(error.message || "Unable to update this task.");
        }
    }
    function setupNavigation() {
        const menuButton = byId("menuButton");
        const backdrop = byId("sidebarBackdrop");
        function setOpen(open) {
            document.body.classList.toggle("sidebar-open", open);
            menuButton.setAttribute("aria-expanded", String(open));
        }
        menuButton.addEventListener("click", function () { setOpen(!document.body.classList.contains("sidebar-open")); });
        backdrop.addEventListener("click", function () { setOpen(false); });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setOpen(false); });
    }

    byId("logoutButton").addEventListener("click", logout);
    byId("onboardingSearch").addEventListener("input", renderSearchResults);
    byId("tasksBody").addEventListener("click", function (event) {
        const button = event.target.closest("[data-complete-task]");
        if (button) markComplete(button.dataset.completeTask, button);
    });
    setIdentity(user.fullName);
    setupNavigation();
    loadOnboarding();
}());
