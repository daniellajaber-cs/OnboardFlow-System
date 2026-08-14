(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employee/tasks";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", Manager: "manager-dashboard.html", HR: "hr-dashboard.html" };
    const KPI_CARDS = [
        ["totalTasks", "Total Tasks", "All assigned onboarding tasks", "☷", ""],
        ["pending", "Pending", "Waiting to be started", "!", "pending"],
        ["inProgress", "In Progress", "Tasks currently being completed", "▶", "in-progress"],
        ["completed", "Completed", "Finished onboarding tasks", "✓", "completed"],
        ["overdue", "Overdue", "Tasks past their due date", "⏱", "overdue"]
    ];
    const STATUS_ORDER = { Pending: 0, "In Progress": 1, Completed: 2 };
    const PRIORITY_ORDER = { Urgent: 4, High: 3, Medium: 2, Low: 1 };
    let allTasks = [];
    let visibleTasks = [];
    let employee = null;
    let activeTask = null;
    let messageTimer = null;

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
    function readStoredUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
        catch (error) { localStorage.removeItem(STORAGE_KEY); return null; }
    }
    function identityHeaders(json) {
        const user = readStoredUser() || {};
        const headers = { Accept: "application/json", "X-OnboardFlow-User-Email": user.email || "", "X-OnboardFlow-User-Role": user.role || "" };
        if (json) headers["Content-Type"] = "application/json";
        return headers;
    }
    function loadErrorMessage(error) {
        if (error.status === 401 || error.status === 403) return "Your Employee session could not be verified.";
        if (error.status === 404) return "Your employee onboarding profile has not been created yet.";
        if (error.status >= 500) return "Unable to load your onboarding information.";
        return "Unable to connect to the OnboardFlow backend.";
    }
    function protectEmployeePage() {
        const user = readStoredUser();
        if (!user) { window.location.replace("login.html"); return null; }
        const role = normalizeRole(user.role);
        if (role !== "Employee") { window.location.replace(ROLE_PAGES[role] || "login.html"); return null; }
        return user;
    }
    function initials(name) {
        return String(name || "Maya Hassan").trim().split(/\s+/).slice(0, 2)
            .map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "MH";
    }
    function setIdentity(profile, user) {
        const name = String((profile && profile.fullName) || user.fullName || "Maya Hassan").trim();
        byId("profileName").textContent = name;
        byId("profileRole").textContent = "Employee";
        byId("profileAvatar").textContent = initials(name);
    }
    function normalizeTask(task) {
        const normalized = {
            id: task.id ?? task.Id,
            employeeId: task.employeeId ?? task.EmployeeId,
            employeeName: task.employeeName ?? task.EmployeeName,
            title: String(task.title ?? task.Title ?? "").trim() || "Task title unavailable",
            department: task.department ?? task.Department ?? "Not assigned",
            priority: task.priority ?? task.Priority ?? "Low",
            dueDate: task.dueDate ?? task.DueDate ?? "",
            status: task.status ?? task.Status ?? "Pending",
            createdAt: task.createdAt ?? task.CreatedAt ?? ""
        };
        normalized.isOverdue = typeof task.isOverdue === "boolean" ? task.isOverdue : calculateOverdue(normalized);
        return normalized;
    }
    function parseLocalDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
    }
    function todayLocal() { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), now.getDate()); }
    function calculateOverdue(task) {
        const due = parseLocalDate(task.dueDate);
        return Boolean(due && due < todayLocal() && task.status !== "Completed");
    }
    function formatDate(value) {
        const date = parseLocalDate(value);
        return date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date) : "Not set";
    }
    function formatCreatedDate(value) {
        const date = new Date(value);
        return value && !Number.isNaN(date.getTime())
            ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date)
            : "Not available";
    }
    function dueLabel(task) {
        const due = parseLocalDate(task.dueDate);
        if (!due) return "Due date not set";
        const days = Math.round((due - todayLocal()) / 86400000);
        if (task.status !== "Completed" && days < 0) return "Overdue by " + Math.abs(days) + " day" + (days === -1 ? "" : "s");
        if (days === 0) return "Due today";
        if (days === 1) return "Due tomorrow";
        return "Due " + formatDate(task.dueDate);
    }
    function slug(value) { return String(value || "").toLowerCase().replace(/\s+/g, "-"); }
    function badge(value, kind) { return '<span class="badge badge--' + slug(kind || value) + '">' + escapeHtml(value) + "</span>"; }
    function showMessage(message, isError) {
        clearTimeout(messageTimer);
        const element = byId("pageMessage");
        element.textContent = message;
        element.className = "page-message" + (isError ? " page-message--error" : "");
        element.hidden = false;
        messageTimer = setTimeout(function () { element.hidden = true; }, 4200);
    }
    function renderSummary(summary) {
        byId("kpiGrid").innerHTML = KPI_CARDS.map(function (card) {
            return '<article class="kpi-card kpi-card--' + card[4] + '"><div class="kpi-card__top"><span class="kpi-card__icon">' +
                card[3] + '</span></div><p class="kpi-card__value">' + Number(summary[card[0]] || 0) +
                '</p><p class="kpi-card__label">' + card[1] + '</p><p class="kpi-card__meta">' + card[2] + "</p></article>";
        }).join("");
    }
    function selectPriorityTask() {
        const incomplete = allTasks.filter(function (task) { return task.status !== "Completed"; });
        return incomplete.sort(function (left, right) {
            function rank(task) {
                if (task.isOverdue && task.priority === "High") return 0;
                if (task.isOverdue && task.priority === "Medium") return 1;
                if (task.status === "Pending" && task.priority === "High") return 2;
                if (task.status === "In Progress" && task.priority === "High") return 3;
                return 4;
            }
            return rank(left) - rank(right) ||
                String(left.dueDate).localeCompare(String(right.dueDate)) ||
                (PRIORITY_ORDER[right.priority] || 0) - (PRIORITY_ORDER[left.priority] || 0);
        })[0];
    }
    function actionButtons(task, compact) {
        const sizeClass = compact ? " task-action" : " button";
        let html = "";
        if (task.status === "Pending") html += '<button class="' + sizeClass + ' task-action--start" data-status-id="' + task.id + '" data-status="In Progress" type="button">Start' + (compact ? "" : " Task") + "</button>";
        if (task.status !== "Completed") html += '<button class="' + sizeClass + ' task-action--complete" data-status-id="' + task.id + '" data-status="Completed" type="button">Mark Complete</button>';
        html += '<button class="' + sizeClass + ' task-action--view" data-view-id="' + task.id + '" type="button">' + (compact ? "View" : "View Details") + "</button>";
        return html;
    }
    function renderPriorityTask() {
        const task = selectPriorityTask();
        if (!task) { byId("priorityTask").innerHTML = '<p class="empty-state">All your onboarding tasks are complete.</p>'; return; }
        byId("priorityTask").innerHTML = '<div class="priority-task"><div><h3>' + escapeHtml(task.title) +
            '</h3><p>' + escapeHtml(task.department) + '</p><div class="priority-meta">' + badge(task.priority) +
            badge(task.status) + (task.isOverdue ? '<span class="overdue-label">' + escapeHtml(dueLabel(task)) + "</span>" : '<span>' + escapeHtml(dueLabel(task)) + "</span>") +
            '</div></div><div class="task-actions">' + actionButtons(task, false).replace(/<button class=" button/g, '<button class="button') + "</div></div>";
    }
    function taskCard(task) {
        return '<article class="task-card' + (task.isOverdue ? " task-card--overdue" : "") + '"><span class="task-id">#' +
            escapeHtml(task.id) + '</span><h4>' + escapeHtml(task.title) + '</h4><div class="task-badges"><span class="badge badge--gray">' +
            escapeHtml(task.department) + "</span>" + badge(task.priority) + badge(task.status) +
            (task.isOverdue ? '<span class="overdue-label">Overdue</span>' : "") + '</div><p class="task-card__due">' +
            escapeHtml(dueLabel(task)) + '</p><div class="task-actions">' + actionButtons(task, true) + "</div></article>";
    }
    function renderTaskBoard() {
        const columns = [
            ["Pending", "No pending tasks."],
            ["In Progress", "No tasks are currently in progress."],
            ["Completed", "No completed tasks yet."]
        ];
        byId("taskBoard").innerHTML = columns.map(function (column) {
            const tasks = visibleTasks.filter(function (task) { return task.status === column[0]; });
            return '<section class="board-column"><header class="board-column__header"><h3>' + column[0] +
                '</h3><span class="board-count">' + tasks.length + '</span></header><div class="board-list">' +
                (tasks.length ? tasks.map(taskCard).join("") : '<p class="empty-state--column">' + column[1] + "</p>") + "</div></section>";
        }).join("");
    }
    function renderTaskTable() {
        byId("tableCaption").textContent = visibleTasks.length + " of " + allTasks.length + " assigned tasks shown.";
        if (!visibleTasks.length) {
            const filtered = allTasks.length > 0;
            byId("tasksBody").innerHTML = '<tr><td colspan="6" class="empty-state">' +
                (filtered ? "No tasks match the selected filters." : "You do not have any onboarding tasks assigned yet.") + "</td></tr>";
            return;
        }
        byId("tasksBody").innerHTML = visibleTasks.map(function (task) {
            return '<tr><td class="task-name"><strong>' + escapeHtml(task.title) + '</strong><small>#' + escapeHtml(task.id) +
                '</small></td><td>' + escapeHtml(task.department) + '</td><td>' + badge(task.priority) + '</td><td>' +
                escapeHtml(formatDate(task.dueDate)) + (task.isOverdue ? '<br><span class="overdue-label">' + escapeHtml(dueLabel(task)) + "</span>" : "") +
                '</td><td>' + badge(task.status) + '</td><td><div class="task-actions">' + actionButtons(task, true) + "</div></td></tr>";
        }).join("");
    }
    function populateDepartments() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(allTasks.map(function (task) { return task.department; }).filter(Boolean))).sort();
        select.innerHTML = '<option value="">All Departments</option>' + departments.map(function (value) {
            return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + "</option>";
        }).join("");
        select.value = departments.includes(selected) ? selected : "";
    }
    function applyFilters() {
        const query = byId("taskSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const priority = byId("priorityFilter").value;
        const department = byId("departmentFilter").value;
        const sort = byId("sortFilter").value;
        visibleTasks = allTasks.filter(function (task) {
            const matchesQuery = !query || [task.title, task.department].join(" ").toLowerCase().includes(query);
            const matchesStatus = !status || (status === "Overdue" ? task.isOverdue : task.status === status);
            return matchesQuery && matchesStatus && (!priority || task.priority === priority) && (!department || task.department === department);
        }).sort(function (left, right) {
            if (sort === "due-desc") return String(right.dueDate).localeCompare(String(left.dueDate));
            if (sort === "priority") return (PRIORITY_ORDER[right.priority] || 0) - (PRIORITY_ORDER[left.priority] || 0);
            if (sort === "status") return (STATUS_ORDER[left.status] ?? 3) - (STATUS_ORDER[right.status] ?? 3);
            if (sort === "recent") return String(right.createdAt).localeCompare(String(left.createdAt)) || right.id - left.id;
            return String(left.dueDate).localeCompare(String(right.dueDate));
        });
        renderTaskBoard();
        renderTaskTable();
    }
    function clearFilters() {
        ["topSearch", "taskSearch", "statusFilter", "priorityFilter", "departmentFilter"].forEach(function (id) { byId(id).value = ""; });
        byId("sortFilter").value = "due-asc";
        applyFilters();
    }
    function showLoadingState() {
        renderSummary({});
        byId("priorityTask").innerHTML = '<p class="empty-state">Loading your tasks...</p>';
        byId("taskBoard").innerHTML = '<p class="empty-state">Loading your tasks...</p>';
        byId("tasksBody").innerHTML = '<tr><td colspan="6" class="empty-state">Loading your tasks...</td></tr>';
    }
    function showErrorState(error) {
        allTasks = []; visibleTasks = [];
        renderSummary({});
        document.querySelectorAll(".kpi-card__value").forEach(function (value) { value.textContent = "—"; });
        byId("priorityTask").innerHTML = '<p class="empty-state">Your next task is unavailable.</p>';
        byId("taskBoard").innerHTML = '<p class="empty-state">Unable to load your tasks.</p>';
        byId("tasksBody").innerHTML = '<tr><td colspan="6" class="empty-state">Your tasks are currently unavailable.</td></tr>';
        showMessage(loadErrorMessage(error), true);
    }
    async function readJson(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) { const error = new Error((data && (data.message || data.error)) || "Request failed."); error.status = response.status; throw error; }
        return data;
    }
    async function loadEmployeeTasks(silent) {
        if (!silent) showLoadingState();
        try {
            const data = await readJson(await fetch(API_URL, { headers: identityHeaders(false) }));
            if (!data.employee || !data.summary || !Array.isArray(data.tasks)) throw new Error("Unexpected task response.");
            employee = data.employee;
            allTasks = data.tasks.map(normalizeTask);
            setIdentity(employee, readStoredUser() || {});
            renderSummary(data.summary);
            populateDepartments();
            renderPriorityTask();
            applyFilters();
        } catch (error) {
            console.error("Employee tasks load error:", error);
            showErrorState(error);
        }
    }
    async function updateTaskStatus(taskId, status, button) {
        if (button) { button.disabled = true; button.textContent = "Updating..."; }
        try {
            await readJson(await fetch(API_URL + "/" + encodeURIComponent(taskId) + "/status", {
                method: "PUT",
                headers: identityHeaders(true),
                body: JSON.stringify({ status: status })
            }));
            closeTaskModal();
            await loadEmployeeTasks(true);
            showMessage(status === "In Progress" ? "Task started successfully." : "Task completed successfully.", false);
        } catch (error) {
            console.error("Task status update error:", error);
            if (button) { button.disabled = false; button.textContent = status === "In Progress" ? "Start Task" : "Mark Complete"; }
            showMessage("Unable to update task status. Please try again.", true);
        }
    }
    function openTaskModal(taskId) {
        activeTask = allTasks.find(function (task) { return String(task.id) === String(taskId); });
        if (!activeTask) return;
        byId("modalTitle").textContent = activeTask.title;
        const details = [
            ["Task ID", "#" + activeTask.id], ["Employee", activeTask.employeeName || employee.fullName],
            ["Department", activeTask.department], ["Priority", activeTask.priority],
            ["Due date", formatDate(activeTask.dueDate)], ["Current status", activeTask.status],
            ["Overdue", activeTask.isOverdue ? "Yes — " + dueLabel(activeTask) : "No"], ["Created", formatCreatedDate(activeTask.createdAt)]
        ];
        byId("modalDetails").innerHTML = details.map(function (detail) {
            return '<div class="modal-detail"><small>' + escapeHtml(detail[0]) + '</small><strong>' + escapeHtml(detail[1]) + "</strong></div>";
        }).join("");
        let actions = '<button class="button button--secondary" type="button" data-close-modal>Close</button>';
        if (activeTask.status === "Pending") actions += '<button class="button task-action--start" data-status-id="' + activeTask.id + '" data-status="In Progress" type="button">Start Task</button>';
        if (activeTask.status !== "Completed") actions += '<button class="button task-action--complete" data-status-id="' + activeTask.id + '" data-status="Completed" type="button">Mark Complete</button>';
        byId("modalActions").innerHTML = actions;
        byId("taskModal").hidden = false;
        document.body.classList.add("modal-open");
    }
    function closeTaskModal() {
        byId("taskModal").hidden = true;
        document.body.classList.remove("modal-open");
        activeTask = null;
    }
    function logout() { localStorage.removeItem(STORAGE_KEY); window.location.href = "login.html"; }
    function setupNavigation() {
        function setOpen(open) { document.body.classList.toggle("sidebar-open", open); byId("menuButton").setAttribute("aria-expanded", String(open)); }
        byId("menuButton").addEventListener("click", function () { setOpen(!document.body.classList.contains("sidebar-open")); });
        byId("sidebarBackdrop").addEventListener("click", function () { setOpen(false); });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setOpen(false); });
    }
    function initializeEmployeeTasksPage() {
        const user = protectEmployeePage();
        if (!user) return;
        setIdentity(null, user);
        setupNavigation();
        byId("logoutButton").addEventListener("click", logout);
        ["taskSearch", "statusFilter", "priorityFilter", "departmentFilter", "sortFilter"].forEach(function (id) { byId(id).addEventListener(id === "taskSearch" ? "input" : "change", applyFilters); });
        byId("topSearch").addEventListener("input", function () { byId("taskSearch").value = this.value; applyFilters(); });
        byId("clearFilters").addEventListener("click", clearFilters);
        document.addEventListener("click", function (event) {
            const statusButton = event.target.closest("[data-status-id]");
            const viewButton = event.target.closest("[data-view-id]");
            if (statusButton) updateTaskStatus(statusButton.dataset.statusId, statusButton.dataset.status, statusButton);
            else if (viewButton) openTaskModal(viewButton.dataset.viewId);
            else if (event.target.closest("[data-close-modal]")) closeTaskModal();
        });
        document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !byId("taskModal").hidden) closeTaskModal(); });
        loadEmployeeTasks(false);
    }

    document.addEventListener("DOMContentLoaded", initializeEmployeeTasksPage);
}());
