(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employee/contact-requests";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", Manager: "manager-dashboard.html", HR: "hr-dashboard.html" };
    const PRIORITY_ORDER = { Urgent: 4, High: 3, Medium: 2, Low: 1 };
    const STATUS_ORDER = { Open: 0, "In Review": 1, "In Progress": 2, Resolved: 3, Closed: 4 };
    const SUMMARY_CARDS = [
        ["totalRequests", "Total Requests", "All your submitted requests", "☷", ""],
        ["open", "Open", "Waiting for support review", "!", "open"],
        ["inReview", "In Review", "Currently being reviewed", "⌕", "in-review"],
        ["inProgress", "In Progress", "Support team is working on them", "▶", "in-progress"],
        ["resolved", "Resolved", "Completed support requests", "✓", "resolved"]
    ];
    let allRequests = [];
    let visibleRequests = [];
    let employee = null;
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
    function readUser() {
        try { return JSON.parse(localStorage.getItem(STORAGE_KEY)); }
        catch (error) { localStorage.removeItem(STORAGE_KEY); return null; }
    }
    function protectEmployeePage() {
        const user = readUser();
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
    function normalizeRequest(request) {
        return {
            id: request.id ?? request.Id,
            subject: request.subject ?? request.Subject ?? "Subject unavailable",
            category: request.category ?? request.Category ?? "Other",
            priority: request.priority ?? request.Priority ?? "Low",
            message: request.message ?? request.Message ?? "No message available.",
            status: request.status ?? request.Status ?? "Open",
            assignedTo: request.assignedTo ?? request.AssignedTo ?? null,
            adminResponse: request.adminResponse ?? request.AdminResponse ?? null,
            resolvedAt: request.resolvedAt ?? request.ResolvedAt ?? null,
            createdAt: request.createdAt ?? request.CreatedAt ?? null,
            updatedAt: request.updatedAt ?? request.UpdatedAt ?? request.createdAt ?? null
        };
    }
    function formatDate(value) {
        if (!value) return "Not available";
        const normalized = String(value).includes("T") ? String(value) : String(value).replace(" ", "T") + "Z";
        const date = new Date(normalized);
        return Number.isNaN(date.getTime()) ? "Date unavailable" :
            new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(date);
    }
    function slug(value) { return String(value || "").toLowerCase().replace(/\s+/g, "-"); }
    function badge(value) { return '<span class="badge badge--' + slug(value) + '">' + escapeHtml(value) + "</span>"; }
    function showMessage(message, isError) {
        clearTimeout(messageTimer);
        const element = byId("pageMessage");
        element.textContent = message;
        element.className = "page-message" + (isError ? " page-message--error" : "");
        element.hidden = false;
        messageTimer = setTimeout(function () { element.hidden = true; }, 4500);
    }
    function showSuccessMessage(message) { showMessage(message, false); }
    function renderSummary(summary) {
        byId("summaryGrid").innerHTML = SUMMARY_CARDS.map(function (card) {
            return '<article class="kpi-card kpi--' + card[4] + '"><div class="kpi-card__top"><span class="kpi-card__icon">' +
                card[3] + '</span></div><p class="kpi-card__value">' + Number(summary[card[0]] || 0) +
                '</p><p class="kpi-card__label">' + card[1] + '</p><p class="kpi-card__meta">' + card[2] + "</p></article>";
        }).join("");
    }
    function populateCategoryFilter() {
        const select = byId("categoryFilter");
        const selected = select.value;
        const categories = Array.from(new Set(allRequests.map(function (request) { return request.category; }))).sort();
        select.innerHTML = '<option value="">All Categories</option>' + categories.map(function (category) {
            return '<option value="' + escapeHtml(category) + '">' + escapeHtml(category) + "</option>";
        }).join("");
        select.value = categories.includes(selected) ? selected : "";
    }
    function renderRequests() {
        if (!visibleRequests.length) {
            byId("requestsBody").innerHTML = '<tr><td colspan="7" class="empty-state">' +
                (allRequests.length ? "No requests match the selected filters." : "You have not submitted any support requests yet.") + "</td></tr>";
            return;
        }
        byId("requestsBody").innerHTML = visibleRequests.map(function (request) {
            return '<tr><td class="request-name"><strong>' + escapeHtml(request.subject) + '</strong><small>#REQ-' +
                escapeHtml(request.id) + '</small></td><td>' + escapeHtml(request.category) + '</td><td>' +
                badge(request.priority) + '</td><td>' + escapeHtml(formatDate(request.createdAt)) + '</td><td>' +
                badge(request.status) + '</td><td>' + escapeHtml(request.assignedTo || "Not assigned") +
                '</td><td><button class="view-request" data-view-request="' + request.id + '" type="button">View Details</button></td></tr>';
        }).join("");
    }
    function applyRequestFilters() {
        const query = byId("requestSearch").value.trim().toLowerCase();
        const status = byId("statusFilter").value;
        const priority = byId("priorityFilter").value;
        const category = byId("categoryFilter").value;
        const sort = byId("sortFilter").value;
        visibleRequests = allRequests.filter(function (request) {
            const text = [request.subject, request.category, request.message].join(" ").toLowerCase();
            return (!query || text.includes(query)) && (!status || request.status === status) &&
                (!priority || request.priority === priority) && (!category || request.category === category);
        }).sort(function (left, right) {
            if (sort === "oldest") return String(left.createdAt).localeCompare(String(right.createdAt)) || left.id - right.id;
            if (sort === "priority") return (PRIORITY_ORDER[right.priority] || 0) - (PRIORITY_ORDER[left.priority] || 0);
            if (sort === "status") return (STATUS_ORDER[left.status] ?? 5) - (STATUS_ORDER[right.status] ?? 5);
            return String(right.createdAt).localeCompare(String(left.createdAt)) || right.id - left.id;
        });
        renderRequests();
    }
    function clearRequestFilters() {
        ["topSearch", "requestSearch", "statusFilter", "priorityFilter", "categoryFilter"].forEach(function (id) { byId(id).value = ""; });
        byId("sortFilter").value = "newest";
        applyRequestFilters();
    }
    function setFieldError(fieldId, errorId, message) {
        byId(fieldId).classList.toggle("field-error", Boolean(message));
        byId(errorId).textContent = message;
    }
    function validateSupportForm() {
        const subject = byId("supportSubject").value.trim();
        const category = byId("supportCategory").value;
        const priority = byId("supportPriority").value;
        const message = byId("supportMessage").value.trim();
        const subjectError = subject.length < 5 ? "Subject must contain at least 5 characters." : subject.length > 120 ? "Subject cannot exceed 120 characters." : "";
        const messageError = message.length < 10 ? "Message must contain at least 10 characters." : message.length > 2000 ? "Message cannot exceed 2000 characters." : "";
        setFieldError("supportSubject", "subjectError", subjectError);
        setFieldError("supportCategory", "categoryError", category ? "" : "Please select a support category.");
        setFieldError("supportPriority", "priorityError", priority ? "" : "Please select a priority.");
        setFieldError("supportMessage", "messageError", messageError);
        return !subjectError && category && priority && !messageError;
    }
    function updateCharacterCounter() { byId("characterCounter").textContent = byId("supportMessage").value.length + " / 2000"; }
    function resetSupportForm() {
        byId("supportForm").reset();
        ["supportSubject", "supportCategory", "supportPriority", "supportMessage"].forEach(function (id) { byId(id).classList.remove("field-error"); });
        ["subjectError", "categoryError", "priorityError", "messageError"].forEach(function (id) { byId(id).textContent = ""; });
        updateCharacterCounter();
    }
    async function readJson(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) throw new Error((data && (data.message || data.error)) || "Request failed.");
        return data;
    }
    async function submitSupportRequest(event) {
        event.preventDefault();
        if (!validateSupportForm()) return;
        const button = byId("submitRequestButton");
        button.disabled = true;
        button.textContent = "Submitting...";
        try {
            await readJson(await fetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify({
                    subject: byId("supportSubject").value.trim(),
                    category: byId("supportCategory").value,
                    priority: byId("supportPriority").value,
                    message: byId("supportMessage").value.trim()
                })
            }));
            resetSupportForm();
            await loadSupportRequests(true);
            showSuccessMessage("Your support request has been submitted successfully.");
        } catch (error) {
            console.error("Support request submission error:", error);
            showMessage(error.message || "Unable to submit your request. Please try again.", true);
        } finally {
            button.disabled = false;
            button.textContent = "Submit Request";
        }
    }
    function renderRequestTimeline(status) {
        const stages = ["Submitted", "In Review", "In Progress", "Resolved"];
        const current = status === "Open" ? 0 : status === "In Review" ? 1 : status === "In Progress" ? 2 : 3;
        const finished = status === "Resolved" || status === "Closed";
        return '<div class="status-timeline">' + stages.map(function (stage, index) {
            const state = finished || index < current ? " timeline-step--complete" : index === current ? " timeline-step--active" : "";
            return '<div class="timeline-step' + state + '">' + stage + "</div>";
        }).join("") + "</div>";
    }
    async function openRequestModal(requestId) {
        try {
            const data = await readJson(await fetch(API_URL + "/" + encodeURIComponent(requestId), { headers: { Accept: "application/json" } }));
            const request = normalizeRequest(data.request);
            byId("requestModalTitle").textContent = request.subject;
            const resolved = request.status === "Resolved" || request.status === "Closed";
            const details = [
                ["Request ID", "#REQ-" + request.id], ["Category", request.category], ["Priority", request.priority],
                ["Status", request.status], ["Submitted", formatDate(request.createdAt)], ["Last updated", formatDate(request.updatedAt)],
                ["Assigned to", request.assignedTo || "Not assigned yet."], ["Resolved date", request.resolvedAt ? formatDate(request.resolvedAt) : "Not resolved"]
            ];
            byId("requestModalBody").innerHTML = '<div class="request-details-grid">' + details.map(function (detail) {
                return '<div class="request-detail"><small>' + escapeHtml(detail[0]) + '</small><strong>' + escapeHtml(detail[1]) + "</strong></div>";
            }).join("") + '</div>' + renderRequestTimeline(request.status) +
                '<section class="message-panel"><h3>Your message</h3><p>' + escapeHtml(request.message) + '</p></section>' +
                '<section class="message-panel response-panel"><h3>Support response</h3><p>' +
                escapeHtml(request.adminResponse || "No response has been added yet.") + "</p></section>" +
                (resolved ? '<div class="resolved-notice">This support request has been resolved.</div>' : "");
            byId("requestModal").hidden = false;
            document.body.classList.add("modal-open");
        } catch (error) {
            console.error("Support request detail error:", error);
            showMessage("Unable to load the support request details.", true);
        }
    }
    function closeRequestModal() {
        byId("requestModal").hidden = true;
        document.body.classList.remove("modal-open");
    }
    function selectSupportCategory(category) {
        byId("supportCategory").value = category;
        closeRequestModal();
        byId("supportFormCard").scrollIntoView({ behavior: "smooth", block: "start" });
        setTimeout(function () { byId("supportSubject").focus(); }, 350);
    }
    function showLoadingState() {
        renderSummary({});
        byId("requestsBody").innerHTML = '<tr><td colspan="7" class="empty-state">Loading your support requests...</td></tr>';
    }
    function showErrorState() {
        renderSummary({});
        byId("requestsBody").innerHTML = '<tr><td colspan="7" class="empty-state">Unable to load support requests. Please make sure the backend server is running.</td></tr>';
        showMessage("Unable to load support requests. Please make sure the backend server is running.", true);
    }
    async function loadSupportRequests(silent) {
        if (!silent) showLoadingState();
        try {
            const data = await readJson(await fetch(API_URL, { headers: { Accept: "application/json" } }));
            if (!data.employee || !data.summary || !Array.isArray(data.requests)) throw new Error("Unexpected support response.");
            employee = data.employee;
            allRequests = data.requests.map(normalizeRequest);
            setIdentity(employee, readUser() || {});
            renderSummary(data.summary);
            populateCategoryFilter();
            applyRequestFilters();
        } catch (error) {
            console.error("Support requests load error:", error);
            allRequests = []; visibleRequests = [];
            showErrorState();
        }
    }
    function logout() { localStorage.removeItem(STORAGE_KEY); window.location.href = "login.html"; }
    function setupNavigation() {
        function setOpen(open) { document.body.classList.toggle("sidebar-open", open); byId("menuButton").setAttribute("aria-expanded", String(open)); }
        byId("menuButton").addEventListener("click", function () { setOpen(!document.body.classList.contains("sidebar-open")); });
        byId("sidebarBackdrop").addEventListener("click", function () { setOpen(false); });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setOpen(false); });
    }
    function initializeEmployeeContactPage() {
        const user = protectEmployeePage();
        if (!user) return;
        setIdentity(null, user);
        setupNavigation();
        byId("logoutButton").addEventListener("click", logout);
        byId("newRequestButton").addEventListener("click", function () { selectSupportCategory(""); });
        byId("clearFormButton").addEventListener("click", resetSupportForm);
        byId("supportForm").addEventListener("submit", submitSupportRequest);
        byId("supportMessage").addEventListener("input", updateCharacterCounter);
        ["supportSubject", "supportCategory", "supportPriority", "supportMessage"].forEach(function (id) {
            byId(id).addEventListener("input", function () { if (this.classList.contains("field-error")) validateSupportForm(); });
        });
        ["requestSearch", "statusFilter", "priorityFilter", "categoryFilter", "sortFilter"].forEach(function (id) {
            byId(id).addEventListener(id === "requestSearch" ? "input" : "change", applyRequestFilters);
        });
        byId("topSearch").addEventListener("input", function () { byId("requestSearch").value = this.value; applyRequestFilters(); });
        byId("clearFiltersButton").addEventListener("click", clearRequestFilters);
        byId("submitAnotherButton").addEventListener("click", function () { selectSupportCategory(""); });
        document.addEventListener("click", function (event) {
            const categoryButton = event.target.closest("[data-support-category]");
            const viewButton = event.target.closest("[data-view-request]");
            if (categoryButton) selectSupportCategory(categoryButton.dataset.supportCategory);
            else if (viewButton) openRequestModal(viewButton.dataset.viewRequest);
            else if (event.target.closest("[data-close-request]")) closeRequestModal();
        });
        document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !byId("requestModal").hidden) closeRequestModal(); });
        updateCharacterCounter();
        loadSupportRequests(false);
    }

    document.addEventListener("DOMContentLoaded", initializeEmployeeContactPage);
}());
