(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/employee/documents";
    const STORAGE_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", Manager: "manager-dashboard.html", HR: "hr-dashboard.html" };
    const SUMMARY_CARDS = [
        ["requiredDocuments", "Required Documents", "Mandatory onboarding files", "!", ""],
        ["submitted", "Submitted", "Files uploaded successfully", "↑", ""],
        ["pendingReview", "Pending Review", "Awaiting HR or Admin review", "…", "pending-review"],
        ["approved", "Approved", "Accepted documents", "✓", "approved"],
        ["rejected", "Rejected", "Files requiring replacement", "×", "rejected"],
        ["missing", "Missing", "Documents not yet uploaded", "○", "missing"]
    ];
    let documentsData = null;
    let visibleDocuments = [];
    let selectedFile = null;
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
    function identityHeaders(json) {
        const user = readUser() || {};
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
    function formatFileSize(bytes) {
        const size = Number(bytes);
        if (!Number.isFinite(size) || size < 0) return "Size unavailable";
        if (size < 1024) return size + " B";
        if (size < 1024 * 1024) return Math.round(size / 1024) + " KB";
        return (size / (1024 * 1024)).toFixed(size < 10 * 1024 * 1024 ? 1 : 0) + " MB";
    }
    function formatDate(value) {
        if (!value) return "Not uploaded";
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
    function renderCompletionProgress() {
        const summary = documentsData.summary;
        const total = Number(summary.totalRequirements || 0);
        const submitted = Number(summary.submitted || 0);
        const percent = total ? Math.round((submitted / total) * 100) : 0;
        const approvedRequired = documentsData.documents.filter(function (document) {
            return document.isRequired && document.status === "Approved";
        }).length;
        byId("completionPercent").textContent = percent + "%";
        byId("completionText").textContent = submitted + " of " + total + " documents submitted";
        byId("completionBar").style.width = percent + "%";
        byId("completionTrack").setAttribute("aria-valuenow", String(percent));
        byId("requiredProgress").textContent = approvedRequired + " of " + summary.requiredDocuments + " required documents approved";
    }
    function documentActions(document) {
        if (document.status === "Missing") {
            return '<button class="document-action document-action--upload" data-upload-requirement="' + document.requirementId + '" type="button">Upload</button>';
        }
        let actions = '<button class="document-action" data-view-document="' + document.documentId + '" data-mime="' + escapeHtml(document.mimeType || "") + '" type="button">View</button>';
        if (document.status === "Approved") {
            actions += '<button class="document-action" data-download-document="' + document.documentId + '" type="button">Download</button>';
        } else {
            actions += '<button class="document-action document-action--replace" data-upload-requirement="' + document.requirementId + '" type="button">Replace</button>' +
                '<button class="document-action document-action--delete" data-delete-document="' + document.documentId + '" type="button">Delete</button>';
        }
        return actions;
    }
    function renderDocumentChecklist() {
        const container = byId("documentChecklist");
        if (!documentsData.documents.length) {
            container.innerHTML = '<p class="empty-state">No document requirements are currently available.</p>';
            return;
        }
        if (!visibleDocuments.length) {
            container.innerHTML = '<p class="empty-state">No documents match your search.</p>';
            return;
        }
        container.innerHTML = visibleDocuments.map(function (document) {
            const uploaded = document.documentId !== null;
            const rejection = document.status === "Rejected"
                ? '<div class="rejection-reason"><strong>Rejection reason:</strong> ' +
                    escapeHtml(document.rejectionReason || "No rejection reason was provided.") + "</div>" : "";
            return '<article class="document-row document-row--' + slug(document.status) + '"><span class="document-icon">▤</span>' +
                '<div class="document-copy"><h3>' + escapeHtml(document.documentName) + '</h3><p>' + escapeHtml(document.description || "No description available.") +
                '</p><div class="document-meta">' + badge(document.isRequired ? "Required" : "Optional") + badge(document.status) +
                '<span class="badge badge--optional">' + escapeHtml(document.allowedExtensions) + '</span><span class="badge badge--optional">Max ' +
                escapeHtml(document.maxFileSizeMB) + ' MB</span></div></div><div class="document-file"><strong>' +
                escapeHtml(uploaded ? document.originalFileName : "No file uploaded") + '</strong><p>' +
                (uploaded ? escapeHtml(formatFileSize(document.fileSize) + " · Uploaded " + formatDate(document.uploadedAt)) : "Upload a file when ready.") +
                '</p></div><div class="document-actions">' + documentActions(document) + "</div>" + rejection + "</article>";
        }).join("");
    }
    function renderRecentUploads() {
        const uploads = documentsData.documents.filter(function (document) { return document.documentId !== null; })
            .sort(function (left, right) { return String(right.uploadedAt).localeCompare(String(left.uploadedAt)); }).slice(0, 5);
        if (!uploads.length) {
            byId("recentUploads").innerHTML = '<p class="empty-state">No documents have been uploaded yet.</p>';
            return;
        }
        byId("recentUploads").innerHTML = '<div class="recent-list">' + uploads.map(function (document) {
            return '<article class="recent-item"><h3>' + escapeHtml(document.documentName) + '</h3><p>' +
                escapeHtml(document.originalFileName + " · " + formatDate(document.uploadedAt)) +
                '</p><div class="recent-item__footer">' + badge(document.status) + '<button class="document-action" data-view-document="' +
                document.documentId + '" data-mime="' + escapeHtml(document.mimeType || "") + '" type="button">View</button></div></article>';
        }).join("") + "</div>";
    }
    function populateRequirementDropdown(preselectedId) {
        const eligible = documentsData.documents.filter(function (document) { return document.status !== "Approved"; });
        const select = byId("requirementSelect");
        select.innerHTML = '<option value="">Select a document type</option>' + eligible.map(function (document) {
            return '<option value="' + document.requirementId + '">' + escapeHtml(document.documentName) +
                (document.status === "Missing" ? "" : " — Replace " + document.status) + "</option>";
        }).join("");
        select.value = preselectedId && eligible.some(function (item) { return String(item.requirementId) === String(preselectedId); }) ? String(preselectedId) : "";
        updateRequirementInfo();
    }
    function selectedRequirement() {
        return documentsData && documentsData.documents.find(function (document) {
            return String(document.requirementId) === byId("requirementSelect").value;
        });
    }
    function updateRequirementInfo() {
        const requirement = selectedRequirement();
        byId("requirementInfo").textContent = requirement
            ? (requirement.isRequired ? "Required" : "Optional") + " · Allowed: " + requirement.allowedExtensions + " · Maximum size: " + requirement.maxFileSizeMB + " MB"
            : "Choose a document type to see its requirements.";
        validateSelectedFile(false);
    }
    function openUploadModal(requirementId) {
        populateRequirementDropdown(requirementId);
        selectedFile = null;
        byId("documentFile").value = "";
        byId("selectedFile").textContent = "No file selected.";
        byId("uploadError").textContent = "";
        byId("uploadSubmit").disabled = true;
        byId("uploadModal").hidden = false;
        document.body.classList.add("modal-open");
    }
    function closeUploadModal() {
        byId("uploadModal").hidden = true;
        document.body.classList.remove("modal-open");
        byId("uploadForm").reset();
        selectedFile = null;
    }
    function validateSelectedFile(showErrors) {
        const requirement = selectedRequirement();
        let error = "";
        if (!selectedFile) error = "Please select a file.";
        else if (!requirement) error = "Please select a document type.";
        else {
            const extension = "." + String(selectedFile.name).split(".").pop().toLowerCase();
            const allowed = String(requirement.allowedExtensions).toLowerCase().split(",").map(function (item) { return item.trim(); });
            if (!allowed.includes(extension)) error = "This file type is not allowed for the selected document.";
            else if (selectedFile.size > Number(requirement.maxFileSizeMB) * 1024 * 1024) error = "The selected file exceeds the maximum file size.";
        }
        byId("uploadError").textContent = showErrors ? error : "";
        byId("uploadSubmit").disabled = Boolean(error);
        return !error;
    }
    async function readJson(response) {
        let data = null;
        try { data = await response.json(); } catch (error) { data = null; }
        if (!response.ok) { const error = new Error((data && (data.message || data.error)) || "Request failed."); error.status = response.status; throw error; }
        return data;
    }
    async function uploadDocument(event) {
        event.preventDefault();
        if (!validateSelectedFile(true)) return;
        const requirement = selectedRequirement();
        const replacing = requirement.status !== "Missing";
        const submit = byId("uploadSubmit");
        submit.disabled = true;
        submit.textContent = "Uploading...";
        const formData = new FormData();
        formData.append("document", selectedFile);
        try {
            await readJson(await fetch(API_URL + "/" + requirement.requirementId + "/upload", { method: "POST", headers: identityHeaders(false), body: formData }));
            closeUploadModal();
            await loadDocuments(true);
            showSuccessMessage(replacing ? "Document replaced successfully and sent for review." : "Document uploaded successfully and sent for review.");
        } catch (error) {
            console.error("Document upload error:", error);
            byId("uploadError").textContent = error.message || "Unable to upload the selected document.";
            submit.disabled = false;
        } finally {
            submit.textContent = "Upload Document";
        }
    }
    async function viewDocument(documentId, mimeType, forceDownload) {
        const url = API_URL + "/" + encodeURIComponent(documentId) + "/download";
        try {
            const response = await fetch(url, { headers: identityHeaders(false) });
            if (!response.ok) { const error = new Error("Unable to open the selected document."); error.status = response.status; throw error; }
            const objectUrl = URL.createObjectURL(await response.blob());
            if (!forceDownload && (/^image\//.test(mimeType) || mimeType === "application/pdf")) window.open(objectUrl, "_blank", "noopener");
            else {
            const link = document.createElement("a");
                link.href = objectUrl; link.download = "document"; link.click();
            }
            setTimeout(function () { URL.revokeObjectURL(objectUrl); }, 60000);
        } catch (error) {
            showMessage(error.message || "Unable to open the selected document.", true);
        }
    }
    async function deleteDocument(documentId) {
        if (!window.confirm("Are you sure you want to remove this uploaded document?")) return;
        try {
            await readJson(await fetch(API_URL + "/" + encodeURIComponent(documentId), { method: "DELETE", headers: identityHeaders(false) }));
            await loadDocuments(true);
            showSuccessMessage("Document removed successfully.");
        } catch (error) {
            console.error("Document delete error:", error);
            showMessage(error.message || "Unable to remove the document.", true);
        }
    }
    function filterDocuments() {
        const query = byId("documentSearch").value.trim().toLowerCase();
        visibleDocuments = documentsData.documents.filter(function (document) {
            return !query || [document.documentName, document.description, document.originalFileName, document.status]
                .join(" ").toLowerCase().includes(query);
        });
        renderDocumentChecklist();
    }
    function showLoadingState() {
        renderSummary({});
        byId("documentChecklist").innerHTML = '<p class="empty-state">Loading your documents...</p>';
        byId("recentUploads").innerHTML = '<p class="empty-state">Loading your documents...</p>';
    }
    function showErrorState(error) {
        renderSummary({});
        document.querySelectorAll(".kpi-card__value").forEach(function (value) { value.textContent = "—"; });
        byId("documentChecklist").innerHTML = '<p class="empty-state">Your documents are currently unavailable.</p>';
        byId("recentUploads").innerHTML = '<p class="empty-state">Uploads are unavailable.</p>';
        showMessage(loadErrorMessage(error), true);
    }
    async function loadDocuments(silent) {
        if (!silent) showLoadingState();
        try {
            const data = await readJson(await fetch(API_URL, { headers: identityHeaders(false) }));
            if (!data.employee || !data.summary || !Array.isArray(data.documents)) throw new Error("Unexpected documents response.");
            documentsData = data;
            visibleDocuments = data.documents.slice();
            setIdentity(data.employee, readUser() || {});
            renderSummary(data.summary);
            renderCompletionProgress();
            renderDocumentChecklist();
            renderRecentUploads();
        } catch (error) {
            console.error("Documents load error:", error);
            showErrorState(error);
        }
    }
    function logout() { localStorage.removeItem(STORAGE_KEY); window.location.href = "login.html"; }
    function setupNavigation() {
        function setOpen(open) { document.body.classList.toggle("sidebar-open", open); byId("menuButton").setAttribute("aria-expanded", String(open)); }
        byId("menuButton").addEventListener("click", function () { setOpen(!document.body.classList.contains("sidebar-open")); });
        byId("sidebarBackdrop").addEventListener("click", function () { setOpen(false); });
        window.addEventListener("resize", function () { if (window.innerWidth > 820) setOpen(false); });
    }
    function initializeDocumentsPage() {
        const user = protectEmployeePage();
        if (!user) return;
        setIdentity(null, user);
        setupNavigation();
        byId("logoutButton").addEventListener("click", logout);
        byId("openUploadButton").addEventListener("click", function () { openUploadModal(); });
        byId("documentSearch").addEventListener("input", filterDocuments);
        byId("requirementSelect").addEventListener("change", updateRequirementInfo);
        byId("documentFile").addEventListener("change", function () {
            selectedFile = this.files && this.files[0] ? this.files[0] : null;
            byId("selectedFile").textContent = selectedFile ? selectedFile.name + " · " + formatFileSize(selectedFile.size) : "No file selected.";
            validateSelectedFile(true);
        });
        byId("uploadForm").addEventListener("submit", uploadDocument);
        document.addEventListener("click", function (event) {
            const upload = event.target.closest("[data-upload-requirement]");
            const view = event.target.closest("[data-view-document]");
            const download = event.target.closest("[data-download-document]");
            const remove = event.target.closest("[data-delete-document]");
            if (upload) openUploadModal(upload.dataset.uploadRequirement);
            else if (view) viewDocument(view.dataset.viewDocument, view.dataset.mime || "", false);
            else if (download) viewDocument(download.dataset.downloadDocument, "", true);
            else if (remove) deleteDocument(remove.dataset.deleteDocument);
            else if (event.target.closest("[data-close-upload]")) closeUploadModal();
        });
        document.addEventListener("keydown", function (event) { if (event.key === "Escape" && !byId("uploadModal").hidden) closeUploadModal(); });
        loadDocuments(false);
    }

    document.addEventListener("DOMContentLoaded", initializeDocumentsPage);
}());
