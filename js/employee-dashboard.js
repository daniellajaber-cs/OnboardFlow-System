(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employee/dashboard";
    const TASK_STATUS_URL = "http://localhost:5000/api/employee/tasks/";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = {
        Admin: "admin-dashboard.html",
        HR: "hr-dashboard.html",
        Manager: "manager-dashboard.html"
    };
    const KPI_CARDS = [
        { label: "My Progress", key: "myProgress", suffix: "%", icon: "%", meta: "Overall onboarding completion" },
        { label: "Pending Tasks", key: "pendingTasks", suffix: "", icon: "!", meta: "Tasks waiting for completion" },
        { label: "Completed Tasks", key: "completedTasks", suffix: "", icon: "✓", meta: "Finished onboarding tasks" },
        { label: "Days Until Start", key: "daysUntilStart", suffix: "", icon: "▣", meta: "Until your start date" }
    ];
    const FALLBACK_TIMELINE = [
        "Documents Submitted",
        "Account Setup",
        "Equipment Assignment",
        "Manager Introduction",
        "Policy Review"
    ];
    let dashboardData = null;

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

    function setIdentity(name) {
        const fullName = String(name || user.fullName || "Maya Hassan").trim();
        const firstName = fullName.split(/\s+/)[0] || "Maya";
        byId("profileName").textContent = fullName;
        byId("profileRole").textContent = "Employee";
        byId("profileAvatar").textContent = initials(fullName);
        byId("welcomeTitle").textContent = "Welcome back, " + firstName;
    }
    function setMessage(message) {
        byId("dashboardMessage").textContent = message || "";
        byId("dashboardMessage").hidden = !message;
    }
    function statusSlug(value) {
        return String(value || "Not Started").trim().toLowerCase().replace(/\s+/g, "-");
    }
    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        return new Intl.DateTimeFormat("en-US", { month: "short", day: "2-digit", year: "numeric" })
            .format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }
    function safeNumber(value) {
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    function renderLoading() {
        byId("kpiGrid").innerHTML = KPI_CARDS.map(function (card) {
            return '<article class="kpi-card"><div class="kpi-card__top"><span class="kpi-card__icon">' +
                escapeHtml(card.icon) + '</span></div><p class="kpi-card__value skeleton">00</p><p class="kpi-card__label">' +
                escapeHtml(card.label) + '</p><p class="kpi-card__meta">' + escapeHtml(card.meta) + "</p></article>";
        }).join("");
        byId("profileDetails").innerHTML = '<p class="empty-state">Loading your onboarding profile...</p>';
        byId("timeline").innerHTML = '<li class="empty-state">Loading your timeline...</li>';
        byId("tasksBody").innerHTML = '<tr><td colspan="5" class="empty-state">Loading your tasks...</td></tr>';
    }
    function renderSummary(summary) {
        byId("kpiGrid").innerHTML = KPI_CARDS.map(function (card) {
            return '<article class="kpi-card"><div class="kpi-card__top"><span class="kpi-card__icon">' +
                escapeHtml(card.icon) + '</span></div><p class="kpi-card__value">' + safeNumber(summary[card.key]) +
                escapeHtml(card.suffix) + '</p><p class="kpi-card__label">' + escapeHtml(card.label) +
                '</p><p class="kpi-card__meta">' + escapeHtml(card.meta) + "</p></article>";
        }).join("");
    }
    function renderProfile(employee) {
        const fields = [
            ["MN", "Full name", employee.fullName],
            ["PO", "Position", employee.position],
            ["DP", "Department", employee.department],
            ["MG", "Manager", employee.manager],
            ["SD", "Start date", formatDate(employee.startDate)],
            ["EM", "Work email", employee.workEmail],
            ["TP", "Template", employee.template]
        ];
        byId("profileDetails").innerHTML = fields.map(function (field) {
            return '<div class="detail"><span class="detail__icon">' + escapeHtml(field[0]) +
                '</span><span><small>' + escapeHtml(field[1]) + '</small><strong>' +
                escapeHtml(field[2] || "Not set") + "</strong></span></div>";
        }).join("");

        const status = employee.status || "Not Started";
        const progress = Math.min(100, Math.max(0, safeNumber(employee.progress)));
        byId("employeeStatus").textContent = status;
        byId("employeeStatus").className = "badge badge--" + statusSlug(status);
        byId("progressPercent").textContent = progress + "%";
        byId("progressBar").style.width = progress + "%";
        byId("progressTrack").setAttribute("aria-valuenow", String(progress));
    }
    function prioritySlug(value) {
        const priority = String(value || "Low").toLowerCase();
        return priority === "high" ? "high" : priority === "medium" ? "medium" : "low";
    }
    function filteredTasks() {
        if (!dashboardData) return [];
        const query = byId("taskSearch").value.trim().toLowerCase();
        return dashboardData.tasks.filter(function (task) {
            return !query || [task.title, task.department, task.priority, task.status].join(" ").toLowerCase().includes(query);
        });
    }
    function renderTasks() {
        const tasks = filteredTasks();
        if (!tasks.length) {
            byId("tasksBody").innerHTML = '<tr><td colspan="5" class="empty-state">' +
                (dashboardData && dashboardData.tasks.length ? "No tasks match your search." : "You have no assigned onboarding tasks.") + "</td></tr>";
            return;
        }
        byId("tasksBody").innerHTML = tasks.map(function (task) {
            const completed = task.status === "Completed";
            return '<tr><td class="task-name"><strong>' + escapeHtml(task.title) + '</strong><small>' +
                escapeHtml(task.department || "Unassigned") + '</small></td><td><span class="badge badge--' +
                prioritySlug(task.priority) + '">' + escapeHtml(task.priority || "Low") + '</span></td><td>' +
                escapeHtml(formatDate(task.dueDate)) + '</td><td><span class="badge badge--' +
                statusSlug(task.status) + '">' + escapeHtml(task.status || "Pending") +
                '</span></td><td>' + (completed
                    ? '<button class="task-action" type="button" disabled>View</button>'
                    : '<button class="task-action task-action--complete" type="button" data-complete-task="' +
                        escapeHtml(task.id) + '">Mark Complete</button>') + "</td></tr>";
        }).join("");
    }
    function renderTimeline(timeline) {
        const steps = Array.isArray(timeline) && timeline.length
            ? timeline
            : FALLBACK_TIMELINE.map(function (title) { return { title: title, status: "Pending" }; });
        byId("timeline").innerHTML = steps.map(function (step) {
            const slug = statusSlug(step.status);
            const symbol = step.status === "Completed" ? "✓" : step.status === "In Progress" ? "●" : "";
            return '<li class="timeline__item timeline__item--' + slug + '"><span class="timeline__dot">' +
                symbol + '</span><span class="timeline__copy"><strong>' + escapeHtml(step.title) +
                "</strong><small>" + escapeHtml(step.status === "In Progress" ? "Current step" : step.status) +
                "</small></span></li>";
        }).join("");
    }

    async function readJson(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) { const error = new Error((data && (data.message || data.error)) || "Request failed."); error.status = response.status; throw error; }
        return data;
    }
    async function loadDashboard() {
        renderLoading();
        setMessage("");
        try {
            const data = await readJson(await fetch(API_URL, { headers: identityHeaders(false) }));
            if (!data || !data.employee || !data.summary || !Array.isArray(data.tasks)) {
                throw new Error("The dashboard returned an unexpected response.");
            }
            dashboardData = data;
            setIdentity(data.employee.fullName);
            renderSummary(data.summary);
            renderProfile(data.employee);
            renderTasks();
            renderTimeline(data.timeline);
        } catch (error) {
            console.error("Employee dashboard load error:", error);
            dashboardData = { tasks: [] };
            renderSummary({});
            document.querySelectorAll(".kpi-card__value").forEach(function (value) { value.textContent = "—"; });
            byId("profileDetails").innerHTML = '<p class="empty-state">Your onboarding profile is unavailable.</p>';
            byId("tasksBody").innerHTML = '<tr><td colspan="5" class="empty-state">Your tasks are unavailable.</td></tr>';
            renderTimeline([]);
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
            await loadDashboard();
        } catch (error) {
            console.error("Employee task completion error:", error);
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
    byId("taskSearch").addEventListener("input", renderTasks);
    byId("tasksBody").addEventListener("click", function (event) {
        const button = event.target.closest("[data-complete-task]");
        if (button) markComplete(button.dataset.completeTask, button);
    });
    setIdentity(user.fullName);
    setupNavigation();
    loadDashboard();
}());
