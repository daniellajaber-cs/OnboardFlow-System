(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/tasks";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const ROLE_LABELS = { Admin: "Admin Portal", HR: "HR Admin", Manager: "Manager Portal", Employee: "Employee Portal" };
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

    function initials(value) {
        return String(value || "U").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "U";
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

    function normalizedStatus(value) {
        const status = String(value || "").trim().toLowerCase();
        if (status === "completed" || status === "complete" || status === "done") return "Completed";
        if (status === "in progress" || status === "in-progress" || status === "active") return "In Progress";
        return "Pending";
    }

    function taskId(task) {
        return task.Id !== undefined ? task.Id : task.id;
    }

    function taskStatus(task) {
        return normalizedStatus(task.Status !== undefined ? task.Status : task.status);
    }

    function displayPriority(task) {
        return String(task.Priority || task.priority || "Medium");
    }

    function displayDueDate(task) {
        return task.DueDate || task.dueDate || "";
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not set";
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date);
    }

    function employeeLabel(task) {
        return task.EmployeeName || task.employeeName || "Employee #" + (task.EmployeeId || task.employeeId || "—");
    }

    function taskTitle(task) {
        return task.Title || task.title || task.TaskTitle || "Untitled task";
    }

    function department(task) {
        return task.Department || task.department || "Unassigned";
    }

    function prioritySlug(priority) {
        const value = String(priority).toLowerCase();
        return value === "high" ? "high" : value === "low" ? "low" : "medium";
    }

    function statusSlug(status) {
        return status.toLowerCase().replace(/\s+/g, "-");
    }

    function populateDepartments() {
        const select = byId("departmentFilter");
        const selected = select.value;
        const departments = Array.from(new Set(tasks.map(department).filter(function (value) { return value !== "Unassigned"; }))).sort();
        select.innerHTML = '<option value="">All departments</option>' + departments.map(function (value) {
            return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + "</option>";
        }).join("");
        if (departments.indexOf(selected) !== -1) select.value = selected;
    }

    function updateKpis() {
        byId("totalTasks").textContent = tasks.length;
        byId("pendingTasks").textContent = tasks.filter(function (task) { return taskStatus(task) === "Pending"; }).length;
        byId("progressTasks").textContent = tasks.filter(function (task) { return taskStatus(task) === "In Progress"; }).length;
        byId("completedTasks").textContent = tasks.filter(function (task) { return taskStatus(task) === "Completed"; }).length;
    }

    function filteredTasks() {
        const query = byId("topSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const selectedDepartment = byId("departmentFilter").value;
        const priority = byId("priorityFilter").value;
        return tasks.filter(function (task) {
            const currentStatus = taskStatus(task);
            const currentPriority = displayPriority(task);
            const haystack = [taskTitle(task), employeeLabel(task), department(task)].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) &&
                (!status || currentStatus === status) &&
                (!selectedDepartment || department(task) === selectedDepartment) &&
                (!priority || currentPriority === priority);
        });
    }

    function cardHtml(task) {
        const status = taskStatus(task);
        const priority = displayPriority(task);
        const employee = employeeLabel(task);
        return '<article class="task-card task-card--' + statusSlug(status) + '"><div class="task-card__top"><span class="priority-badge priority-' +
            prioritySlug(priority) + '">' + escapeHtml(priority) + '</span><span class="task-id">#' + escapeHtml(taskId(task) || "—") +
            "</span></div><h3>" + escapeHtml(taskTitle(task)) + '</h3><div class="task-card__footer"><span class="task-employee"><i class="task-avatar">' +
            escapeHtml(initials(employee.replace(/^Employee #/, "E"))) + "</i>" + escapeHtml(employee) + '</span><time class="task-due" datetime="' +
            escapeHtml(displayDueDate(task)) + '">◷ ' + escapeHtml(formatDate(displayDueDate(task))) + "</time></div></article>";
    }

    function renderColumn(status, elementId, countId, visible) {
        const columnTasks = visible.filter(function (task) { return taskStatus(task) === status; });
        byId(countId).textContent = columnTasks.length;
        byId(elementId).innerHTML = columnTasks.length ? columnTasks.map(cardHtml).join("") :
            '<div class="kanban-empty">No ' + status.toLowerCase() + " tasks match the filters.</div>";
    }

    function renderTable(visible) {
        const body = byId("tasksTableBody");
        byId("tasksResults").textContent = "Showing " + visible.length + " of " + tasks.length + " tasks";
        if (!visible.length) {
            body.innerHTML = '<tr><td colspan="7" class="tasks-empty-cell">No onboarding tasks match the current filters.</td></tr>';
            return;
        }
        body.innerHTML = visible.map(function (task) {
            const status = taskStatus(task);
            const priority = displayPriority(task);
            const employee = employeeLabel(task);
            const dueDate = displayDueDate(task);
            return "<tr><td>" + escapeHtml(taskTitle(task)) + '</td><td><span class="table-employee"><i class="task-avatar">' +
                escapeHtml(initials(employee.replace(/^Employee #/, "E"))) + "</i>" + escapeHtml(employee) + "</span></td><td>" +
                escapeHtml(department(task)) + '</td><td><span class="priority-badge priority-' + prioritySlug(priority) + '">' +
                escapeHtml(priority) + "</span></td><td>" + escapeHtml(formatDate(dueDate)) + '</td><td><span class="task-status task-status--' +
                statusSlug(status) + '">' + escapeHtml(status) + '</span></td><td><div class="task-row-actions"><button type="button" data-edit-task="' +
                escapeHtml(taskId(task)) + '">Edit</button><button class="task-delete" type="button" data-delete-task="' +
                escapeHtml(taskId(task)) + '">Delete</button></div></td></tr>';
        }).join("");
    }

    function render() {
        const visible = filteredTasks();
        renderColumn("Pending", "pendingColumn", "pendingColumnCount", visible);
        renderColumn("In Progress", "progressColumn", "progressColumnCount", visible);
        renderColumn("Completed", "completedColumn", "completedColumnCount", visible);
        renderTable(visible);
    }

    async function loadTasks(showConfirmation) {
        const refreshButton = byId("refreshBtn");
        refreshButton.disabled = true;
        byId("tasksMessage").hidden = true;
        try {
            const response = await fetch(API_URL, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error("Task API returned status " + response.status);
            const data = await response.json();
            if (!Array.isArray(data)) throw new Error("Task API returned an unexpected response.");
            tasks = data;
            updateKpis();
            populateDepartments();
            render();
            if (showConfirmation) {
                byId("tasksMessage").textContent = "Task data refreshed.";
                byId("tasksMessage").className = "tasks-message tasks-message--success";
                byId("tasksMessage").hidden = false;
            }
        } catch (error) {
            tasks = [];
            updateKpis();
            ["pendingColumn", "progressColumn", "completedColumn"].forEach(function (id) {
                byId(id).innerHTML = '<div class="kanban-empty">Task data is unavailable.</div>';
            });
            ["pendingColumnCount", "progressColumnCount", "completedColumnCount"].forEach(function (id) { byId(id).textContent = "0"; });
            byId("tasksTableBody").innerHTML = '<tr><td colspan="7" class="tasks-empty-cell">Unable to load tasks. Make sure the backend server is running.</td></tr>';
            byId("tasksResults").textContent = "Task records unavailable";
            byId("tasksMessage").textContent = "Could not connect to the task service on localhost:5000.";
            byId("tasksMessage").className = "tasks-message";
            byId("tasksMessage").hidden = false;
            console.error("Task load error:", error);
        } finally {
            refreshButton.disabled = false;
        }
    }

    async function readResponse(response) {
        let data;
        try { data = await response.json(); }
        catch (error) { data = null; }
        if (!response.ok) throw new Error((data && data.error) || "The server returned status " + response.status + ".");
        return data;
    }

    const taskFormFields = {
        title: byId("taskTitle"),
        employeeId: byId("taskEmployeeId"),
        employeeName: byId("taskEmployeeName"),
        department: byId("taskDepartment"),
        priority: byId("taskPriority"),
        dueDate: byId("taskDueDate"),
        status: byId("taskStatus")
    };

    function clearFormErrors() {
        ["title", "employeeId", "department", "priority", "dueDate", "status"].forEach(function (name) {
            byId("task" + name.charAt(0).toUpperCase() + name.slice(1) + "Error").textContent = "";
            taskFormFields[name].classList.remove("task-field-error");
        });
    }

    function resetTaskForm() {
        byId("taskForm").reset();
        byId("taskId").value = "";
        byId("taskFormTitle").textContent = "Add Task";
        byId("saveTaskBtn").textContent = "Create Task";
        clearFormErrors();
    }

    function openTaskModal(task) {
        resetTaskForm();
        if (task) {
            byId("taskId").value = taskId(task);
            taskFormFields.title.value = taskTitle(task);
            taskFormFields.employeeId.value = task.EmployeeId || task.employeeId || "";
            taskFormFields.employeeName.value = task.EmployeeName || task.employeeName || "";
            taskFormFields.department.value = department(task);
            taskFormFields.priority.value = displayPriority(task);
            taskFormFields.dueDate.value = displayDueDate(task).slice(0, 10);
            taskFormFields.status.value = taskStatus(task);
            byId("taskFormTitle").textContent = "Edit Task";
            byId("saveTaskBtn").textContent = "Update Task";
        }
        byId("taskModal").hidden = false;
        document.body.classList.add("task-modal-open");
        window.setTimeout(function () { taskFormFields.title.focus(); }, 0);
    }

    function closeTaskModal() {
        byId("taskModal").hidden = true;
        document.body.classList.remove("task-modal-open");
    }

    function validateTaskForm() {
        clearFormErrors();
        let valid = true;
        ["title", "employeeId", "department", "priority", "dueDate", "status"].forEach(function (name) {
            if (!String(taskFormFields[name].value).trim()) {
                byId("task" + name.charAt(0).toUpperCase() + name.slice(1) + "Error").textContent = "This field is required.";
                taskFormFields[name].classList.add("task-field-error");
                valid = false;
            }
        });
        return valid;
    }

    function taskPayload() {
        return {
            employeeId: Number(taskFormFields.employeeId.value),
            title: taskFormFields.title.value.trim(),
            employeeName: taskFormFields.employeeName.value.trim(),
            department: taskFormFields.department.value.trim(),
            priority: taskFormFields.priority.value,
            dueDate: taskFormFields.dueDate.value,
            status: taskFormFields.status.value
        };
    }

    byId("taskForm").addEventListener("submit", async function (event) {
        event.preventDefault();
        if (!validateTaskForm()) return;
        const id = byId("taskId").value;
        const saveButton = byId("saveTaskBtn");
        saveButton.disabled = true;
        try {
            await readResponse(await fetch(id ? API_URL + "/" + id : API_URL, {
                method: id ? "PUT" : "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(taskPayload())
            }));
            closeTaskModal();
            await loadTasks(false);
            byId("tasksMessage").textContent = id ? "Task updated successfully." : "Task created successfully.";
            byId("tasksMessage").className = "tasks-message tasks-message--success";
            byId("tasksMessage").hidden = false;
        } catch (error) {
            byId("tasksMessage").textContent = "The task could not be saved. " + error.message;
            byId("tasksMessage").className = "tasks-message";
            byId("tasksMessage").hidden = false;
            console.error("Save task error:", error);
        } finally {
            saveButton.disabled = false;
        }
    });

    async function deleteTask(id) {
        const task = tasks.find(function (item) { return String(taskId(item)) === String(id); });
        if (!window.confirm('Delete "' + (task ? taskTitle(task) : "this task") + '"?')) return;
        try {
            await readResponse(await fetch(API_URL + "/" + id, { method: "DELETE", headers: { Accept: "application/json" } }));
            await loadTasks(false);
            byId("tasksMessage").textContent = "Task deleted successfully.";
            byId("tasksMessage").className = "tasks-message tasks-message--success";
            byId("tasksMessage").hidden = false;
        } catch (error) {
            byId("tasksMessage").textContent = "The task could not be deleted. " + error.message;
            byId("tasksMessage").className = "tasks-message";
            byId("tasksMessage").hidden = false;
            console.error("Delete task error:", error);
        }
    }

    byId("topSearch").addEventListener("input", render);
    ["statusFilter", "departmentFilter", "priorityFilter"].forEach(function (id) { byId(id).addEventListener("change", render); });
    byId("clearFiltersBtn").addEventListener("click", function () {
        byId("topSearch").value = "";
        byId("statusFilter").value = "";
        byId("departmentFilter").value = "";
        byId("priorityFilter").value = "";
        render();
    });
    byId("refreshBtn").addEventListener("click", function () { loadTasks(true); });
    byId("tableRefreshBtn").addEventListener("click", function () { loadTasks(true); });
    byId("addTaskBtn").addEventListener("click", function () { openTaskModal(null); });
    document.querySelectorAll("[data-close-modal]").forEach(function (button) { button.addEventListener("click", closeTaskModal); });
    byId("tasksTableBody").addEventListener("click", function (event) {
        const editButton = event.target.closest("[data-edit-task]");
        const deleteButton = event.target.closest("[data-delete-task]");
        if (editButton) {
            const task = tasks.find(function (item) { return String(taskId(item)) === editButton.dataset.editTask; });
            if (task) openTaskModal(task);
        }
        if (deleteButton) deleteTask(deleteButton.dataset.deleteTask);
    });
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !byId("taskModal").hidden) closeTaskModal();
    });

    setupIdentity();
    setupNavigation();
    loadTasks(false);
}());
