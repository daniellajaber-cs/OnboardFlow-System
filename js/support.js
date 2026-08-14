(function () {
    "use strict";
    const API = "http://localhost:5000/api/support";
    const categories = ["HR Support", "IT Support", "Documents", "Task Issue", "Workflow Issue", "Onboarding Issue", "Account Access", "Equipment", "System Issue", "Admin Support", "Other"];
    const priorities = { Urgent: 0, High: 1, Medium: 2, Low: 3 };
    const statusOrder = { Open: 0, "In Review": 1, "In Progress": 2, Resolved: 3, Closed: 4 };
    let currentUser, currentRequests = [], currentMode = "my", currentRequest = null;
    const byId = id => document.getElementById(id);
    const escapeHtml = value => String(value == null ? "" : value).replace(/[&<>'"]/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[char]));
    const slug = value => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    function getCurrentUser() { try { return JSON.parse(localStorage.getItem("onboardflowUser") || "null"); } catch (error) { return null; } }
    function protectSupportPage() {
        currentUser = getCurrentUser();
        if (!currentUser || !currentUser.email || !["Admin", "HR", "Manager", "Employee"].includes(currentUser.role)) {
            localStorage.removeItem("onboardflowUser"); window.location.href = "login.html"; return false;
        }
        return true;
    }
    function headers(json) { const result = { "X-OnboardFlow-User-Email": currentUser.email, "X-OnboardFlow-User-Role": currentUser.role }; if (json) result["Content-Type"] = "application/json"; return result; }
    async function request(url, options) {
        const response = await fetch(API + url, Object.assign({}, options || {}, { headers: Object.assign(headers(Boolean(options && options.body)), options && options.headers || {}) }));
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || data.error || "The support request could not be completed.");
        return data;
    }
    function logout() { localStorage.removeItem("onboardflowUser"); window.location.href = "login.html"; }
    function calculateInitials(name) { return String(name || "User").split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase(); }
    function formatDate(value) { if (!value) return "—"; const date = new Date(String(value).replace(" ", "T") + (String(value).includes("Z") ? "" : "Z")); return Number.isNaN(date.getTime()) ? value : date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }); }
    function showMessage(message, error) { const box = byId("pageMessage"); box.textContent = message; box.className = "page-message" + (error ? " error" : ""); box.hidden = false; }
    function showSuccessMessage(message) { showMessage(message, false); }
    function showErrorMessage(message) { showMessage(message, true); }

    function configureRoleInterface() {
        const copy = {
            Employee: ["Contact Support", "Get help with your onboarding, tasks, documents, account access, or equipment."],
            Manager: ["Support Center", "Report onboarding, employee, workflow, task, or access issues."],
            HR: ["HR Support Center", "Manage HR-related support requests and submit requests for system assistance."],
            Admin: ["Support Management", "Review, assign, respond to, and resolve support requests across OnboardFlow."]
        }[currentUser.role];
        byId("pageTitle").textContent = copy[0]; byId("pageSubtitle").textContent = copy[1];
        const supportPlaceholder = currentUser.role === "Admin" ? "Search support requests..." : currentUser.role === "HR" ? "Search HR requests..." : "Search my requests...";
        byId("topSearch").placeholder = supportPlaceholder; byId("filterSearch").placeholder = supportPlaceholder;
        byId("profileName").textContent = currentUser.fullName || currentUser.email;
        byId("profileRole").textContent = currentUser.role; byId("profileAvatar").textContent = calculateInitials(currentUser.fullName);
        categories.forEach(category => { byId("requestCategory").insertAdjacentHTML("beforeend", `<option>${escapeHtml(category)}</option>`); byId("categoryFilter").insertAdjacentHTML("beforeend", `<option>${escapeHtml(category)}</option>`); });
        const quick = ["HR Support", "IT Support", "Documents", "Account Access", "Equipment", "Other"];
        byId("quickCategoryGrid").innerHTML = quick.map(category => `<button class="category-card" data-category="${escapeHtml(category)}" type="button"><strong>${escapeHtml(category)}</strong><span>Start a ${escapeHtml(category.toLowerCase())} request</span></button>`).join("");
        if (currentUser.role === "Admin") {
            byId("personalWorkspace").hidden = true; byId("newRequestButton").hidden = true;
            currentMode = "admin"; byId("queueTitle").textContent = "Support Queue"; byId("queueSubtitle").textContent = "Review, assign, respond to, and resolve requests.";
        } else if (currentUser.role === "HR") {
            byId("supportTabs").hidden = false;
        }
    }

    function renderSummary(summary) {
        let items;
        if (currentMode === "admin") items = [["Total Requests", summary.totalRequests], ["Open", summary.open], ["In Review", summary.inReview], ["In Progress", summary.inProgress], ["Resolved", summary.resolved], ["Urgent", summary.urgent], ["Unassigned", summary.unassigned]];
        else if (currentMode === "queue") items = [["Total Assigned", summary.totalAssigned], ["Open", summary.open], ["In Progress", summary.inProgress], ["Urgent", summary.urgent]];
        else items = [["Total Requests", summary.total], ["Open", summary.open], ["In Review", summary.inReview], ["In Progress", summary.inProgress], ["Resolved", summary.resolved]];
        byId("summaryGrid").innerHTML = items.map(item => `<article class="kpi"><small>${item[0]}</small><strong>${Number(item[1]) || 0}</strong></article>`).join("");
    }
    function badge(type, value) { return `<span class="badge ${type}-${slug(value)}">${escapeHtml(value || "Unassigned")}</span>`; }
    function requestHaystack(requestItem) { return [requestItem.subject, requestItem.message, requestItem.category, requestItem.fullName, requestItem.email].join(" ").toLowerCase(); }
    function applyFilters() {
        const search = byId("filterSearch").value.trim().toLowerCase(), role = byId("roleFilter").value, category = byId("categoryFilter").value, priority = byId("priorityFilter").value, status = byId("statusFilter").value, assigned = byId("assignmentFilter").value;
        const requests = currentRequests.filter(item => (!search || requestHaystack(item).includes(search)) && (!role || item.role === role) && (!category || item.category === category) && (!priority || item.priority === priority) && (!status || item.status === status) && (!assigned || item.assignedTo === assigned));
        const sort = byId("sortFilter").value;
        requests.sort((a, b) => sort === "oldest" ? new Date(a.createdAt) - new Date(b.createdAt) : sort === "priority" || sort === "urgent" ? priorities[a.priority] - priorities[b.priority] || new Date(b.createdAt) - new Date(a.createdAt) : sort === "status" ? statusOrder[a.status] - statusOrder[b.status] : new Date(b.createdAt) - new Date(a.createdAt));
        renderRequests(requests);
    }
    function clearFilters() { ["filterSearch", "roleFilter", "categoryFilter", "priorityFilter", "statusFilter", "assignmentFilter"].forEach(id => byId(id).value = ""); byId("sortFilter").value = "newest"; applyFilters(); }
    function renderRequests(requests) {
        const managed = currentMode === "admin" || currentMode === "queue";
        byId("roleFilter").hidden = !managed; byId("assignmentFilter").hidden = !managed;
        byId("queueHead").innerHTML = managed ? "<tr><th>Request</th><th>Requester</th><th>Role</th><th>Category</th><th>Priority</th><th>Assigned To</th><th>Status</th><th>Submitted</th><th>Action</th></tr>" : "<tr><th>Request</th><th>Category</th><th>Priority</th><th>Submitted</th><th>Status</th><th>Assigned To</th><th>Action</th></tr>";
        if (!requests.length) { byId("queueBody").innerHTML = `<tr><td class="empty-cell" colspan="${managed ? 9 : 7}">No support requests match this view.</td></tr>`; return; }
        byId("queueBody").innerHTML = requests.map(item => {
            const requestCell = `<td class="request-cell"><strong>#${item.id} · ${escapeHtml(item.subject)}</strong><small>${escapeHtml(item.message.slice(0, 70))}${item.message.length > 70 ? "…" : ""}</small></td>`;
            return `<tr>${requestCell}${managed ? `<td>${escapeHtml(item.fullName)}<br><small>${escapeHtml(item.email)}</small></td><td>${escapeHtml(item.role)}</td>` : ""}<td>${escapeHtml(item.category)}</td><td>${badge("priority", item.priority)}</td>${managed ? `<td>${badge("assignment", item.assignedTo)}</td><td>${badge("status", item.status)}</td><td>${formatDate(item.createdAt)}</td>` : `<td>${formatDate(item.createdAt)}</td><td>${badge("status", item.status)}</td><td>${badge("assignment", item.assignedTo)}</td>`}<td><button class="action-button" data-view="${item.id}" type="button">${managed ? "View / Manage" : "View Details"}</button></td></tr>`;
        }).join("");
    }

    async function loadMyRequests() { const data = await request("/my-requests"); currentRequests = data.requests; renderSummary(data.summary); applyFilters(); }
    async function loadHrQueue() { const data = await request("/hr-queue"); currentRequests = data.requests; renderSummary(data.summary); applyFilters(); }
    async function loadAdminQueue() { const data = await request("/admin"); currentRequests = data.requests; renderSummary(data.summary); applyFilters(); }
    async function loadSupportData() { try { if (currentMode === "admin") await loadAdminQueue(); else if (currentMode === "queue") await loadHrQueue(); else await loadMyRequests(); } catch (error) { showErrorMessage(error.message); currentRequests = []; renderRequests([]); } }

    function validateRequestForm() {
        const subject = byId("requestSubject").value.trim(), category = byId("requestCategory").value, priority = byId("requestPriority").value, message = byId("requestMessage").value.trim();
        const errors = { subject: subject.length < 5 ? "Enter at least 5 characters." : subject.length > 120 ? "Use no more than 120 characters." : "", category: categories.includes(category) ? "" : "Select a valid category.", priority: ["Low", "Medium", "High", "Urgent"].includes(priority) ? "" : "Select a priority.", message: message.length < 10 ? "Enter at least 10 characters." : message.length > 2000 ? "Use no more than 2000 characters." : "" };
        [["requestSubject", "subjectError", errors.subject], ["requestCategory", "categoryError", errors.category], ["requestPriority", "priorityError", errors.priority], ["requestMessage", "messageError", errors.message]].forEach(item => { byId(item[0]).classList.toggle("field-error", Boolean(item[2])); byId(item[1]).textContent = item[2]; });
        return Object.values(errors).every(error => !error);
    }
    function resetRequestForm() { byId("requestForm").reset(); byId("messageCounter").textContent = "0 / 2000"; ["requestSubject", "requestCategory", "requestPriority", "requestMessage"].forEach(id => byId(id).classList.remove("field-error")); ["subjectError", "categoryError", "priorityError", "messageError"].forEach(id => byId(id).textContent = ""); }
    async function submitSupportRequest(event) {
        event.preventDefault(); if (!validateRequestForm()) return;
        const button = byId("submitRequestButton"); button.disabled = true; button.textContent = "Submitting...";
        try { await request("/requests", { method: "POST", body: JSON.stringify({ subject: byId("requestSubject").value.trim(), category: byId("requestCategory").value, priority: byId("requestPriority").value, message: byId("requestMessage").value.trim() }) }); resetRequestForm(); showSuccessMessage("Your support request has been submitted successfully."); await loadSupportData(); }
        catch (error) { showErrorMessage(error.message); } finally { button.disabled = false; button.textContent = "Submit Request"; }
    }

    function renderRequestTimeline(status) { const steps = status === "Closed" ? ["Submitted", "In Review", "In Progress", "Closed"] : ["Submitted", "In Review", "In Progress", "Resolved"]; const current = status === "Open" ? 0 : status === "In Review" ? 1 : status === "In Progress" ? 2 : 3; return `<div class="timeline">${steps.map((step, index) => `<span class="${index <= current ? "done" : ""}">${step}</span>`).join("")}</div>`; }
    async function openRequestDetails(id) {
        try {
            const data = await request("/requests/" + id); currentRequest = data.request;
            byId("modalRequestId").textContent = "Request #" + currentRequest.id; byId("modalTitle").textContent = currentRequest.subject;
            byId("requestDetails").innerHTML = `<div class="details-body"><div class="details-grid"><div class="detail"><small>Requester</small><strong>${escapeHtml(currentRequest.fullName)}</strong></div><div class="detail"><small>Email / Role</small><strong>${escapeHtml(currentRequest.email)} · ${escapeHtml(currentRequest.role)}</strong></div><div class="detail"><small>Category / Priority</small><strong>${escapeHtml(currentRequest.category)} · ${escapeHtml(currentRequest.priority)}</strong></div><div class="detail"><small>Status / Assigned</small><strong>${escapeHtml(currentRequest.status)} · ${escapeHtml(currentRequest.assignedTo)}</strong></div><div class="detail"><small>Submitted</small><strong>${formatDate(currentRequest.createdAt)}</strong></div><div class="detail"><small>Updated / Resolved</small><strong>${formatDate(currentRequest.updatedAt)} / ${formatDate(currentRequest.resolvedAt)}</strong></div></div><div class="request-copy"><strong>Original message</strong><p>${escapeHtml(currentRequest.message)}</p></div><div class="response-box"><strong>Support response</strong><p>${escapeHtml(currentRequest.supportResponse || "No support response has been added yet.")}</p></div>${renderRequestTimeline(currentRequest.status)}</div>`;
            const canManage = currentMode === "admin" || (currentMode === "queue" && data.canManage); byId("managementForm").hidden = !canManage;
            if (canManage) { byId("assignmentField").hidden = currentMode !== "admin"; byId("manageAssignment").value = currentRequest.assignedTo; const statuses = currentMode === "admin" ? ["Open", "In Review", "In Progress", "Resolved", "Closed"] : ["In Review", "In Progress", "Resolved"]; byId("manageStatus").innerHTML = statuses.map(status => `<option${status === currentRequest.status ? " selected" : ""}>${status}</option>`).join(""); byId("manageResponse").value = currentRequest.supportResponse || ""; }
            byId("requestModal").hidden = false; document.body.classList.add("modal-open");
        } catch (error) { showErrorMessage(error.message); }
    }
    function closeRequestDetails() { byId("requestModal").hidden = true; document.body.classList.remove("modal-open"); currentRequest = null; }
    async function updateHrRequest(payload) { return request("/hr-queue/" + currentRequest.id, { method: "PUT", body: JSON.stringify(payload) }); }
    async function updateAdminRequest(payload) { return request("/admin/" + currentRequest.id, { method: "PUT", body: JSON.stringify(payload) }); }
    async function saveManagement(event) { event.preventDefault(); const button = byId("saveManagementButton"), payload = { status: byId("manageStatus").value, supportResponse: byId("manageResponse").value.trim() }; if (currentMode === "admin") payload.assignedTo = byId("manageAssignment").value; button.disabled = true; try { if (currentMode === "admin") await updateAdminRequest(payload); else await updateHrRequest(payload); closeRequestDetails(); showSuccessMessage("Support request updated successfully."); await loadSupportData(); } catch (error) { showErrorMessage(error.message); } finally { button.disabled = false; } }

    function bindEvents() {
        byId("requestForm").addEventListener("submit", submitSupportRequest); byId("clearRequestButton").addEventListener("click", resetRequestForm);
        byId("requestMessage").addEventListener("input", event => byId("messageCounter").textContent = event.target.value.length + " / 2000");
        byId("quickCategoryGrid").addEventListener("click", event => { const button = event.target.closest("[data-category]"); if (!button) return; byId("requestCategory").value = button.dataset.category; byId("requestFormCard").scrollIntoView({ behavior: "smooth" }); });
        byId("newRequestButton").addEventListener("click", () => byId("requestFormCard").scrollIntoView({ behavior: "smooth" }));
        ["filterSearch", "roleFilter", "categoryFilter", "priorityFilter", "statusFilter", "assignmentFilter", "sortFilter"].forEach(id => byId(id).addEventListener(id === "filterSearch" ? "input" : "change", applyFilters));
        byId("topSearch").addEventListener("input", event => { byId("filterSearch").value = event.target.value; applyFilters(); }); byId("clearFiltersButton").addEventListener("click", clearFilters);
        byId("queueBody").addEventListener("click", event => { const button = event.target.closest("[data-view]"); if (button) openRequestDetails(button.dataset.view); });
        byId("requestModal").addEventListener("click", event => { if (event.target.closest("[data-close-modal]")) closeRequestDetails(); }); byId("managementForm").addEventListener("submit", saveManagement);
        document.addEventListener("keydown", event => { if (event.key === "Escape" && !byId("requestModal").hidden) closeRequestDetails(); });
        byId("supportTabs").addEventListener("click", event => { const button = event.target.closest("[data-tab]"); if (!button) return; byId("supportTabs").querySelectorAll("button").forEach(item => item.classList.toggle("active", item === button)); currentMode = button.dataset.tab; byId("personalWorkspace").hidden = currentMode === "queue"; byId("queueTitle").textContent = currentMode === "queue" ? "HR Queue" : "My Support Requests"; byId("queueSubtitle").textContent = currentMode === "queue" ? "Manage HR-related and HR-assigned requests." : "Track your submitted requests and responses."; clearFilters(); loadSupportData(); });
        byId("menuButton").addEventListener("click", function () { const open = document.body.classList.toggle("sidebar-open"); this.setAttribute("aria-expanded", String(open)); }); byId("sidebarBackdrop").addEventListener("click", () => document.body.classList.remove("sidebar-open"));
        byId("topLogout").addEventListener("click", logout); const sidebarLogout = document.querySelector(".sidebar-logout"); if (sidebarLogout && currentUser.role !== "Employee") sidebarLogout.addEventListener("click", logout);
    }
    async function initializeSupportPage() { if (!protectSupportPage()) return; configureRoleInterface(); bindEvents(); await loadSupportData(); }
    initializeSupportPage();
}());
