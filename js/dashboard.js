(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/dashboard";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = {
        Admin: "admin-dashboard.html",
        HR: "hr-dashboard.html",
        Manager: "manager-dashboard.html",
        Employee: "employee-dashboard.html"
    };
    const ROLE_SUBTITLES = {
        Admin: "Here is the full system overview for OnboardFlow.",
        HR: "Here is what is happening with your onboarding team today.",
        Manager: "Here is your team onboarding overview.",
        Employee: "Here is your personal onboarding progress."
    };
    const SUMMARY_CARDS = [
        ["Total Employees", "totalEmployees", "TE", "#2563eb", "All employee records"],
        ["Active Onboarding", "activeOnboardings", "AO", "#8b5cf6", "Currently in progress"],
        ["Completed Onboarding", "completedOnboardings", "CO", "#16a36a", "Successfully completed"],
        ["Not Started", "notStartedOnboardings", "NS", "#f59e0b", "Waiting to begin"]
    ];

    function readStoredUser() {
        try {
            return JSON.parse(localStorage.getItem(STORAGE_KEY));
        } catch (error) {
            localStorage.removeItem(STORAGE_KEY);
            return null;
        }
    }

    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();
        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";
        return "";
    }

    function logout() {
        localStorage.removeItem(STORAGE_KEY);
        window.location.href = "login.html";
    }

    window.logout = logout;

    const user = readStoredUser();
    if (!user) {
        window.location.replace("login.html");
        return;
    }

    const pageRole = normalizeRole(document.body.dataset.pageRole);
    const userRole = normalizeRole(user.role);

    if (!userRole) {
        logout();
        return;
    }

    if (pageRole !== userRole) {
        window.location.replace(ROLE_PAGES[userRole]);
        return;
    }

    const nativeFetch = window.fetch.bind(window);
    function authFetch(url, options) {
        options = options || {};
        options.headers = Object.assign({}, options.headers || {}, {
            "X-OnboardFlow-User-Email": user.email,
            "X-OnboardFlow-User-Role": user.role
        });
        return nativeFetch(url, options);
    }
    const fetch = authFetch;

    function escapeHtml(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function initials(name) {
        return String(name || "User")
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map(function (part) { return part.charAt(0); })
            .join("")
            .toUpperCase() || "U";
    }

    function setIdentity() {
        const fullName = String(user.fullName || "User").trim();
        const firstName = fullName.split(/\s+/)[0] || "there";

        document.getElementById("welcomeTitle").textContent = "Welcome back, " + firstName;
        document.getElementById("welcomeSubtitle").textContent = ROLE_SUBTITLES[userRole];
        document.getElementById("profileName").textContent = fullName;
        document.getElementById("profileRole").textContent = userRole;
        document.getElementById("profileAvatar").textContent = initials(fullName);
        const dashboardLink = document.querySelector("[data-dashboard-link]");
        if (dashboardLink) dashboardLink.href = ROLE_PAGES[userRole];
    }

    function setDashboardMessage(message, type) {
        const messageElement = document.getElementById("dashboardMessage");
        messageElement.textContent = message || "";
        messageElement.className = "dashboard-message" + (type ? " dashboard-message--" + type : "");
        messageElement.hidden = !message;
    }

    function renderLoadingState() {
        document.getElementById("kpiGrid").innerHTML = SUMMARY_CARDS.map(function (card) {
            return '<article class="kpi-card kpi-card--loading"><div class="loading-line"></div><div class="loading-line loading-line--large"></div><p class="kpi-card__label">' +
                escapeHtml(card[0]) + '</p></article>';
        }).join("");
        document.getElementById("progressList").innerHTML = '<p class="dashboard-empty">Loading onboarding records...</p>';
        document.getElementById("startsList").innerHTML = '<p class="dashboard-empty">Loading upcoming employees...</p>';
        document.getElementById("activityList").innerHTML = '<p class="dashboard-empty">Loading recent employees...</p>';
    }

    function numberValue(value) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : 0;
    }

    function renderSummary(summary) {
        document.getElementById("kpiGrid").innerHTML = SUMMARY_CARDS.map(function (card) {
            return '<article class="kpi-card" style="--card-color:' + card[3] + '">' +
                '<div class="kpi-card__top"><span class="kpi-card__icon">' + card[2] + '</span><span class="kpi-card__trend">Live</span></div>' +
                '<p class="kpi-card__value">' + numberValue(summary[card[1]]) + '</p>' +
                '<p class="kpi-card__label">' + card[0] + '</p>' +
                '<p class="kpi-card__meta">' + card[4] + '</p></article>';
        }).join("");
    }

    function progressForStatus(status) {
        const normalizedStatus = String(status || "").trim().toLowerCase();
        if (normalizedStatus === "completed") return 100;
        if (normalizedStatus === "in progress") return 60;
        return 0;
    }

    function renderProgress(employees) {
        const progressList = document.getElementById("progressList");

        if (!employees.length) {
            progressList.innerHTML = '<p class="dashboard-empty">No active onboarding records.</p>';
            return;
        }

        progressList.innerHTML = employees.map(function (employee) {
            const name = escapeHtml(employee.FullName || "Unnamed employee");
            const position = escapeHtml(employee.Position || employee.Department || "Position not provided");
            const progress = progressForStatus(employee.Status);

            return '<div class="progress-item">' +
                '<div class="employee-summary"><span class="avatar">' + escapeHtml(initials(employee.FullName)) + '</span>' +
                '<span><strong>' + name + '</strong><small>' + position + '</small></span></div>' +
                '<div class="progress-track" role="progressbar" aria-label="' + name + ' onboarding progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + progress + '">' +
                '<i style="width:' + progress + '%"></i></div><span class="progress-number">' + progress + '%</span></div>';
        }).join("");
    }

    function dateParts(dateValue) {
        const match = String(dateValue || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return { month: "---", day: "--" };

        const monthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
        return {
            month: monthNames[Number(match[2]) - 1] || "---",
            day: match[3]
        };
    }

    function renderUpcoming(employees) {
        const startsList = document.getElementById("startsList");

        if (!employees.length) {
            startsList.innerHTML = '<p class="dashboard-empty">No upcoming employee start dates.</p>';
            return;
        }

        startsList.innerHTML = employees.map(function (employee) {
            const date = dateParts(employee.StartDate);
            const name = escapeHtml(employee.FullName || "Unnamed employee");
            const position = escapeHtml(employee.Position || employee.Department || "Position not provided");

            return '<div class="start-item"><div class="start-person"><span class="avatar">' + escapeHtml(initials(employee.FullName)) + '</span>' +
                '<span><strong>' + name + '</strong><small>' + position + '</small></span></div>' +
                '<time class="date-chip" datetime="' + escapeHtml(employee.StartDate) + '">' + date.month + '<strong>' + date.day + '</strong></time></div>';
        }).join("");
    }

    function renderRecentEmployees(employees) {
        const activityList = document.getElementById("activityList");

        if (!employees.length) {
            activityList.innerHTML = '<p class="dashboard-empty">No recent onboarding activity.</p>';
            return;
        }

        activityList.innerHTML = employees.map(function (employee) {
            const name = escapeHtml(employee.FullName || "Unnamed employee");
            const position = escapeHtml(employee.Position || employee.Department || "Position not provided");
            const status = escapeHtml(employee.Status || "Status not provided");

            return '<div class="activity-item">' +
                '<span class="avatar">' + escapeHtml(initials(employee.FullName)) + '</span>' +
                '<p class="activity-copy"><strong>' + name + '</strong><br>' + position + '</p>' +
                '<span class="activity-time">' + status + '</span></div>';
        }).join("");
    }

    function renderApiError() {
        document.getElementById("kpiGrid").innerHTML = SUMMARY_CARDS.map(function (card) {
            return '<article class="kpi-card" style="--card-color:' + card[3] + '">' +
                '<div class="kpi-card__top"><span class="kpi-card__icon">' + card[2] + '</span></div>' +
                '<p class="kpi-card__value">&mdash;</p><p class="kpi-card__label">' + card[0] + '</p>' +
                '<p class="kpi-card__meta">Data unavailable</p></article>';
        }).join("");
        document.getElementById("progressList").innerHTML = '<p class="dashboard-empty dashboard-empty--error">Unable to load onboarding records.</p>';
        document.getElementById("startsList").innerHTML = '<p class="dashboard-empty dashboard-empty--error">Unable to load upcoming employees.</p>';
        document.getElementById("activityList").innerHTML = '<p class="dashboard-empty dashboard-empty--error">Unable to load recent employees.</p>';
        setDashboardMessage("Dashboard data could not be loaded. Make sure the backend server is running and try again.", "error");
    }

    function validateDashboardData(data) {
        return data &&
            typeof data.summary === "object" &&
            Array.isArray(data.upcomingStartDates) &&
            Array.isArray(data.onboardingProgress) &&
            Array.isArray(data.recentEmployees);
    }

    async function loadDashboard() {
        renderLoadingState();
        setDashboardMessage("", "");

        try {
            const response = await fetch(API_URL, {
                method: "GET",
                headers: { "Accept": "application/json" }
            });

            if (!response.ok) {
                throw new Error("Dashboard API returned status " + response.status);
            }

            const data = await response.json();
            if (!validateDashboardData(data)) {
                throw new Error("Dashboard API returned an unexpected response.");
            }

            renderSummary(data.summary);
            renderUpcoming(data.upcomingStartDates);
            renderProgress(data.onboardingProgress);
            renderRecentEmployees(data.recentEmployees);
            setDashboardMessage("", "");
        } catch (error) {
            console.error("Dashboard load error:", error);
            renderApiError();
        }
    }

    function setupNavigation() {
        const menuToggle = document.getElementById("menuToggle");
        const backdrop = document.getElementById("sidebarBackdrop");

        function setMenu(open) {
            document.body.classList.toggle("sidebar-open", open);
            menuToggle.setAttribute("aria-expanded", String(open));
        }

        menuToggle.addEventListener("click", function () {
            setMenu(!document.body.classList.contains("sidebar-open"));
        });
        backdrop.addEventListener("click", function () { setMenu(false); });
        document.querySelectorAll("[data-logout]").forEach(function (button) {
            button.addEventListener("click", logout);
        });
        window.addEventListener("resize", function () {
            if (window.innerWidth > 820) setMenu(false);
        });
    }

    setIdentity();
    setupNavigation();
    loadDashboard();
}());
