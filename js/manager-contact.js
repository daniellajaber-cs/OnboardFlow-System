(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/manager/contact-requests";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const byId = function (id) { return document.getElementById(id); };
    let requests = [];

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
        return String(value || "").toLowerCase().replace(/\s+/g, "-");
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

    function renderRequests() {
        if (!requests.length) {
            byId("supportRequestsBody").innerHTML = '<tr><td colspan="5" class="manager-support-empty">No contact requests found.</td></tr>';
            return;
        }
        byId("supportRequestsBody").innerHTML = requests.map(function (request) {
            return "<tr><td>" + escapeHtml(request.subject) + "</td><td>" + escapeHtml(request.category) +
                '</td><td><span class="support-priority support-priority--' + slug(request.priority) + '">' +
                escapeHtml(request.priority) + '</span></td><td><span class="support-status support-status--' +
                slug(request.status) + '">' + escapeHtml(request.status) + "</span></td><td>" +
                escapeHtml(formatDate(request.createdAt)) + "</td></tr>";
        }).join("");
    }

    async function readResponse(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) {
            throw new Error((data && data.error) || "Request failed with status " + response.status);
        }
        return data;
    }

    async function loadRequests() {
        try {
            const data = await readResponse(await fetch(API_URL, { headers: { Accept: "application/json" } }));
            if (!Array.isArray(data)) throw new Error("Unexpected contact requests response.");
            requests = data;
            renderRequests();
        } catch (error) {
            requests = [];
            renderRequests();
            byId("supportMessage").textContent = "Unable to load contact requests. Please make sure the backend server is running.";
            byId("supportMessage").className = "manager-contact-message manager-contact-message--error";
            byId("supportMessage").hidden = false;
            console.error("Manager contact requests load error:", error);
        }
    }

    function setFieldError(id, errorId, message) {
        const field = byId(id);
        field.classList.toggle("support-field-error", Boolean(message));
        byId(errorId).textContent = message;
    }

    function validateForm() {
        const subject = byId("supportSubject").value.trim();
        const category = byId("supportCategory").value;
        const priority = byId("supportPriority").value;
        const message = byId("supportBody").value.trim();
        setFieldError("supportSubject", "subjectError", subject.length < 4 ? "Enter a subject with at least 4 characters." : "");
        setFieldError("supportCategory", "categoryError", category ? "" : "Select a support category.");
        setFieldError("supportPriority", "priorityError", priority ? "" : "Select a priority.");
        setFieldError("supportBody", "messageError", message.length < 10 ? "Describe the issue using at least 10 characters." : "");
        return subject.length >= 4 && category && priority && message.length >= 10;
    }

    byId("supportForm").addEventListener("submit", async function (event) {
        event.preventDefault();
        byId("supportMessage").hidden = true;
        if (!validateForm()) return;
        const submitButton = byId("submitRequestBtn");
        submitButton.disabled = true;
        try {
            const payload = {
                subject: byId("supportSubject").value.trim(),
                category: byId("supportCategory").value,
                priority: byId("supportPriority").value,
                message: byId("supportBody").value.trim()
            };
            const data = await readResponse(await fetch(API_URL, {
                method: "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(payload)
            }));
            await loadRequests();
            event.currentTarget.reset();
            ["supportSubject", "supportCategory", "supportPriority", "supportBody"].forEach(function (id) {
                byId(id).classList.remove("support-field-error");
            });
            ["subjectError", "categoryError", "priorityError", "messageError"].forEach(function (id) {
                byId(id).textContent = "";
            });
            byId("supportMessage").textContent = data.message || "Your support request has been submitted successfully.";
            byId("supportMessage").className = "manager-contact-message";
            byId("supportMessage").hidden = false;
            byId("supportMessage").scrollIntoView({ behavior: "smooth", block: "nearest" });
        } catch (error) {
            byId("supportMessage").textContent = "Unable to submit your support request. Please make sure the backend server is running.";
            byId("supportMessage").className = "manager-contact-message manager-contact-message--error";
            byId("supportMessage").hidden = false;
            console.error("Manager contact request submit error:", error);
        } finally {
            submitButton.disabled = false;
        }
    });

    ["supportSubject", "supportCategory", "supportPriority", "supportBody"].forEach(function (id) {
        byId(id).addEventListener("input", function () {
            if (this.classList.contains("support-field-error")) validateForm();
        });
    });

    setupIdentity();
    setupNavigation();
    loadRequests();
}());
