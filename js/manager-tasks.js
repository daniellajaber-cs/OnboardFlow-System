(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/tasks";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const REVIEW_KEYWORDS = ["manager", "review", "approve", "mentor", "meeting", "access"];
    const byId = function (id) { return document.getElementById(id); };
    let tasks = [];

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
        return String(value || "").trim().toLowerCase().replace(/\s+/g, "-");
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" })
            .format(new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    }

    function needsReview(task) {
        const title = String(task.title || "").toLowerCase();
        return task.status !== "Completed" && REVIEW_KEYWORDS.some(function (keyword) { return title.includes(keyword); });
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
        const element = byId("tasksMessage");
        element.textContent = message;
        element.className = "manager-tasks-message" + (success ? " manager-tasks-message--success" : "");
        element.hidden = false;
    }

    function renderKpis(summary) {
        byId("teamTasksCount").textContent = Number(summary.teamTasks) || 0;
        byId("pendingCount").textContent = Number(summary.pending) || 0;
        byId("inProgressCount").textContent = Number(summary.inProgress) || 0;
        byId("completedCount").textContent = Number(summary.completed) || 0;
        byId("needsReviewCount").textContent = Number(summary.needsReview) || 0;
    }

    function populateDepartments() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(tasks.map(function (task) { return task.department; }).filter(Boolean))).sort();
        select.innerHTML = '<option value="">All departments</option>' + departments.map(function (department) {
            return '<option value="' + escapeHtml(department) + '">' + escapeHtml(department) + "</option>";
        }).join("");
        if (departments.includes(selected)) select.value = selected;
    }

    function filteredTasks() {
        const query = byId("taskSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const priority = byId("priorityFilter").value;
        const department = byId("departmentFilter").value;
        return tasks.filter(function (task) {
            const haystack = [task.title, task.employeeName, task.department].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) && (!status || task.status === status) &&
                (!priority || task.priority === priority) && (!department || task.department === department);
        });
    }

    function actionButtons(task, compact) {
        const review = '<button type="button" data-review-task="' + escapeHtml(task.id) + '">Review</button>';
        const inProgress = task.status !== "In Progress" && task.status !== "Completed" ?
            '<button type="button" data-task-id="' + escapeHtml(task.id) + '" data-status="In Progress">Mark In Progress</button>' : "";
        const completed = task.status !== "Completed" ?
            '<button class="' + (compact ? "" : "primary-action") + '" type="button" data-task-id="' + escapeHtml(task.id) + '" data-status="Completed">Mark Completed</button>' : "";
        return review + inProgress + completed;
    }

    function cardHtml(task) {
        const reviewBadge = needsReview(task) ? '<span class="manager-review-badge">Needs Review</span>' : "";
        return '<article class="manager-task-card manager-task-card--' + slug(task.status) + '"><div class="manager-task-card__top"><span class="priority-badge priority-' +
            slug(task.priority) + '">' + escapeHtml(task.priority) + '</span><span class="manager-task-status manager-task-status--' +
            slug(task.status) + '">' + escapeHtml(task.status) + "</span></div><h3>" + escapeHtml(task.title) +
            '</h3><p class="manager-task-card__employee">' + escapeHtml(task.employeeName) + " · " + escapeHtml(task.department) +
            '</p><div class="manager-task-card__meta"><time datetime="' + escapeHtml(task.dueDate) + '">Due ' +
            escapeHtml(formatDate(task.dueDate)) + "</time>" + reviewBadge + '</div><div class="manager-task-card__actions">' +
            actionButtons(task, true) + "</div></article>";
    }

    function renderColumn(status, elementId, countId, visible) {
        const columnTasks = visible.filter(function (task) { return task.status === status; });
        byId(countId).textContent = columnTasks.length;
        byId(elementId).innerHTML = columnTasks.length ? columnTasks.map(cardHtml).join("") :
            '<div class="manager-task-empty">No team tasks found.</div>';
    }

    function renderTable(visible) {
        byId("taskResults").textContent = "Showing " + visible.length + " of " + tasks.length + " team tasks";
        if (!visible.length) {
            byId("taskTableBody").innerHTML = '<tr><td colspan="7" class="manager-tasks-empty-cell">No team tasks found.</td></tr>';
            return;
        }
        byId("taskTableBody").innerHTML = visible.map(function (task) {
            return '<tr id="task-row-' + escapeHtml(task.id) + '"><td>' + escapeHtml(task.title) +
                '</td><td><span class="manager-task-employee"><strong>' + escapeHtml(task.employeeName) + "</strong><small>" +
                escapeHtml(task.position || "") + "</small></span></td><td>" + escapeHtml(task.department) +
                '</td><td><span class="priority-badge priority-' + slug(task.priority) + '">' + escapeHtml(task.priority) +
                '</span></td><td>' + escapeHtml(formatDate(task.dueDate)) + '</td><td><span class="manager-task-status manager-task-status--' +
                slug(task.status) + '">' + escapeHtml(task.status) + '</span></td><td><div class="manager-task-table-actions">' +
                actionButtons(task, false) + "</div></td></tr>";
        }).join("");
    }

    function renderTasks() {
        const visible = filteredTasks();
        renderColumn("Pending", "pendingColumn", "pendingColumnCount", visible);
        renderColumn("In Progress", "progressColumn", "progressColumnCount", visible);
        renderColumn("Completed", "completedColumn", "completedColumnCount", visible);
        renderTable(visible);
    }

    async function readResponse(response) {
        let data = {};
        try { data = await response.json(); } catch (error) { data = {}; }
        if (!response.ok) throw new Error(data.error || "Request failed with status " + response.status);
        return data;
    }

    async function loadTasks(showConfirmation) {
        const refresh = byId("refreshTasksBtn");
        refresh.disabled = true;
        byId("tasksMessage").hidden = true;
        try {
            const data = await readResponse(await fetch(API_URL, { headers: { Accept: "application/json" } }));
            if (!data.summary || !Array.isArray(data.tasks)) throw new Error("Unexpected manager tasks response.");
            tasks = data.tasks;
            renderKpis(data.summary);
            populateDepartments();
            renderTasks();
            if (showConfirmation) showMessage("Team tasks refreshed.", true);
        } catch (error) {
            tasks = [];
            renderKpis({});
            renderTasks();
            showMessage("Unable to load team tasks. Please make sure the backend server is running.", false);
            console.error("Manager tasks load error:", error);
        } finally {
            refresh.disabled = false;
        }
    }

    async function updateStatus(id, status, button) {
        button.disabled = true;
        try {
            await readResponse(await fetch(API_URL + "/" + encodeURIComponent(id) + "/status", {
                method: "PUT",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({ status: status })
            }));
            await loadTasks(false);
            showMessage("Task status updated to " + status + ".", true);
        } catch (error) {
            button.disabled = false;
            showMessage("Unable to update task status. " + error.message, false);
            console.error("Manager task status error:", error);
        }
    }

    function reviewTask(id) {
        const row = byId("task-row-" + id);
        if (!row) return;
        row.scrollIntoView({ behavior: "smooth", block: "center" });
        row.classList.remove("manager-task-row-focus");
        window.requestAnimationFrame(function () { row.classList.add("manager-task-row-focus"); });
    }

    byId("taskSearch").addEventListener("input", renderTasks);
    ["statusFilter", "priorityFilter", "departmentFilter"].forEach(function (id) {
        byId(id).addEventListener("change", renderTasks);
    });
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("taskSearch").value = "";
        byId("statusFilter").value = "";
        byId("priorityFilter").value = "";
        byId("departmentFilter").value = "";
        renderTasks();
    });
    byId("refreshTasksBtn").addEventListener("click", function () { loadTasks(true); });
    document.addEventListener("click", function (event) {
        const statusButton = event.target.closest("[data-task-id][data-status]");
        const reviewButton = event.target.closest("[data-review-task]");
        if (statusButton) updateStatus(statusButton.dataset.taskId, statusButton.dataset.status, statusButton);
        if (reviewButton) reviewTask(reviewButton.dataset.reviewTask);
    });

    setupIdentity();
    setupNavigation();
    loadTasks(false);
}());
