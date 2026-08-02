(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/workflows";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const byId = function (id) { return document.getElementById(id); };
    let workflows = [];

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

    function statusSlug(status) {
        return String(status || "Not Started").toLowerCase().replace(/\s+/g, "-");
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

    function renderKpis(summary) {
        byId("teamWorkflowsCount").textContent = Number(summary.teamWorkflows) || 0;
        byId("inProgressCount").textContent = Number(summary.inProgress) || 0;
        byId("completedCount").textContent = Number(summary.completed) || 0;
        byId("needsReviewCount").textContent = Number(summary.needsReview) || 0;
    }

    function populateFilter(id, values, placeholder) {
        const select = byId(id);
        const selected = select.value;
        const options = Array.from(new Set(values.filter(Boolean))).sort();
        select.innerHTML = '<option value="">' + placeholder + "</option>" + options.map(function (value) {
            return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + "</option>";
        }).join("");
        if (options.includes(selected)) select.value = selected;
    }

    function filteredWorkflows() {
        const query = byId("workflowSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const department = byId("departmentFilter").value;
        const template = byId("templateFilter").value;
        return workflows.filter(function (workflow) {
            const haystack = [workflow.employeeName, workflow.position, workflow.department, workflow.template].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) && (!status || workflow.status === status) &&
                (!department || workflow.department === department) && (!template || workflow.template === template);
        });
    }

    function actionUrl(workflow, target) {
        return target + "?employeeId=" + encodeURIComponent(workflow.employeeId);
    }

    function cardHtml(workflow) {
        const progress = Math.max(0, Math.min(100, Number(workflow.progress) || 0));
        const reviewBadge = workflow.needsReview ? '<span class="workflow-review-badge">Needs Review</span>' : "";
        return '<article class="workflow-card"><div class="workflow-card-head"><span class="manager-avatar">' +
            escapeHtml(initials(workflow.employeeName)) + '</span><span class="workflow-card-person"><strong>' +
            escapeHtml(workflow.employeeName) + "</strong><small>" + escapeHtml(workflow.position || "Position not set") +
            " · " + escapeHtml(workflow.department || "No department") + '</small></span><span class="workflow-card-badges"><span class="manager-status manager-status--' +
            statusSlug(workflow.status) + '">' + escapeHtml(workflow.status) + "</span>" + reviewBadge +
            '</span></div><div class="workflow-card-details"><p>Template <strong>' + escapeHtml(workflow.template || "Unassigned") +
            "</strong></p><p>Start Date <strong>" + escapeHtml(formatDate(workflow.startDate)) +
            '</strong></p></div><div class="workflow-progress-meta"><span>Onboarding progress</span><strong>' + progress +
            '%</strong></div><div class="workflow-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' +
            progress + '"><i style="width:' + progress + '%"></i></div><div class="workflow-task-counts"><span>Pending Tasks<strong>' +
            Number(workflow.pendingTasks || 0) + "</strong></span><span>Completed Tasks<strong>" + Number(workflow.completedTasks || 0) +
            '</strong></span></div><div class="workflow-card-actions"><a href="' + actionUrl(workflow, "manager-team.html") +
            '">View Details</a><a href="' + actionUrl(workflow, "manager-tasks.html") + '">Review Tasks</a></div></article>';
    }

    function renderCards(items) {
        byId("workflowCardGrid").innerHTML = items.length ? items.map(cardHtml).join("") :
            '<div class="manager-workflows-empty">No team workflows found.</div>';
    }

    function renderTable(items) {
        byId("workflowResults").textContent = "Showing " + items.length + " of " + workflows.length + " team workflows";
        if (!items.length) {
            byId("workflowTableBody").innerHTML = '<tr><td colspan="8" class="manager-workflows-empty-cell">No team workflows found.</td></tr>';
            return;
        }
        byId("workflowTableBody").innerHTML = items.map(function (workflow) {
            const progress = Math.max(0, Math.min(100, Number(workflow.progress) || 0));
            const review = workflow.needsReview ? ' <span class="workflow-review-badge">Needs Review</span>' : "";
            return '<tr><td><div class="workflow-table-person"><span class="manager-avatar">' + escapeHtml(initials(workflow.employeeName)) +
                "</span><span><strong>" + escapeHtml(workflow.employeeName) + "</strong><small>" + escapeHtml(workflow.position || "") +
                "</small></span></div></td><td>" + escapeHtml(workflow.template || "Unassigned") + "</td><td>" +
                escapeHtml(workflow.department || "Not set") + "</td><td>" + escapeHtml(formatDate(workflow.startDate)) +
                '</td><td><div class="workflow-table-progress"><div><i style="width:' + progress + '%"></i></div><strong>' +
                progress + "%</strong></div></td><td>" + Number(workflow.pendingTasks || 0) +
                '</td><td><span class="manager-status manager-status--' + statusSlug(workflow.status) + '">' +
                escapeHtml(workflow.status) + "</span>" + review +
                '</td><td><div class="workflow-table-actions"><a href="' + actionUrl(workflow, "manager-team.html") +
                '">View Details</a><a href="' + actionUrl(workflow, "manager-tasks.html") + '">Review Tasks</a></div></td></tr>';
        }).join("");
    }

    function renderWorkflows() {
        const items = filteredWorkflows();
        renderCards(items);
        renderTable(items);
    }

    async function loadWorkflows(showConfirmation) {
        const refresh = byId("refreshWorkflowsBtn");
        refresh.disabled = true;
        byId("workflowsError").hidden = true;
        try {
            const response = await fetch(API_URL, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("Manager workflows API returned status " + response.status);
            const data = await response.json();
            if (!data || !data.summary || !Array.isArray(data.workflows)) throw new Error("Unexpected manager workflows response.");
            workflows = data.workflows;
            renderKpis(data.summary);
            populateFilter("departmentFilter", workflows.map(function (item) { return item.department; }), "All departments");
            populateFilter("templateFilter", workflows.map(function (item) { return item.template; }), "All templates");
            renderWorkflows();
            if (showConfirmation) {
                byId("workflowsError").textContent = "Team workflows refreshed.";
                byId("workflowsError").className = "manager-workflows-error manager-workflows-success";
                byId("workflowsError").hidden = false;
            }
        } catch (error) {
            workflows = [];
            renderKpis({});
            renderCards([]);
            renderTable([]);
            byId("workflowsError").textContent = "Unable to load team workflows. Please make sure the backend server is running.";
            byId("workflowsError").className = "manager-workflows-error";
            byId("workflowsError").hidden = false;
            console.error("Manager workflows load error:", error);
        } finally {
            refresh.disabled = false;
        }
    }

    byId("workflowSearch").addEventListener("input", renderWorkflows);
    byId("statusFilter").addEventListener("change", renderWorkflows);
    byId("departmentFilter").addEventListener("change", renderWorkflows);
    byId("templateFilter").addEventListener("change", renderWorkflows);
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("workflowSearch").value = "";
        byId("statusFilter").value = "";
        byId("departmentFilter").value = "";
        byId("templateFilter").value = "";
        renderWorkflows();
    });
    byId("refreshWorkflowsBtn").addEventListener("click", function () { loadWorkflows(true); });

    setupIdentity();
    setupNavigation();
    loadWorkflows(false);
}());
