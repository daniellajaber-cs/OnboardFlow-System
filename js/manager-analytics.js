(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/analytics";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const byId = function (id) { return document.getElementById(id); };
    let analytics = null;
    let records = [];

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
    if (!user) { window.location.replace("login.html"); return; }
    const role = normalizeRole(user.role);
    if (role !== "Manager") { window.location.replace(ROLE_PAGES[role] || "login.html"); return; }

    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }

    function initials(name) {
        return String(name || "U").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "U";
    }

    function slug(value) {
        return String(value || "").toLowerCase().replace(/\s+/g, "-");
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" })
            .format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }

    function setupIdentity() {
        const name = String(user.fullName || "Rami Saad");
        byId("profileName").textContent = name;
        byId("managerRole").textContent = "Manager";
        byId("profileAvatar").textContent = initials(name);
    }

    function setupNavigation() {
        const toggle = byId("menuToggle");
        function setMenu(open) {
            document.body.classList.toggle("sidebar-open", open);
            toggle.setAttribute("aria-expanded", String(open));
        }
        toggle.addEventListener("click", function () { setMenu(!document.body.classList.contains("sidebar-open")); });
        byId("sidebarBackdrop").addEventListener("click", function () { setMenu(false); });
        byId("logoutBtn").addEventListener("click", function () {
            localStorage.removeItem(STORAGE_KEY);
            window.location.href = "login.html";
        });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setMenu(false); });
    }

    function showMessage(message, success) {
        const element = byId("analyticsMessage");
        element.textContent = message;
        element.className = "manager-analytics-message" + (success ? " manager-analytics-success" : "");
        element.hidden = false;
    }

    function renderKpis(summary) {
        byId("teamMembersCount").textContent = Number(summary.teamMembers) || 0;
        byId("activeOnboardingCount").textContent = Number(summary.activeOnboarding) || 0;
        byId("completionRate").textContent = (Number(summary.completionRate) || 0) + "%";
        byId("pendingTasksCount").textContent = Number(summary.pendingTasks) || 0;
        byId("overdueTasksCount").textContent = Number(summary.overdueTasks) || 0;
        byId("needsReviewCount").textContent = Number(summary.needsReview) || 0;
    }

    function renderOnboardingChart(items) {
        const total = items.reduce(function (sum, item) { return sum + Number(item.count || 0); }, 0);
        byId("onboardingTotal").textContent = total + (total === 1 ? " employee" : " employees");
        if (!total) {
            byId("onboardingStatusChart").innerHTML = '<div class="manager-analytics-empty">No team analytics data found.</div>';
            return;
        }
        byId("onboardingStatusChart").innerHTML = items.map(function (item) {
            const percent = Math.round((Number(item.count || 0) / total) * 100);
            return '<div class="analytics-bar-row analytics-bar-row--' + slug(item.status) + '"><label>' +
                escapeHtml(item.status) + '</label><div class="analytics-bar-track"><i style="width:' + percent +
                '%"></i></div><strong>' + Number(item.count || 0) + "</strong></div>";
        }).join("");
    }

    function renderTaskChart(items) {
        const values = {};
        items.forEach(function (item) { values[item.status] = Number(item.count || 0); });
        const pending = values.Pending || 0;
        const progress = values["In Progress"] || 0;
        const completed = values.Completed || 0;
        const total = pending + progress + completed;
        const pendingEnd = total ? (pending / total) * 100 : 0;
        const progressEnd = total ? pendingEnd + (progress / total) * 100 : 0;
        byId("taskTotal").textContent = total + (total === 1 ? " task" : " tasks");
        byId("donutTotal").textContent = total;
        byId("taskDonut").style.background = total ?
            "conic-gradient(#f59e0b 0 " + pendingEnd + "%,#2563eb " + pendingEnd + "% " + progressEnd + "%,#16a36a " + progressEnd + "% 100%)" :
            "conic-gradient(#e8ebf0 0 100%)";
        byId("taskLegend").innerHTML =
            '<p><i style="background:#f59e0b"></i>Pending <strong>' + pending + '</strong></p>' +
            '<p><i style="background:#2563eb"></i>In Progress <strong>' + progress + '</strong></p>' +
            '<p><i style="background:#16a36a"></i>Completed <strong>' + completed + "</strong></p>";
    }

    function renderDepartments(items) {
        if (!items.length) {
            byId("departmentBreakdown").innerHTML = '<div class="manager-analytics-empty">No team analytics data found.</div>';
            return;
        }
        byId("departmentBreakdown").innerHTML = items.map(function (item) {
            const total = Number(item.totalEmployees || 0);
            const completed = Number(item.completed || 0);
            const percent = total ? Math.round((completed / total) * 100) : 0;
            return '<div class="manager-department-row"><label>' + escapeHtml(item.department) +
                '</label><div class="manager-department-track"><i style="width:' + percent +
                '%"></i></div><span class="manager-department-meta"><strong>' + percent +
                "% complete</strong><span>" + total + " employees</span><span>" + Number(item.inProgress || 0) +
                " active</span></span></div>";
        }).join("");
    }

    function populateDepartments() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(records.map(function (record) { return record.department; }).filter(Boolean))).sort();
        select.innerHTML = '<option value="">All departments</option>' + departments.map(function (department) {
            return '<option value="' + escapeHtml(department) + '">' + escapeHtml(department) + "</option>";
        }).join("");
        if (departments.includes(selected)) select.value = selected;
    }

    function filteredRecords() {
        const query = byId("recordSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const department = byId("departmentFilter").value;
        return records.filter(function (record) {
            const haystack = [record.fullName, record.position, record.department, record.template].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) && (!status || record.status === status) &&
                (!department || record.department === department);
        });
    }

    function renderRecords() {
        const visible = filteredRecords();
        byId("recordResults").textContent = "Showing " + visible.length + " of " + records.length + " team records";
        if (!visible.length) {
            byId("recordTableBody").innerHTML = '<tr><td colspan="8" class="manager-analytics-empty-cell">No team analytics data found.</td></tr>';
            return;
        }
        byId("recordTableBody").innerHTML = visible.map(function (record) {
            const progress = Math.max(0, Math.min(100, Number(record.progress) || 0));
            return '<tr><td><div class="manager-analytics-person"><span class="manager-avatar">' + escapeHtml(initials(record.fullName)) +
                "</span><span><strong>" + escapeHtml(record.fullName) + "</strong><small>" + Number(record.completedTasks || 0) +
                " completed tasks</small></span></div></td><td>" + escapeHtml(record.position || "Not set") + "</td><td>" +
                escapeHtml(record.department || "Not set") + "</td><td>" + escapeHtml(record.template || "Unassigned") +
                "</td><td>" + escapeHtml(formatDate(record.startDate)) + '</td><td><div class="manager-record-progress"><div><i style="width:' +
                progress + '%"></i></div><strong>' + progress + "%</strong></div></td><td>" + Number(record.pendingTasks || 0) +
                '</td><td><span class="manager-analytics-status manager-analytics-status--' + slug(record.status) + '">' +
                escapeHtml(record.status) + "</span></td></tr>";
        }).join("");
    }

    async function loadAnalytics(showConfirmation) {
        const refresh = byId("refreshAnalyticsBtn");
        refresh.disabled = true;
        byId("analyticsMessage").hidden = true;
        try {
            const response = await fetch(API_URL, { headers: { Accept: "application/json" } });
            let data = {};
            try { data = await response.json(); } catch (error) { data = {}; }
            if (!response.ok) throw new Error(data.error || "Request failed with status " + response.status);
            if (!data.summary || !Array.isArray(data.teamRecords)) throw new Error("Unexpected manager analytics response.");
            analytics = data;
            records = data.teamRecords;
            renderKpis(data.summary);
            renderOnboardingChart(data.onboardingStatusBreakdown || []);
            renderTaskChart(data.taskStatusBreakdown || []);
            renderDepartments(data.departmentBreakdown || []);
            populateDepartments();
            renderRecords();
            if (showConfirmation) showMessage("Team analytics refreshed.", true);
        } catch (error) {
            analytics = null;
            records = [];
            renderKpis({});
            renderOnboardingChart([]);
            renderTaskChart([]);
            renderDepartments([]);
            renderRecords();
            showMessage("Unable to load team analytics. Please make sure the backend server is running.", false);
            console.error("Manager analytics load error:", error);
        } finally {
            refresh.disabled = false;
        }
    }

    byId("recordSearch").addEventListener("input", renderRecords);
    byId("statusFilter").addEventListener("change", renderRecords);
    byId("departmentFilter").addEventListener("change", renderRecords);
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("recordSearch").value = "";
        byId("statusFilter").value = "";
        byId("departmentFilter").value = "";
        renderRecords();
    });
    byId("refreshAnalyticsBtn").addEventListener("click", function () { loadAnalytics(true); });

    setupIdentity();
    setupNavigation();
    loadAnalytics(false);
}());
