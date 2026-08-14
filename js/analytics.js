(function () {
    "use strict";

    const API_BASE = "http://localhost:5000/api";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const ROLE_LABELS = { Admin: "Admin Portal", HR: "HR Admin", Manager: "Manager Portal", Employee: "Employee Portal" };
    let dashboardData = null;
    let employees = [];
    let tasks = [];
    let selectedRange = 90;
    let customFrom = "";
    let customTo = "";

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
        return String(name || "U").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "U";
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

    function employeeField(employee, upper, lower) {
        return employee[upper] !== undefined ? employee[upper] : employee[lower];
    }

    function taskField(task, upper, lower) {
        return task[upper] !== undefined ? task[upper] : task[lower];
    }

    function statusOf(employee) {
        const value = String(employeeField(employee, "Status", "status") || "Not Started").trim().toLowerCase();
        if (value === "completed") return "Completed";
        if (value === "in progress" || value === "active") return "In Progress";
        return "Not Started";
    }

    function taskStatus(task) {
        const value = String(taskField(task, "Status", "status") || "Pending").trim().toLowerCase();
        if (value === "completed" || value === "done") return "Completed";
        if (value === "in progress" || value === "active") return "In Progress";
        return "Pending";
    }

    function progressFor(employee) {
        const status = statusOf(employee);
        return status === "Completed" ? 100 : status === "In Progress" ? 60 : 0;
    }

    function parseDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12) : null;
    }

    function formatDate(value) {
        const date = parseDate(value);
        return date ? new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date) : "Not set";
    }

    function dayDifference(start, end) {
        return Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
    }

    function employeeDuration(employee) {
        const start = parseDate(employeeField(employee, "StartDate", "startDate"));
        if (!start) return 0;
        return dayDifference(start, new Date());
    }

    function dateFilteredEmployees() {
        if (!employees.length) return [];
        if (selectedRange === "all") return employees.slice();
        let from;
        let to;
        if (selectedRange === "custom") {
            from = parseDate(customFrom);
            to = parseDate(customTo);
            if (!from || !to) return employees.slice();
            to.setHours(23, 59, 59, 999);
        } else {
            to = new Date();
            to.setHours(23, 59, 59, 999);
            from = new Date();
            from.setDate(from.getDate() - Number(selectedRange));
        }
        return employees.filter(function (employee) {
            const date = parseDate(employeeField(employee, "StartDate", "startDate"));
            return date && date >= from && date <= to;
        });
    }

    function renderKpis(records) {
        const completed = records.filter(function (employee) { return statusOf(employee) === "Completed"; });
        const active = employees.filter(function (employee) { return statusOf(employee) === "In Progress"; }).length;
        const durations = completed.map(employeeDuration);
        const average = durations.length ? Math.round(durations.reduce(function (sum, value) { return sum + value; }, 0) / durations.length) : 0;
        const completionRate = records.length ? Math.round((completed.length / records.length) * 100) : 0;
        const overdue = tasks.filter(function (task) {
            const due = parseDate(taskField(task, "DueDate", "dueDate"));
            return due && due < new Date() && taskStatus(task) !== "Completed";
        }).length;
        const overdueRate = tasks.length ? Math.round((overdue / tasks.length) * 100) : 0;

        byId("averageTime").textContent = average + (average === 1 ? " day" : " days");
        byId("averageTimeMeta").textContent = completed.length + " completed journeys";
        byId("completionRate").textContent = completionRate + "%";
        byId("completionMeta").textContent = completed.length + " of " + records.length + " completed";
        byId("overdueRate").textContent = overdueRate + "%";
        byId("overdueMeta").textContent = overdue + " overdue tasks";
        byId("activeOnboardings").textContent = active;
        byId("activeMeta").textContent = employees.length + " total employees";
    }

    function renderTaskDistribution() {
        const pending = tasks.filter(function (task) { return taskStatus(task) === "Pending"; }).length;
        const progress = tasks.filter(function (task) { return taskStatus(task) === "In Progress"; }).length;
        const completed = tasks.filter(function (task) { return taskStatus(task) === "Completed"; }).length;
        const total = tasks.length;
        const pendingEnd = total ? (pending / total) * 100 : 0;
        const progressEnd = total ? pendingEnd + (progress / total) * 100 : 0;
        byId("donutTotal").textContent = total;
        byId("legendPending").textContent = pending;
        byId("legendProgress").textContent = progress;
        byId("legendCompleted").textContent = completed;
        byId("taskDonut").style.background = total ?
            "conic-gradient(#f59e0b 0 " + pendingEnd + "%,#6d54d8 " + pendingEnd + "% " + progressEnd + "%,#16a36a " + progressEnd + "% 100%)" :
            "conic-gradient(#e8ebf0 0 100%)";
    }

    function renderCompletionChart(records) {
        const completed = records.filter(function (employee) { return statusOf(employee) === "Completed"; });
        byId("chartTotal").textContent = completed.length + " total";
        const groups = {};
        completed.forEach(function (employee) {
            const date = parseDate(employeeField(employee, "StartDate", "startDate"));
            const key = date ? new Intl.DateTimeFormat("en", { month: "short", year: "2-digit" }).format(date) : "No date";
            groups[key] = (groups[key] || 0) + 1;
        });
        const entries = Object.keys(groups).map(function (key) { return [key, groups[key]]; }).slice(-8);
        if (!entries.length) {
            byId("completionChart").innerHTML = '<div class="analytics-empty">No completed onboardings in this date range.</div>';
            return;
        }
        const max = Math.max.apply(null, entries.map(function (entry) { return entry[1]; }));
        byId("completionChart").innerHTML = entries.map(function (entry) {
            return '<div class="chart-bar"><div class="chart-bar__column" style="height:' + Math.max(5, (entry[1] / max) * 88) +
                '%"><strong>' + entry[1] + '</strong></div><label>' + escapeHtml(entry[0]) + "</label></div>";
        }).join("");
    }

    function renderDepartments(records) {
        const counts = {};
        records.forEach(function (employee) {
            const department = employeeField(employee, "Department", "department") || "Unassigned";
            counts[department] = (counts[department] || 0) + 1;
        });
        const entries = Object.keys(counts).map(function (name) { return [name, counts[name]]; }).sort(function (a, b) { return b[1] - a[1]; });
        byId("departmentTotal").textContent = records.length + " employees";
        if (!entries.length) {
            byId("departmentList").innerHTML = '<div class="analytics-empty">No department data available.</div>';
            return;
        }
        const colors = ["#2563eb", "#7658dd", "#16a36a", "#f59e0b", "#e05252", "#0ea5a4"];
        byId("departmentList").innerHTML = entries.map(function (entry, index) {
            const percent = records.length ? Math.round((entry[1] / records.length) * 100) : 0;
            return '<div class="department-row"><label>' + escapeHtml(entry[0]) + '</label><div class="department-track"><i style="width:' +
                percent + "%;--department-color:" + colors[index % colors.length] + '"></i></div><strong>' + entry[1] + " · " + percent + "%</strong></div>";
        }).join("");
    }

    function renderRecords(records) {
        byId("recordsSummary").textContent = "Showing " + records.length + " of " + employees.length + " employee records";
        if (!records.length) {
            byId("analyticsTableBody").innerHTML = '<tr><td colspan="6" class="analytics-empty-cell">No onboarding records in this date range.</td></tr>';
            return;
        }
        byId("analyticsTableBody").innerHTML = records.map(function (employee) {
            const name = employeeField(employee, "FullName", "fullName") || "Unnamed employee";
            const position = employeeField(employee, "Position", "position") || "Position not set";
            const status = statusOf(employee);
            const progress = progressFor(employee);
            const duration = employeeDuration(employee);
            return '<tr><td><div class="analytics-person"><span class="analytics-avatar">' + escapeHtml(initials(name)) +
                "</span><span><strong>" + escapeHtml(name) + "</strong><small>" + escapeHtml(position) + "</small></span></div></td><td>" +
                escapeHtml(employeeField(employee, "Department", "department") || "Unassigned") + "</td><td>" +
                escapeHtml(formatDate(employeeField(employee, "StartDate", "startDate"))) + '</td><td><div class="record-progress"><div><i style="width:' +
                progress + '%"></i></div><strong>' + progress + '%</strong></div></td><td><span class="analytics-status analytics-status--' +
                status.toLowerCase().replace(/\s+/g, "-") + '">' + escapeHtml(status) + "</span></td><td>" + duration +
                (duration === 1 ? " day" : " days") + "</td></tr>";
        }).join("");
    }

    function renderAll() {
        const records = dateFilteredEmployees();
        renderKpis(records);
        renderTaskDistribution();
        renderCompletionChart(records);
        renderDepartments(records);
        renderRecords(records);
    }

    async function fetchJson(path) {
        const response = await fetch(API_BASE + path, { headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error(path + " returned status " + response.status);
        return response.json();
    }

    async function loadAnalytics(showConfirmation) {
        const button = byId("refreshAnalytics");
        button.disabled = true;
        byId("analyticsMessage").hidden = true;
        try {
            const responses = await Promise.all([fetchJson("/dashboard"), fetchJson("/employees"), fetchJson("/tasks")]);
            if (!Array.isArray(responses[1]) || !Array.isArray(responses[2])) throw new Error("The API returned an unexpected response.");
            dashboardData = responses[0];
            employees = responses[1];
            tasks = responses[2];
            renderAll();
            if (showConfirmation) {
                byId("analyticsMessage").textContent = "Analytics data refreshed.";
                byId("analyticsMessage").className = "analytics-message analytics-message--success";
                byId("analyticsMessage").hidden = false;
            }
        } catch (error) {
            dashboardData = null;
            employees = [];
            tasks = [];
            renderAll();
            byId("analyticsMessage").textContent = "Unable to load analytics. Make sure the OnboardFlow backend is running on localhost:5000.";
            byId("analyticsMessage").className = "analytics-message";
            byId("analyticsMessage").hidden = false;
            console.error("Analytics load error:", error);
        } finally {
            button.disabled = false;
        }
    }

    function csvValue(value) {
        return '"' + String(value === undefined || value === null ? "" : value).replace(/"/g, '""') + '"';
    }

    function exportCsv() {
        const records = dateFilteredEmployees();
        if (!records.length) {
            byId("analyticsMessage").textContent = "There are no onboarding records to export for this date range.";
            byId("analyticsMessage").className = "analytics-message";
            byId("analyticsMessage").hidden = false;
            return;
        }
        const rows = [["Employee", "Department", "Start Date", "Progress", "Status", "Duration"]];
        records.forEach(function (employee) {
            rows.push([
                employeeField(employee, "FullName", "fullName"),
                employeeField(employee, "Department", "department"),
                employeeField(employee, "StartDate", "startDate"),
                progressFor(employee) + "%",
                statusOf(employee),
                employeeDuration(employee) + " days"
            ]);
        });
        const csv = "\uFEFF" + rows.map(function (row) { return row.map(csvValue).join(","); }).join("\r\n");
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
        link.download = "onboardflow-analytics.csv";
        document.body.appendChild(link);
        link.click();
        URL.revokeObjectURL(link.href);
        link.remove();
    }

    document.querySelectorAll("[data-range]").forEach(function (button) {
        button.addEventListener("click", function () {
            document.querySelectorAll("[data-range]").forEach(function (item) { item.classList.remove("active"); });
            button.classList.add("active");
            selectedRange = ["custom", "all"].includes(button.dataset.range) ? button.dataset.range : Number(button.dataset.range);
            byId("customRange").hidden = selectedRange !== "custom";
            if (selectedRange !== "custom") renderAll();
        });
    });
    byId("applyCustom").addEventListener("click", function () {
        customFrom = byId("dateFrom").value;
        customTo = byId("dateTo").value;
        if (!customFrom || !customTo || customFrom > customTo) {
            byId("analyticsMessage").textContent = "Choose a valid custom date range.";
            byId("analyticsMessage").className = "analytics-message";
            byId("analyticsMessage").hidden = false;
            return;
        }
        byId("analyticsMessage").hidden = true;
        renderAll();
    });
    byId("refreshAnalytics").addEventListener("click", function () { loadAnalytics(true); });
    byId("pdfButton").addEventListener("click", function () { window.print(); });
    byId("excelButton").addEventListener("click", exportCsv);

    setupIdentity();
    setupNavigation();
    loadAnalytics(false);
}());
