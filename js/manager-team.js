(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/team";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const byId = function (id) { return document.getElementById(id); };
    let teamMembers = [];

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
    const role = normalizeRole(user.role);
    if (role !== "Manager") {
        window.location.replace(ROLE_PAGES[role] || "login.html");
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
        return String(status || "Not Started").toLowerCase().replace(/\s+/g, "-");
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date);
    }

    function setupIdentity() {
        const name = String(user.fullName || "Rami Saad");
        byId("profileName").textContent = name;
        byId("managerRole").textContent = "Manager";
        byId("profileAvatar").textContent = initials(name);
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

    function updateKpis() {
        byId("teamMembersCount").textContent = teamMembers.length;
        byId("activeOnboardingCount").textContent = teamMembers.filter(function (employee) { return employee.status === "In Progress"; }).length;
        byId("completedOnboardingCount").textContent = teamMembers.filter(function (employee) { return employee.status === "Completed"; }).length;
        byId("notStartedCount").textContent = teamMembers.filter(function (employee) { return employee.status === "Not Started"; }).length;
    }

    function populateDepartments() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(teamMembers.map(function (employee) { return employee.department; }).filter(Boolean))).sort();
        select.innerHTML = '<option value="">All departments</option>' + departments.map(function (department) {
            return '<option value="' + escapeHtml(department) + '">' + escapeHtml(department) + "</option>";
        }).join("");
        if (departments.includes(selected)) select.value = selected;
    }

    function filteredMembers() {
        const query = byId("teamSearch").value.trim().toLowerCase();
        const department = byId("departmentFilter").value;
        const status = byId("statusFilter").value;
        return teamMembers.filter(function (employee) {
            const haystack = [employee.fullName, employee.email, employee.workEmail, employee.position].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) &&
                (!department || employee.department === department) &&
                (!status || employee.status === status);
        });
    }

    function cardHtml(employee) {
        const progress = Number(employee.progress || 0);
        return '<article class="manager-member-card"><div class="member-card-head"><span class="manager-avatar">' + escapeHtml(initials(employee.fullName)) +
            '</span><span class="member-card-person"><strong>' + escapeHtml(employee.fullName) + "</strong><small>" +
            escapeHtml(employee.position || "Position not set") + " · " + escapeHtml(employee.department || "No department") +
            '</small></span><span class="manager-status manager-status--' + statusSlug(employee.status) + '">' + escapeHtml(employee.status) +
            '</span></div><div class="member-card-details"><p>Email <strong>' + escapeHtml(employee.email || employee.workEmail || "Not set") +
            "</strong></p><p>Start Date <strong>" + escapeHtml(formatDate(employee.startDate)) + "</strong></p><p>Template <strong>" +
            escapeHtml(employee.template || "Unassigned") + '</strong></p></div><div class="member-progress-meta"><span>Onboarding progress</span><strong>' +
            progress + '%</strong></div><div class="member-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
            progress + '"><i style="width:' + progress + '%"></i></div><div class="member-card-actions"><a href="manager-workflows.html">View Workflow</a><a href="manager-tasks.html">View Tasks</a></div></article>';
    }

    function renderCards(members) {
        byId("teamCardGrid").innerHTML = members.length ? members.map(cardHtml).join("") :
            '<div class="manager-team-empty">No team members found.</div>';
    }

    function renderTable(members) {
        byId("teamResults").textContent = "Showing " + members.length + " of " + teamMembers.length + " team members";
        if (!members.length) {
            byId("teamTableBody").innerHTML = '<tr><td colspan="8" class="manager-team-empty-cell">No team members found.</td></tr>';
            return;
        }
        byId("teamTableBody").innerHTML = members.map(function (employee) {
            const progress = Number(employee.progress || 0);
            return '<tr><td><div class="table-member-person"><span class="manager-avatar">' + escapeHtml(initials(employee.fullName)) +
                "</span><span><strong>" + escapeHtml(employee.fullName) + "</strong><small>" + escapeHtml(employee.email || "") +
                "</small></span></div></td><td>" + escapeHtml(employee.position || "Not set") + "</td><td>" +
                escapeHtml(employee.department || "Not set") + "</td><td>" + escapeHtml(formatDate(employee.startDate)) + "</td><td>" +
                escapeHtml(employee.template || "Unassigned") + '</td><td><div class="table-member-progress"><div><i style="width:' +
                progress + '%"></i></div><strong>' + progress + '%</strong></div></td><td><span class="manager-status manager-status--' +
                statusSlug(employee.status) + '">' + escapeHtml(employee.status) +
                '</span></td><td><div class="table-member-actions"><a href="manager-workflows.html">Workflow</a><a href="manager-tasks.html">Tasks</a></div></td></tr>';
        }).join("");
    }

    function renderTeam() {
        const members = filteredMembers();
        renderCards(members);
        renderTable(members);
    }

    async function loadTeam(showConfirmation) {
        const refresh = byId("refreshTeamBtn");
        refresh.disabled = true;
        byId("teamError").hidden = true;
        try {
            const response = await fetch(API_URL, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("Manager team API returned status " + response.status);
            const data = await response.json();
            if (!Array.isArray(data)) throw new Error("Manager team API returned an unexpected response.");
            teamMembers = data;
            updateKpis();
            populateDepartments();
            renderTeam();
            if (showConfirmation) {
                byId("teamError").textContent = "Team data refreshed.";
                byId("teamError").className = "manager-team-error manager-team-success";
                byId("teamError").hidden = false;
            }
        } catch (error) {
            teamMembers = [];
            updateKpis();
            renderCards([]);
            renderTable([]);
            byId("teamError").textContent = "Unable to load team data. Please make sure the backend server is running.";
            byId("teamError").className = "manager-team-error";
            byId("teamError").hidden = false;
            console.error("Manager team load error:", error);
        } finally {
            refresh.disabled = false;
        }
    }

    byId("teamSearch").addEventListener("input", renderTeam);
    byId("departmentFilter").addEventListener("change", renderTeam);
    byId("statusFilter").addEventListener("change", renderTeam);
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("teamSearch").value = "";
        byId("departmentFilter").value = "";
        byId("statusFilter").value = "";
        renderTeam();
    });
    byId("refreshTeamBtn").addEventListener("click", function () { loadTeam(true); });

    setupIdentity();
    setupNavigation();
    loadTeam(false);
}());
