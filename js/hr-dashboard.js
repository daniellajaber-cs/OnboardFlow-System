(function () {
    "use strict";
    const API_URL = "http://localhost:5000/api/hr/dashboard";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    let dashboardData = null;

    function byId(id) { return document.getElementById(id); }
    function value(item, camel, pascal, fallback) {
        const result = item && (item[camel] !== undefined && item[camel] !== null ? item[camel] : item[pascal]);
        return result === undefined || result === null || result === "" ? (fallback || "") : result;
    }
    function escapeHtml(input) {
        return String(input === null || input === undefined ? "" : input).replace(/&/g, "&amp;")
            .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
    }
    function normalizeRole(role) {
        const text = String(role || "").trim().toLowerCase();
        if (text === "admin" || text === "hr admin") return "Admin";
        if (text === "hr" || text === "human resources") return "HR";
        if (text === "manager" || text === "department manager") return "Manager";
        if (text === "employee") return "Employee";
        return "";
    }
    function protectHRPage() {
        let user = null;
        try { user = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (error) { localStorage.removeItem(STORAGE_KEY); }
        if (!user) { window.location.replace("login.html"); return null; }
        const role = normalizeRole(user.role || user.Role);
        if (role !== "HR") { window.location.replace(ROLE_PAGES[role] || "login.html"); return null; }
        return user;
    }
    function getInitials(name) {
        return String(name || "Rania Ali").trim().split(/\s+/).slice(0, 2).map(function (part) { return part.charAt(0); }).join("").toUpperCase() || "RA";
    }
    function parseDate(input) {
        if (!input) return null;
        const text = String(input);
        const date = new Date(text.includes("T") ? text : text.length === 10 ? text + "T00:00:00" : text.replace(" ", "T") + "Z");
        return Number.isNaN(date.getTime()) ? null : date;
    }
    function formatDate(input) {
        const date = parseDate(input);
        return date ? new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date) : "Date unavailable";
    }
    function formatRelativeDate(input) {
        const date = parseDate(input); if (!date) return "Date unavailable";
        const seconds = Math.round((Date.now() - date.getTime()) / 1000);
        if (seconds < 60) return "Just now";
        if (seconds < 3600) return Math.floor(seconds / 60) + " min ago";
        if (seconds < 86400) return Math.floor(seconds / 3600) + " hr ago";
        if (seconds < 604800) return Math.floor(seconds / 86400) + " day" + (seconds < 172800 ? "" : "s") + " ago";
        return formatDate(input);
    }
    function dueLabel(input, overdue) {
        const date = parseDate(input); if (!date) return "No due date";
        const today = new Date(); today.setHours(0, 0, 0, 0); date.setHours(0, 0, 0, 0);
        const days = Math.round((date - today) / 86400000);
        if (overdue || days < 0) return "Overdue";
        if (days === 0) return "Due today";
        if (days === 1) return "Due tomorrow";
        return "Due " + new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(date);
    }
    function slug(text) { return String(text || "").toLowerCase().trim().replace(/\s+/g, "-"); }
    function badge(text, extra) { return '<span class="badge ' + slug(extra || text) + '">' + escapeHtml(text || "Unknown") + "</span>"; }
    function empty(id, text) { byId(id).innerHTML = '<p class="empty-state">' + escapeHtml(text) + "</p>"; }

    function renderHRProfile(hr) {
        const name = value(hr, "fullName", "FullName", "Rania Ali");
        byId("profileName").textContent = name; byId("profileRole").textContent = value(hr, "role", "Role", "HR");
        byId("profileAvatar").textContent = getInitials(name); byId("welcomeHeading").textContent = "Welcome back, " + name.split(/\s+/)[0];
    }
    function renderSummary(summary) {
        const cards = [
            ["totalEmployees", "Total Employees", "completedOnboarding", " completed onboarding", "♙"],
            ["activeOnboarding", "Active Onboarding", "notStarted", " not started", "↻"],
            ["pendingDocuments", "Pending Documents", "rejectedDocuments", " rejected", "▤"],
            ["pendingHRTasks", "Pending HR Tasks", "overdueTasks", " overdue", "✓"]
        ];
        byId("summaryGrid").innerHTML = cards.map(function (card) {
            return '<article class="kpi"><div class="kpi-top"><span class="kpi-icon">' + card[4] + '</span></div><p class="kpi-value">' +
                Number(value(summary, card[0], card[0], 0)) + '</p><p class="kpi-label">' + card[1] + '</p><p class="kpi-meta">' +
                Number(value(summary, card[2], card[2], 0)) + card[3] + "</p></article>";
        }).join("");
    }
    function renderEmployeeProgress(items) {
        if (!items.length) return empty("employeeProgress", "No employee onboarding records found.");
        byId("employeeProgress").innerHTML = items.map(function (item) {
            const name = value(item, "fullName", "FullName", "Employee"), status = value(item, "status", "Status", "Unknown");
            const progress = Math.max(0, Math.min(100, Number(value(item, "progress", "Progress", 0)) || 0));
            return '<article class="employee-row"><div class="employee-head"><span class="person-avatar">' + getInitials(name) + '</span><div class="person"><strong>' + escapeHtml(name) +
                '</strong><small>' + escapeHtml(value(item, "position", "Position", "Position unavailable")) + '</small></div><span class="meta">' + escapeHtml(value(item, "department", "Department", "No department")) +
                '</span><span class="meta">Starts ' + escapeHtml(formatDate(value(item, "startDate", "StartDate"))) + '</span>' + badge(status) +
                '</div><div class="employee-details"><span>Manager: ' + escapeHtml(value(item, "manager", "Manager", "Unassigned")) + '</span><span>Template: ' +
                escapeHtml(value(item, "template", "Template", "Unassigned")) + '</span></div><div class="progress-line"><div class="progress-track" role="progressbar" aria-valuenow="' + progress +
                '" aria-valuemin="0" aria-valuemax="100"><div class="progress-fill" style="width:' + progress + '%"></div></div><strong>' + progress +
                '%</strong><a class="small-button" href="hr-workflows.html">View</a></div></article>';
        }).join("");
    }
    function renderDocumentReviews(items) {
        if (!items.length) return empty("documentReviews", "No documents are waiting for review.");
        byId("documentReviews").innerHTML = items.map(function (item) { return '<article class="compact-item"><div class="compact-item-top"><div><strong>' + escapeHtml(value(item,"employeeName","EmployeeName","Employee")) +
            '</strong><p>' + escapeHtml(value(item,"documentName","DocumentName","Document")) + '</p></div>' + badge(value(item,"status","Status","Pending Review")) + '</div><p>' +
            escapeHtml(value(item,"originalFileName","OriginalFileName","Filename unavailable")) + '</p><div class="compact-footer"><span class="meta">Uploaded ' + formatDate(value(item,"uploadedAt","UploadedAt")) +
            '</span><a class="small-button" href="hr-documents.html">Review</a></div></article>'; }).join("");
    }
    function renderActionItems(items) {
        if (!items.length) return empty("actionItems", "No pending HR action items.");
        byId("actionItems").innerHTML = items.map(function (item) { const overdue = Boolean(value(item,"isOverdue","IsOverdue",false)); return '<article class="compact-item"><div class="compact-item-top"><div><strong>' +
            escapeHtml(value(item,"title","Title","Untitled task")) + '</strong><p>' + escapeHtml(value(item,"employeeName","EmployeeName","Organization")) + '</p></div>' + badge(value(item,"priority","Priority","Medium")) +
            '</div><div class="compact-footer"><span>' + badge(value(item,"status","Status","Pending")) + ' ' + (overdue ? badge("Overdue") : '<span class="meta">' + escapeHtml(dueLabel(value(item,"dueDate","DueDate"),false)) + '</span>') +
            '</span><a class="small-button" href="hr-tasks.html">Review</a></div></article>'; }).join("");
    }
    function renderUpcomingStartDates(items) {
        if (!items.length) return empty("upcomingStartDates", "No upcoming employee start dates.");
        byId("upcomingStartDates").innerHTML = items.map(function (item) { const name=value(item,"fullName","FullName","Employee"); return '<article class="compact-item"><div class="compact-item-top"><span class="person-avatar">' + getInitials(name) +
            '</span><div style="flex:1"><strong>' + escapeHtml(name) + '</strong><p>' + escapeHtml(value(item,"position","Position","Position unavailable")) + ' · ' + escapeHtml(value(item,"department","Department","No department")) +
            '</p></div><span class="meta">' + escapeHtml(formatDate(value(item,"startDate","StartDate"))) + '</span></div></article>'; }).join("");
    }
    function renderTemplateUsage(items) {
        if (!items.length) return empty("templateUsage", "No onboarding templates are currently assigned.");
        const max = Math.max.apply(null, items.map(function(i){return Number(value(i,"employeeCount","EmployeeCount",0));})) || 1;
        byId("templateUsage").innerHTML = items.map(function (item) { const count=Number(value(item,"employeeCount","EmployeeCount",0)); return '<article class="template-item"><div class="template-copy"><strong>' + escapeHtml(value(item,"templateName","TemplateName","Unnamed template")) +
            '</strong><span>' + count + ' employee' + (count===1?'':'s') + '</span></div><div class="progress-track"><div class="progress-fill" style="width:' + Math.round(count/max*100) + '%"></div></div></article>'; }).join("");
    }
    function renderRecentActivity(items) {
        if (!items.length) return empty("recentActivity", "No recent onboarding activity.");
        const icons={employee:"♙",document:"▤",support:"?",task:"✓"}; byId("recentActivity").innerHTML=items.map(function(item){const type=value(item,"type","Type","task"); return '<article class="activity-item"><span class="activity-icon">' + (icons[type]||"•") +
            '</span><div><strong>' + escapeHtml(value(item,"title","Title","Activity")) + '</strong><p>' + escapeHtml(value(item,"description","Description","")) + '</p><time>' + escapeHtml(formatRelativeDate(value(item,"timestamp","Timestamp"))) + '</time></div></article>';}).join("");
    }
    function renderSupportRequests(items) {
        if (!items.length) return empty("supportRequests", "No open support requests.");
        byId("supportRequests").innerHTML=items.map(function(item){return '<article class="compact-item"><div class="compact-item-top"><div><strong>' + escapeHtml(value(item,"subject","Subject","Support request")) + '</strong><p>' + escapeHtml(value(item,"fullName","FullName","Requester")) + ' · ' + escapeHtml(value(item,"role","Role","Unknown role")) +
            '</p></div>' + badge(value(item,"priority","Priority","Medium")) + '</div><div class="compact-footer"><span class="meta">' + escapeHtml(value(item,"category","Category","General")) + '</span>' + badge(value(item,"status","Status","Open")) + '</div></article>';}).join("");
    }
    function showLoadingState(){byId("pageMessage").className="page-message";byId("pageMessage").hidden=false;byId("pageMessage").textContent="Loading HR dashboard...";["employeeProgress","documentReviews","actionItems","upcomingStartDates","templateUsage","recentActivity","supportRequests"].forEach(function(id){empty(id,"Loading...");});renderSummary({});}
    function showErrorState(){byId("pageMessage").className="page-message error";byId("pageMessage").hidden=false;byId("pageMessage").textContent="Unable to load HR dashboard data. Please make sure the backend server is running.";}
    async function loadHRDashboard(){showLoadingState();try{const response=await fetch(API_URL,{headers:{Accept:"application/json"}});let data=null;try{data=await response.json();}catch(error){data=null;}if(!response.ok||!data||!data.hr||!data.summary)throw new Error(data&&(data.message||data.error)||"Unexpected response");dashboardData=data;renderHRProfile(data.hr);renderSummary(data.summary);renderEmployeeProgress(Array.isArray(data.employeeProgress)?data.employeeProgress:[]);renderDocumentReviews(Array.isArray(data.documentReviews)?data.documentReviews:[]);renderActionItems(Array.isArray(data.actionItems)?data.actionItems:[]);renderUpcomingStartDates(Array.isArray(data.upcomingStartDates)?data.upcomingStartDates:[]);renderTemplateUsage(Array.isArray(data.templateUsage)?data.templateUsage:[]);renderRecentActivity(Array.isArray(data.recentActivity)?data.recentActivity:[]);renderSupportRequests(Array.isArray(data.openSupportRequests)?data.openSupportRequests:[]);byId("pageMessage").hidden=true;}catch(error){console.error("HR dashboard load error:",error);showErrorState();}}
    function logout(){localStorage.removeItem(STORAGE_KEY);window.location.href="login.html";}
    function initializeHRDashboard(){const user=protectHRPage();if(!user)return;renderHRProfile(user);byId("logoutButton").addEventListener("click",logout);byId("sidebarLogout").addEventListener("click",logout);byId("menuButton").addEventListener("click",function(){const open=document.body.classList.toggle("sidebar-open");this.setAttribute("aria-expanded",String(open));});byId("sidebarBackdrop").addEventListener("click",function(){document.body.classList.remove("sidebar-open");byId("menuButton").setAttribute("aria-expanded","false");});loadHRDashboard();}
    document.addEventListener("DOMContentLoaded",initializeHRDashboard);
}());
