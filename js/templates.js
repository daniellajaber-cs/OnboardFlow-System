(function () {
    "use strict";

    const API_URL = "http://localhost:5000/api/templates";
    const USER_KEY = "onboardflowUser";
    const ROLE_PAGES = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };
    const ROLE_LABELS = { Admin: "Admin Portal", HR: "HR Admin", Manager: "Manager Portal", Employee: "Employee Portal" };
    const byId = function (id) { return document.getElementById(id); };
    let templates = [];
    let employees = [];
    let selectedTemplateId = null;
    let selectedTemplate = null;

    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();
        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";
        return "";
    }

    function storedUser() {
        try { return JSON.parse(localStorage.getItem(USER_KEY)); }
        catch (error) { localStorage.removeItem(USER_KEY); return null; }
    }

    const user = storedUser();
    if (!user) {
        window.location.replace("login.html");
        return;
    }
    if (normalizeRole(user.role) === "Manager") {
        window.location.replace("manager-dashboard.html");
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
        localStorage.removeItem(USER_KEY);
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

    function showMessage(message, type) {
        const element = byId("templateMessage");
        element.textContent = message || "";
        element.className = "template-message" + (type === "error" ? " template-message--error" : "");
        element.hidden = !message;
    }

    async function readResponse(response) {
        let data;
        try { data = await response.json(); }
        catch (error) { data = null; }
        if (!response.ok) throw new Error((data && data.error) || "The server returned status " + response.status + ".");
        return data;
    }

    function formatDate(value) {
        const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!match) return "Not saved";
        const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
        return new Intl.DateTimeFormat("en", { month: "short", day: "2-digit", year: "numeric" }).format(date);
    }

    function filteredTemplates() {
        const query = byId("templateSearch").value.trim().toLowerCase();
        const category = byId("categoryFilter").value;
        const status = byId("templateStatusFilter").value;
        const department = byId("templateDepartmentFilter").value;
        return templates.filter(function (template) {
            const haystack = [template.TemplateName, template.Description, template.Category, template.Department].join(" ").toLowerCase();
            return (!query || haystack.includes(query)) &&
                (!category || template.Category === category) &&
                (!status || template.Status === status) &&
                (!department || template.Department === department);
        });
    }

    function updateFilters() {
        function fill(id, values, label) {
            const select = byId(id);
            const selected = select.value;
            const unique = Array.from(new Set(values.filter(Boolean))).sort();
            select.innerHTML = '<option value="">All ' + label + "</option>" + unique.map(function (value) {
                return '<option value="' + escapeHtml(value) + '">' + escapeHtml(value) + "</option>";
            }).join("");
            if (unique.indexOf(selected) !== -1) select.value = selected;
        }
        fill("categoryFilter", templates.map(function (item) { return item.Category; }), "categories");
        fill("templateDepartmentFilter", templates.map(function (item) { return item.Department; }), "departments");
    }

    function updateKpis() {
        byId("totalTemplates").textContent = templates.length;
        byId("activeTemplates").textContent = templates.filter(function (item) { return item.Status === "Active"; }).length;
        byId("draftTemplates").textContent = templates.filter(function (item) { return item.Status === "Draft"; }).length;
        const templateNames = new Set(templates.map(function (item) { return item.TemplateName; }));
        const assigned = employees.filter(function (employee) {
            const templateName = employee.Template !== undefined ? employee.Template : employee.template;
            return templateNames.has(templateName);
        }).length;
        byId("assignedWorkflows").textContent = assigned;
    }

    function statusClass(status) {
        const value = String(status || "Archived").toLowerCase();
        return value === "active" ? "active" : value === "draft" ? "draft" : "archived";
    }

    function cardHtml(template) {
        return '<article class="template-card"><div class="template-card__heading"><h3>' + escapeHtml(template.TemplateName) +
            '</h3><span class="template-status template-status--' + statusClass(template.Status) + '">' + escapeHtml(template.Status) +
            '</span></div><p class="template-card__description">' + escapeHtml(template.Description || "No description provided.") +
            '</p><div class="template-meta"><span>' + escapeHtml(template.Department) + "</span><span>" + Number(template.StepCount || 0) +
            " Steps</span><span>" + Number(template.DurationDays) + ' Days</span></div><div class="template-card__actions"><button class="template-secondary" type="button" data-edit-template="' +
            template.Id + '">Edit</button><button class="template-primary" type="button" data-assign-template="' + template.Id +
            '">Assign</button></div><button class="template-delete-link" type="button" data-delete-template="' + template.Id + '">Delete template</button></article>';
    }

    function renderCards(visible) {
        byId("templateCardGrid").innerHTML = visible.length ? visible.map(cardHtml).join("") :
            '<div class="template-empty">No templates match the current search and filters.</div>';
    }

    function renderTable(visible) {
        byId("templatesSummary").textContent = "Showing " + visible.length + " of " + templates.length + " database templates";
        if (!visible.length) {
            byId("templatesTableBody").innerHTML = '<tr><td colspan="8" class="template-empty">No template records found.</td></tr>';
            return;
        }
        byId("templatesTableBody").innerHTML = visible.map(function (template) {
            return "<tr><td>" + escapeHtml(template.TemplateName) + "</td><td>" + escapeHtml(template.Category) + "</td><td>" +
                escapeHtml(template.Department) + "</td><td>" + Number(template.StepCount || 0) + "</td><td>" + Number(template.DurationDays) +
                ' days</td><td><span class="template-status template-status--' + statusClass(template.Status) + '">' +
                escapeHtml(template.Status) + "</span></td><td>" + escapeHtml(formatDate(template.UpdatedAt)) +
                '</td><td><div class="table-template-actions"><button type="button" data-edit-template="' + template.Id +
                '">Edit</button><button type="button" data-assign-template="' + template.Id +
                '">Assign</button><button class="table-delete-template" type="button" data-delete-template="' + template.Id + '">Delete</button></div></td></tr>';
        }).join("");
    }

    function renderTemplates() {
        const visible = filteredTemplates();
        updateKpis();
        renderCards(visible);
        renderTable(visible);
    }

    async function loadTemplates(options) {
        try {
            const responses = await Promise.all([
                readResponse(await fetch(API_URL, { headers: { Accept: "application/json" } })),
                readResponse(await fetch("http://localhost:5000/api/employees", { headers: { Accept: "application/json" } }))
            ]);
            if (!Array.isArray(responses[0]) || !Array.isArray(responses[1])) throw new Error("The API returned an unexpected response.");
            templates = responses[0];
            employees = responses[1];
            updateFilters();
            renderTemplates();
            if (!templates.length) {
                newTemplate(false);
                showMessage("No templates exist yet. Create your first reusable onboarding template.", "success");
            } else if (options && options.selectId) {
                await selectTemplate(options.selectId, false);
            } else if (selectedTemplateId && templates.some(function (item) { return String(item.Id) === String(selectedTemplateId); })) {
                await selectTemplate(selectedTemplateId, false);
            } else {
                await selectTemplate(templates[0].Id, false);
            }
        } catch (error) {
            templates = [];
            employees = [];
            updateKpis();
            byId("templateCardGrid").innerHTML = '<div class="template-empty">Unable to load templates. Make sure the backend server is running.</div>';
            byId("templatesTableBody").innerHTML = '<tr><td colspan="8" class="template-empty">Template data is currently unavailable.</td></tr>';
            byId("templatesSummary").textContent = "Database unavailable";
            showMessage("Could not connect to the templates service on localhost:5000.", "error");
            console.error("Load templates error:", error);
        }
    }

    function renderSteps() {
        const steps = selectedTemplate && Array.isArray(selectedTemplate.steps) ? selectedTemplate.steps : [];
        if (!steps.length) {
            byId("templateStepList").innerHTML = '<li class="steps-empty">No steps yet. Add the first action to this template.</li>';
            return;
        }
        byId("templateStepList").innerHTML = steps.map(function (step, index) {
            return '<li class="template-step"><span class="step-number">' + (index + 1) + '</span><span class="step-copy"><strong>' +
                escapeHtml(step.StepTitle) + "</strong><small>Step " + Number(step.StepOrder) + '</small></span><span class="step-badges"><span>' +
                escapeHtml(step.ResponsibleDepartment) + "</span>" + (Number(step.IsRequired) ? '<span class="required-badge">Required</span>' : "") +
                '</span><span class="step-actions"><button type="button" data-edit-step="' + step.Id +
                '" aria-label="Edit step">✎</button><button class="delete-step" type="button" data-delete-step="' + step.Id +
                '" aria-label="Delete step">×</button></span></li>';
        }).join("");
    }

    function ensureSelectOption(select, value) {
        if (!Array.from(select.options).some(function (option) { return option.value === value; })) {
            select.add(new Option(value, value));
        }
        select.value = value;
    }

    function populateBuilder(template) {
        byId("builderName").value = template.TemplateName || "";
        byId("builderDescription").value = template.Description || "";
        ensureSelectOption(byId("builderCategory"), template.Category);
        ensureSelectOption(byId("builderDepartment"), template.Department);
        byId("builderDuration").value = template.DurationDays || 14;
        const status = template.Status === "Draft" ? "Draft" : "Active";
        document.querySelectorAll('[name="builderStatus"]').forEach(function (radio) { radio.checked = radio.value === status; });
        byId("builderMode").textContent = "Editing database template";
        renderSteps();
    }

    async function selectTemplate(id, shouldScroll) {
        try {
            selectedTemplate = await readResponse(await fetch(API_URL + "/" + id, { headers: { Accept: "application/json" } }));
            selectedTemplateId = selectedTemplate.Id;
            populateBuilder(selectedTemplate);
            if (shouldScroll) byId("builderCard").scrollIntoView({ behavior: "smooth", block: "start" });
        } catch (error) {
            showMessage("The selected template could not be loaded. " + error.message, "error");
        }
    }

    function newTemplate(shouldScroll) {
        selectedTemplateId = null;
        selectedTemplate = { steps: [] };
        byId("templateDetails").reset();
        byId("builderName").value = "";
        byId("builderDescription").value = "";
        byId("builderDuration").value = 14;
        document.querySelector('[name="builderStatus"][value="Draft"]').checked = true;
        byId("builderMode").textContent = "New database template";
        renderSteps();
        if (shouldScroll !== false) {
            byId("builderCard").scrollIntoView({ behavior: "smooth", block: "start" });
            byId("builderName").focus({ preventScroll: true });
        }
    }

    function templatePayload() {
        return {
            templateName: byId("builderName").value.trim(),
            category: byId("builderCategory").value,
            department: byId("builderDepartment").value,
            durationDays: Number(byId("builderDuration").value),
            status: document.querySelector('[name="builderStatus"]:checked').value,
            description: byId("builderDescription").value.trim()
        };
    }

    async function saveTemplate() {
        const payload = templatePayload();
        if (!payload.templateName || !payload.category || !payload.department || !payload.durationDays || !payload.status) {
            showMessage("Complete all required template details before saving.", "error");
            return null;
        }
        try {
            const data = await readResponse(await fetch(selectedTemplateId ? API_URL + "/" + selectedTemplateId : API_URL, {
                method: selectedTemplateId ? "PUT" : "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(payload)
            }));
            const savedId = selectedTemplateId || data.template.Id;
            await loadTemplates({ selectId: savedId });
            showMessage(selectedTemplateId ? "Template updated successfully." : "Template created successfully.", "success");
            return savedId;
        } catch (error) {
            showMessage("The template could not be saved. " + error.message, "error");
            return null;
        }
    }

    async function deleteTemplate(id) {
        const template = templates.find(function (item) { return String(item.Id) === String(id); });
        if (!window.confirm('Delete "' + (template ? template.TemplateName : "this template") + '" and all of its steps?')) return;
        try {
            await readResponse(await fetch(API_URL + "/" + id, { method: "DELETE", headers: { Accept: "application/json" } }));
            if (String(selectedTemplateId) === String(id)) {
                selectedTemplateId = null;
                selectedTemplate = null;
            }
            await loadTemplates();
            showMessage("Template and related steps deleted successfully.", "success");
        } catch (error) {
            showMessage("The template could not be deleted. " + error.message, "error");
        }
    }

    function openStepModal(step) {
        if (!selectedTemplateId) {
            showMessage("Save the template before adding steps.", "error");
            return;
        }
        byId("stepForm").reset();
        byId("stepIndex").value = step ? step.Id : "";
        byId("stepFormTitle").textContent = step ? "Edit Step" : "Add Step";
        if (step) {
            byId("stepTitle").value = step.StepTitle;
            ensureSelectOption(byId("stepDepartment"), step.ResponsibleDepartment);
            byId("stepRequired").checked = Boolean(Number(step.IsRequired));
        }
        byId("stepModal").hidden = false;
        document.body.classList.add("step-modal-open");
        byId("stepTitle").focus();
    }

    function closeStepModal() {
        byId("stepModal").hidden = true;
        document.body.classList.remove("step-modal-open");
    }

    async function saveStep(event) {
        event.preventDefault();
        const stepId = byId("stepIndex").value;
        const currentSteps = selectedTemplate && selectedTemplate.steps ? selectedTemplate.steps : [];
        const existing = currentSteps.find(function (step) { return String(step.Id) === String(stepId); });
        const payload = {
            stepTitle: byId("stepTitle").value.trim(),
            responsibleDepartment: byId("stepDepartment").value,
            isRequired: byId("stepRequired").checked,
            stepOrder: existing ? Number(existing.StepOrder) : currentSteps.length + 1
        };
        if (!payload.stepTitle) return;
        try {
            await readResponse(await fetch(stepId ? "http://localhost:5000/api/template-steps/" + stepId : API_URL + "/" + selectedTemplateId + "/steps", {
                method: stepId ? "PUT" : "POST",
                headers: { "Content-Type": "application/json", Accept: "application/json" },
                body: JSON.stringify(payload)
            }));
            closeStepModal();
            await loadTemplates({ selectId: selectedTemplateId });
            showMessage(stepId ? "Template step updated." : "Template step added.", "success");
        } catch (error) {
            showMessage("The template step could not be saved. " + error.message, "error");
        }
    }

    async function deleteStep(id) {
        if (!window.confirm("Delete this template step?")) return;
        try {
            await readResponse(await fetch("http://localhost:5000/api/template-steps/" + id, { method: "DELETE", headers: { Accept: "application/json" } }));
            await loadTemplates({ selectId: selectedTemplateId });
            showMessage("Template step deleted.", "success");
        } catch (error) {
            showMessage("The template step could not be deleted. " + error.message, "error");
        }
    }

    function handleTemplateAction(event) {
        const edit = event.target.closest("[data-edit-template]");
        const assign = event.target.closest("[data-assign-template]");
        const remove = event.target.closest("[data-delete-template]");
        if (edit) selectTemplate(edit.dataset.editTemplate, true);
        if (assign) {
            sessionStorage.setItem("onboardflowSelectedTemplateId", assign.dataset.assignTemplate);
            window.location.href = "workflows.html";
        }
        if (remove) deleteTemplate(remove.dataset.deleteTemplate);
    }

    ["templateSearch", "categoryFilter", "templateStatusFilter", "templateDepartmentFilter"].forEach(function (id) {
        byId(id).addEventListener(id === "templateSearch" ? "input" : "change", renderTemplates);
    });
    byId("clearTemplateFilters").addEventListener("click", function () {
        byId("templateSearch").value = "";
        byId("categoryFilter").value = "";
        byId("templateStatusFilter").value = "";
        byId("templateDepartmentFilter").value = "";
        renderTemplates();
    });
    byId("templateCardGrid").addEventListener("click", handleTemplateAction);
    byId("templatesTableBody").addEventListener("click", handleTemplateAction);
    byId("createTemplateBtn").addEventListener("click", function () { newTemplate(true); });
    byId("saveChangesBtn").addEventListener("click", saveTemplate);
    byId("templateDetails").addEventListener("submit", function (event) { event.preventDefault(); saveTemplate(); });
    byId("addStepBtn").addEventListener("click", function () { openStepModal(null); });
    byId("templateStepList").addEventListener("click", function (event) {
        const edit = event.target.closest("[data-edit-step]");
        const remove = event.target.closest("[data-delete-step]");
        if (edit && selectedTemplate) {
            const step = selectedTemplate.steps.find(function (item) { return String(item.Id) === edit.dataset.editStep; });
            if (step) openStepModal(step);
        }
        if (remove) deleteStep(remove.dataset.deleteStep);
    });
    document.querySelectorAll("[data-close-step]").forEach(function (button) { button.addEventListener("click", closeStepModal); });
    byId("stepForm").addEventListener("submit", saveStep);
    document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && !byId("stepModal").hidden) closeStepModal();
    });

    setupIdentity();
    setupNavigation();
    loadTemplates();
}());
