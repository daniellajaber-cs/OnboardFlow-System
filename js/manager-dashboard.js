(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/dashboard";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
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
    const userRole = normalizeRole(user.role);
    if (userRole !== "Manager") {
        window.location.replace(ROLE_PAGES[userRole] || "login.html");
        return;
    }

    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    function initials(name) {
        return String(name || "U").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "U";
    }

    function statusSlug(status) {
        return String(status || "Pending").toLowerCase().replace(/\s+/g, "-");
    }

    function prioritySlug(priority) {
        const value = String(priority || "Low").toLowerCase();
        return ["low", "medium", "high", "urgent"].includes(value) ? value : "low";
    }

    function formatDate(value, includeYear) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return new Intl.DateTimeFormat("en", includeYear ? { month: "short", day: "2-digit", year: "numeric" } : { month: "short", day: "2-digit" }).format(date);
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
        byId("logoutBtn").addEventListener("click", logout);
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setMenu(false); });
    }

    function renderIdentity(manager) {
        const name = manager.fullName || user.fullName || "Rami Saad";
        byId("managerName").textContent = name.split(/\s+/)[0];
        byId("profileName").textContent = name;
        byId("managerRole").textContent = manager.role || "Manager";
        byId("profileAvatar").textContent = initials(name);
    }

    function renderSummary(summary) {
        byId("teamMembersCount").textContent = Number(summary.teamMembers || 0);
        byId("activeOnboardingCount").textContent = Number(summary.activeOnboarding || 0);
        byId("pendingTasksCount").textContent = Number(summary.pendingTasks || 0);
        byId("pendingApprovalsCount").textContent = Number(summary.pendingApprovals || 0);
    }

    function renderTeamProgress(employees) {
        if (!employees.length) {
            byId("teamProgressList").innerHTML = '<p class="manager-empty">No team members found.</p>';
            return;
        }
        byId("teamProgressList").innerHTML = employees.map(function (employee) {
            const progress = Number(employee.progress || 0);
            return '<div class="manager-progress-item manager-progress-item--' + statusSlug(employee.status) +
                '"><div class="manager-person"><span class="manager-avatar">' + escapeHtml(initials(employee.fullName)) +
                '</span><span><strong>' + escapeHtml(employee.fullName) + "</strong><small>" + escapeHtml(employee.position || "Position not set") +
                " · " + escapeHtml(employee.department || "No department") + '</small></span></div><div class="manager-progress-data"><div class="manager-progress-meta"><strong>' +
                progress + '%</strong><span class="manager-status manager-status--' + statusSlug(employee.status) + '">' + escapeHtml(employee.status) +
                '</span></div><div class="manager-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
                progress + '"><i style="width:' + progress + '%"></i></div></div><a class="manager-detail-arrow" href="manager-team.html" aria-label="View ' +
                escapeHtml(employee.fullName) + '">›</a></div>';
        }).join("");
    }

    function renderActionItems(items) {
        if (!items.length) {
            byId("actionItemsList").innerHTML = '<p class="manager-empty">No pending manager action items.</p>';
            return;
        }
        byId("actionItemsList").innerHTML = items.map(function (item) {
            const priority = item.priority || "Low";
            return '<article class="manager-action-item"><div class="manager-action-top"><span class="manager-priority manager-priority--' +
                prioritySlug(priority) + '">' + escapeHtml(priority) + '</span><time datetime="' + escapeHtml(item.dueDate) + '">' +
                escapeHtml(formatDate(item.dueDate, false)) + "</time></div><h3>" + escapeHtml(item.title) + "</h3><p>" +
                escapeHtml(item.employeeName || "Team member") + '</p><a href="manager-tasks.html">Review</a></article>';
        }).join("");
    }

    function renderUpcoming(employees) {
        if (!employees.length) {
            byId("upcomingStartDatesList").innerHTML = '<p class="manager-empty">No upcoming start dates.</p>';
            return;
        }
        byId("upcomingStartDatesList").innerHTML = employees.map(function (employee) {
            return '<div class="manager-start-item"><span class="manager-avatar">' + escapeHtml(initials(employee.fullName)) +
                '</span><span><strong>' + escapeHtml(employee.fullName) + "</strong><small>" + escapeHtml(employee.position || "Position not set") +
                '</small></span><time datetime="' + escapeHtml(employee.startDate) + '">' + escapeHtml(formatDate(employee.startDate, false)) + "</time></div>";
        }).join("");
    }

    function renderTasks(tasks) {
        if (!tasks.length) {
            byId("teamTasksTableBody").innerHTML = '<tr><td colspan="5" class="manager-empty-cell">No team tasks found.</td></tr>';
            return;
        }
        byId("teamTasksTableBody").innerHTML = tasks.map(function (task) {
            const priority = task.priority || "Low";
            return "<tr><td>" + escapeHtml(task.title) + "</td><td>" + escapeHtml(task.employeeName || "Team member") +
                '</td><td><span class="manager-priority manager-priority--' + prioritySlug(priority) + '">' + escapeHtml(priority) +
                "</span></td><td>" + escapeHtml(formatDate(task.dueDate, true)) + '</td><td><span class="manager-status manager-status--' +
                statusSlug(task.status) + '">' + escapeHtml(task.status) + "</span></td></tr>";
        }).join("");
    }

    async function loadManagerDashboard() {
        byId("dashboardError").hidden = true;
        try {
            const response = await fetch(API_URL, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("Manager dashboard API returned status " + response.status);
            const data = await response.json();
            if (!data || !data.manager || !data.summary || !Array.isArray(data.teamProgress) ||
                !Array.isArray(data.actionItems) || !Array.isArray(data.upcomingStartDates) || !Array.isArray(data.teamTasks)) {
                throw new Error("Manager dashboard API returned an unexpected response.");
            }
            renderIdentity(data.manager);
            renderSummary(data.summary);
            renderTeamProgress(data.teamProgress);
            renderActionItems(data.actionItems);
            renderUpcoming(data.upcomingStartDates);
            renderTasks(data.teamTasks);
        } catch (error) {
            byId("dashboardError").textContent = "Unable to load manager dashboard data. Please make sure the backend server is running.";
            byId("dashboardError").hidden = false;
            renderSummary({});
            renderTeamProgress([]);
            renderActionItems([]);
            renderUpcoming([]);
            renderTasks([]);
            console.error("Manager dashboard load error:", error);
        }
    }

    setupNavigation();
    loadManagerDashboard();
}());
