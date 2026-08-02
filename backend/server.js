
// OnboardFlow Backend API
// Week 5 - Full Stack Project


// Import Express, CORS, and Database
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("./database.js");

// Create Express app
const app = express();

// Choose port number
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

const uploadsDirectory = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDirectory)) fs.mkdirSync(uploadsDirectory, { recursive: true });

const allowedMimeTypes = new Set([
    "application/pdf",
    "image/png",
    "image/jpeg",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
]);
const allowedUploadExtensions = new Set([".pdf", ".png", ".jpg", ".jpeg", ".doc", ".docx"]);
const uploadStorage = multer.diskStorage({
    destination: function (req, file, callback) { callback(null, uploadsDirectory); },
    filename: function (req, file, callback) {
        const extension = path.extname(file.originalname || "").toLowerCase();
        const randomValue = Math.floor(100000 + Math.random() * 900000);
        callback(null, "employee-" + req.employee.id + "-requirement-" +
            String(req.params.requirementId).replace(/\D/g, "") + "-" + Date.now() + "-" + randomValue + extension);
    }
});
const uploadDocumentFile = multer({
    storage: uploadStorage,
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: function (req, file, callback) {
        const extension = path.extname(file.originalname || "").toLowerCase();
        if (!allowedUploadExtensions.has(extension) || !allowedMimeTypes.has(file.mimetype)) {
            const error = new Error("Unsupported file type.");
            error.code = "UNSUPPORTED_FILE_TYPE";
            return callback(error);
        }
        callback(null, true);
    }
});

function findMayaEmployee(req, res, next) {
    const sql = `
        SELECT Id AS id, FullName AS fullName, Email AS email, Position AS position,
               Department AS department, Manager AS manager
        FROM Employees
        WHERE Email = ? OR FullName = ?
        ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id
        LIMIT 1
    `;
    db.get(sql, ["employee@onboardflow.com", "Maya Hassan", "employee@onboardflow.com"], function (error, employee) {
        if (error) {
            console.error("Employee document profile error:", error.message);
            return res.status(500).json({ message: "Unable to process employee documents." });
        }
        if (!employee) return res.status(404).json({ message: "Employee profile not found." });
        req.employee = employee;
        next();
    });
}

function removeUploadedFile(filePath) {
    if (!filePath) return;
    const resolvedPath = path.resolve(filePath);
    const uploadsRoot = path.resolve(uploadsDirectory) + path.sep;
    if (!resolvedPath.startsWith(uploadsRoot)) return;
    try {
        if (fs.existsSync(resolvedPath)) fs.unlinkSync(resolvedPath);
    } catch (error) {
        console.error("Uploaded file cleanup error:", error.message);
    }
}

function runDocumentUpload(req, res, next) {
    uploadDocumentFile.single("document")(req, res, function (error) {
        if (!error) return next();
        if (req.file) removeUploadedFile(req.file.path);
        if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
            return res.status(400).json({ message: "The selected file exceeds the allowed size." });
        }
        if (error.code === "UNSUPPORTED_FILE_TYPE") {
            return res.status(400).json({ message: "Unsupported file type." });
        }
        console.error("Document upload middleware error:", error.message);
        return res.status(400).json({ message: "Unable to upload the selected document." });
    });
}


// Home Route


app.get("/", function (req, res) {
    res.json({
        message: "Welcome to OnboardFlow Backend API"
    });
});

// Authentication Routes


// Login user
app.post("/api/auth/login", function (req, res) {
    const email = req.body.email;
    const password = req.body.password;

    if (!email || !password) {
        return res.status(400).json({
            error: "Email and password are required."
        });
    }

    const sql = "SELECT * FROM Users WHERE Email = ? AND Password = ?";

    db.get(sql, [email, password], function (error, user) {
        if (error) {
            console.error("Login error:", error.message);

            return res.status(500).json({
                error: "Login failed due to server error."
            });
        }

        if (!user) {
            return res.status(401).json({
                error: "Invalid email or password."
            });
        }

        res.json({
            message: "Login successful.",
            user: {
                id: user.Id,
                fullName: user.FullName,
                email: user.Email,
                role: user.Role
            }
        });
    });
});

// Dashboard Summary Route - Real SQLite Data


app.get("/api/dashboard", function (req, res) {
    const summarySql = `
        SELECT
            COUNT(*) AS totalEmployees,
            COALESCE(SUM(CASE WHEN Status = 'In Progress' THEN 1 ELSE 0 END), 0) AS activeOnboardings,
            COALESCE(SUM(CASE WHEN Status = 'Completed' THEN 1 ELSE 0 END), 0) AS completedOnboardings,
            COALESCE(SUM(CASE WHEN Status = 'Not Started' THEN 1 ELSE 0 END), 0) AS notStartedOnboardings
        FROM Employees
    `;

    const employeesSql = `
        SELECT
            Id,
            FullName,
            Email,
            Position,
            Department,
            StartDate,
            Status
        FROM Employees
        ORDER BY Id DESC
    `;

    db.get(summarySql, [], function (summaryError, summaryRow) {
        if (summaryError) {
            console.error("Dashboard summary error:", summaryError.message);

            return res.status(500).json({
                error: "Failed to fetch dashboard summary."
            });
        }

        db.all(employeesSql, [], function (employeesError, employeesRows) {
            if (employeesError) {
                console.error("Dashboard employees error:", employeesError.message);

                return res.status(500).json({
                    error: "Failed to fetch dashboard employees."
                });
            }

            const taskSummarySql = `
                SELECT
                    COALESCE(SUM(CASE WHEN Status = 'Pending' THEN 1 ELSE 0 END), 0) AS pendingTasks,
                    COALESCE(SUM(CASE WHEN Status = 'In Progress' THEN 1 ELSE 0 END), 0) AS inProgressTasks,
                    COALESCE(SUM(CASE WHEN Status = 'Completed' THEN 1 ELSE 0 END), 0) AS completedTasks
                FROM Tasks
            `;

            db.get(taskSummarySql, [], function (taskError, taskRow) {
                if (taskError) {
                    console.error("Dashboard tasks summary error:", taskError.message);
                    return res.status(500).json({ error: "Failed to fetch dashboard task summary." });
                }

                const templateStatsSql = `
                    SELECT
                        COUNT(*) AS totalTemplates,
                        COALESCE(SUM(CASE WHEN Status = 'Active' THEN 1 ELSE 0 END), 0) AS activeTemplates,
                        COALESCE(SUM(CASE WHEN Status = 'Draft' THEN 1 ELSE 0 END), 0) AS draftTemplates
                    FROM Templates
                `;
                db.get(templateStatsSql, [], function (templateError, templateRow) {
                    if (templateError) {
                        console.error("Dashboard template stats error:", templateError.message);
                        return res.status(500).json({ error: "Failed to fetch dashboard template summary." });
                    }
                    res.json({
                        summary: {
                            totalEmployees: summaryRow.totalEmployees || 0,
                            activeOnboardings: summaryRow.activeOnboardings || 0,
                            completedOnboardings: summaryRow.completedOnboardings || 0,
                            notStartedOnboardings: summaryRow.notStartedOnboardings || 0,
                            pendingTasks: taskRow.pendingTasks || 0,
                            inProgressTasks: taskRow.inProgressTasks || 0,
                            completedTasks: taskRow.completedTasks || 0
                        },
                        templateStats: {
                            totalTemplates: templateRow.totalTemplates || 0,
                            activeTemplates: templateRow.activeTemplates || 0,
                            draftTemplates: templateRow.draftTemplates || 0
                        },
                        upcomingStartDates: employeesRows.slice(0, 5),
                        onboardingProgress: employeesRows.slice(0, 6),
                        recentEmployees: employeesRows.slice(0, 5)
                    });
                });
            });
        });
    });
});

// Employee Portal dashboard - scoped to the demo employee account only.
app.get("/api/employee/dashboard", function (req, res) {
    const employeeEmail = "employee@onboardflow.com";
    const employeeName = "Maya Hassan";
    const employeeSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Position AS position,
            Department AS department,
            Manager AS manager,
            StartDate AS startDate,
            WorkEmail AS workEmail,
            Role AS role,
            Template AS template,
            Status AS status,
            CASE
                WHEN Status = 'Completed' THEN 100
                WHEN Status = 'In Progress' THEN 60
                WHEN Status = 'Not Started' THEN 0
                ELSE 25
            END AS progress
        FROM Employees
        WHERE Email = ? OR FullName = ?
        ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail, employeeName, employeeEmail], function (employeeError, employee) {
        if (employeeError) {
            console.error("Employee dashboard profile error:", employeeError.message);
            return res.status(500).json({ message: "Unable to load the employee dashboard." });
        }
        if (!employee) {
            return res.status(404).json({ message: "Employee profile not found." });
        }

        const tasksSql = `
            SELECT
                Id AS id,
                Title AS title,
                Department AS department,
                Priority AS priority,
                DueDate AS dueDate,
                Status AS status
            FROM Tasks
            WHERE EmployeeId = ? OR EmployeeName = ?
            ORDER BY
                CASE Status
                    WHEN 'In Progress' THEN 0
                    WHEN 'Pending' THEN 1
                    WHEN 'Completed' THEN 2
                    ELSE 3
                END,
                DueDate ASC,
                Id ASC
        `;

        db.all(tasksSql, [employee.id, employee.fullName], function (tasksError, tasks) {
            if (tasksError) {
                console.error("Employee dashboard tasks error:", tasksError.message);
                return res.status(500).json({ message: "Unable to load the employee dashboard." });
            }

            const today = new Date();
            const startDate = new Date(employee.startDate + "T00:00:00");
            const millisecondsPerDay = 24 * 60 * 60 * 1000;
            const daysUntilStart = Number.isNaN(startDate.getTime())
                ? 0
                : Math.max(0, Math.ceil((startDate.getTime() - today.getTime()) / millisecondsPerDay));
            const statusCount = function (status) {
                return tasks.filter(function (task) { return task.status === status; }).length;
            };
            const timelineDefinitions = [
                { title: "Documents Submitted", keywords: ["document"] },
                { title: "Account Setup", keywords: ["email", "account", "access"] },
                { title: "Equipment Assignment", keywords: ["equipment", "laptop", "device"] },
                { title: "Manager Introduction", keywords: ["manager", "meeting", "introduction"] },
                { title: "Policy Review", keywords: ["policy"] }
            ];
            const timeline = timelineDefinitions.map(function (step) {
                const matchingTasks = tasks.filter(function (task) {
                    const title = String(task.title || "").toLowerCase();
                    return step.keywords.some(function (keyword) { return title.includes(keyword); });
                });
                let status = "Pending";
                if (matchingTasks.length && matchingTasks.every(function (task) { return task.status === "Completed"; })) {
                    status = "Completed";
                } else if (matchingTasks.some(function (task) { return task.status === "In Progress"; })) {
                    status = "In Progress";
                }
                return { title: step.title, status: status };
            });

            if (!timeline.some(function (step) { return step.status === "In Progress"; })) {
                const currentStep = timeline.find(function (step) { return step.status === "Pending"; });
                if (currentStep && employee.status === "In Progress") currentStep.status = "In Progress";
            }

            res.json({
                employee: employee,
                summary: {
                    myProgress: employee.progress,
                    pendingTasks: statusCount("Pending"),
                    inProgressTasks: statusCount("In Progress"),
                    completedTasks: statusCount("Completed"),
                    daysUntilStart: daysUntilStart
                },
                tasks: tasks,
                timeline: timeline
            });
        });
    });
});

// Detailed Employee Portal onboarding journey for the demo employee only.
app.get("/api/employee/onboarding", function (req, res) {
    const employeeEmail = "employee@onboardflow.com";
    const employeeName = "Maya Hassan";
    const employeeSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Position AS position,
            Department AS department,
            Manager AS manager,
            StartDate AS startDate,
            WorkEmail AS workEmail,
            Role AS role,
            Template AS template,
            Status AS status
        FROM Employees
        WHERE Email = ? OR FullName = ?
        ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail, employeeName, employeeEmail], function (employeeError, employee) {
        if (employeeError) {
            console.error("Employee onboarding profile error:", employeeError.message);
            return res.status(500).json({ message: "Unable to load the employee onboarding details." });
        }
        if (!employee) {
            return res.status(404).json({ message: "Employee onboarding profile not found." });
        }

        const tasksSql = `
            SELECT
                Id AS id,
                Title AS title,
                Department AS department,
                Priority AS priority,
                DueDate AS dueDate,
                Status AS status
            FROM Tasks
            WHERE EmployeeId = ? OR EmployeeName = ?
            ORDER BY DueDate ASC, Id ASC
        `;
        db.all(tasksSql, [employee.id, employee.fullName], function (tasksError, tasks) {
            if (tasksError) {
                console.error("Employee onboarding tasks error:", tasksError.message);
                return res.status(500).json({ message: "Unable to load the employee onboarding details." });
            }

            const templateSql = `
                SELECT
                    Id AS id,
                    TemplateName AS templateName,
                    Category AS category,
                    Department AS department,
                    DurationDays AS durationDays,
                    Description AS description
                FROM Templates
                WHERE TemplateName = ?
                ORDER BY Id
                LIMIT 1
            `;
            db.get(templateSql, [employee.template], function (templateError, template) {
                if (templateError) {
                    console.error("Employee onboarding template error:", templateError.message);
                    return res.status(500).json({ message: "Unable to load the employee onboarding details." });
                }

                function sendOnboardingResponse(templateSteps) {
                    const normalizedTasks = tasks.map(function (task) {
                        return Object.assign({}, task, {
                            normalizedTitle: String(task.title || "").trim().toLowerCase()
                        });
                    });
                    const steps = templateSteps.map(function (step) {
                        const normalizedStepTitle = String(step.stepTitle || "").trim().toLowerCase();
                        const matchingTask = normalizedTasks.find(function (task) {
                            return task.normalizedTitle === normalizedStepTitle;
                        });
                        return Object.assign({}, step, {
                            status: matchingTask ? matchingTask.status : "Pending"
                        });
                    });
                    const completedTasks = tasks.filter(function (task) { return task.status === "Completed"; }).length;
                    let progress = 25;
                    if (employee.status === "Completed") {
                        progress = 100;
                    } else if (employee.status === "In Progress") {
                        progress = tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 60;
                    } else if (employee.status === "Not Started") {
                        progress = 0;
                    }
                    employee.progress = progress;

                    const completedSteps = steps.filter(function (step) { return step.status === "Completed"; }).length;
                    res.json({
                        employee: employee,
                        template: template || null,
                        steps: steps,
                        tasks: tasks,
                        summary: {
                            totalSteps: steps.length,
                            completedSteps: completedSteps,
                            pendingSteps: Math.max(0, steps.length - completedSteps),
                            progress: progress
                        }
                    });
                }

                if (!template) {
                    sendOnboardingResponse([]);
                    return;
                }

                const stepsSql = `
                    SELECT
                        Id AS id,
                        StepTitle AS stepTitle,
                        ResponsibleDepartment AS responsibleDepartment,
                        IsRequired AS isRequired,
                        StepOrder AS stepOrder
                    FROM TemplateSteps
                    WHERE TemplateId = ?
                    ORDER BY StepOrder ASC, Id ASC
                `;
                db.all(stepsSql, [template.id], function (stepsError, templateSteps) {
                    if (stepsError) {
                        console.error("Employee onboarding steps error:", stepsError.message);
                        return res.status(500).json({ message: "Unable to load the employee onboarding details." });
                    }
                    sendOnboardingResponse(templateSteps);
                });
            });
        });
    });
});

app.get("/api/employee/documents", findMayaEmployee, function (req, res) {
    const sql = `
        SELECT
            requirements.Id AS requirementId,
            documents.Id AS documentId,
            requirements.DocumentName AS documentName,
            requirements.Description AS description,
            requirements.IsRequired AS isRequired,
            requirements.AllowedExtensions AS allowedExtensions,
            requirements.MaxFileSizeMB AS maxFileSizeMB,
            requirements.DisplayOrder AS displayOrder,
            documents.OriginalFileName AS originalFileName,
            documents.MimeType AS mimeType,
            documents.FileSize AS fileSize,
            CASE WHEN documents.Id IS NULL THEN 'Missing' ELSE documents.Status END AS status,
            documents.RejectionReason AS rejectionReason,
            documents.UploadedAt AS uploadedAt,
            documents.UpdatedAt AS updatedAt
        FROM DocumentRequirements AS requirements
        LEFT JOIN EmployeeDocuments AS documents
            ON documents.RequirementId = requirements.Id AND documents.EmployeeId = ?
        WHERE requirements.IsActive = 1
        ORDER BY requirements.DisplayOrder ASC, requirements.Id ASC
    `;
    db.all(sql, [req.employee.id], function (error, rows) {
        if (error) {
            console.error("Employee documents fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load your documents." });
        }
        const documents = rows.map(function (row) {
            return Object.assign({}, row, { isRequired: Boolean(row.isRequired) });
        });
        res.json({
            employee: req.employee,
            summary: {
                totalRequirements: documents.length,
                requiredDocuments: documents.filter(function (item) { return item.isRequired; }).length,
                submitted: documents.filter(function (item) { return item.documentId !== null; }).length,
                pendingReview: documents.filter(function (item) { return item.status === "Pending Review"; }).length,
                approved: documents.filter(function (item) { return item.status === "Approved"; }).length,
                rejected: documents.filter(function (item) { return item.status === "Rejected"; }).length,
                missing: documents.filter(function (item) { return item.status === "Missing"; }).length
            },
            documents: documents
        });
    });
});

app.post("/api/employee/documents/:requirementId/upload", findMayaEmployee, runDocumentUpload, function (req, res) {
    const requirementId = Number(req.params.requirementId);
    if (!req.file) return res.status(400).json({ message: "Please select a document to upload." });
    if (!Number.isInteger(requirementId) || requirementId < 1) {
        removeUploadedFile(req.file.path);
        return res.status(404).json({ message: "Document requirement not found." });
    }

    db.get(
        `SELECT Id, DocumentName, AllowedExtensions, MaxFileSizeMB
         FROM DocumentRequirements WHERE Id = ? AND IsActive = 1`,
        [requirementId],
        function (requirementError, requirement) {
            if (requirementError) {
                removeUploadedFile(req.file.path);
                console.error("Document requirement lookup error:", requirementError.message);
                return res.status(500).json({ message: "Unable to upload the selected document." });
            }
            if (!requirement) {
                removeUploadedFile(req.file.path);
                return res.status(404).json({ message: "Document requirement not found." });
            }
            const fileExtension = path.extname(req.file.originalname || "").toLowerCase();
            const requirementExtensions = String(requirement.AllowedExtensions).toLowerCase().split(",").map(function (value) { return value.trim(); });
            if (!requirementExtensions.includes(fileExtension)) {
                removeUploadedFile(req.file.path);
                return res.status(400).json({ message: "Unsupported file type." });
            }
            if (req.file.size > Number(requirement.MaxFileSizeMB) * 1024 * 1024) {
                removeUploadedFile(req.file.path);
                return res.status(400).json({ message: "The selected file exceeds the allowed size." });
            }

            db.get(
                "SELECT Id, Status, FilePath FROM EmployeeDocuments WHERE EmployeeId = ? AND RequirementId = ?",
                [req.employee.id, requirementId],
                function (existingError, existing) {
                    if (existingError) {
                        removeUploadedFile(req.file.path);
                        return res.status(500).json({ message: "Unable to upload the selected document." });
                    }
                    if (existing && existing.Status === "Approved") {
                        removeUploadedFile(req.file.path);
                        return res.status(409).json({ message: "Approved documents cannot be replaced." });
                    }
                    const values = [
                        req.file.originalname, req.file.filename, req.file.path, req.file.mimetype,
                        req.file.size, "Pending Review", null
                    ];
                    const sendResponse = function (documentId, uploadedAt) {
                        if (existing) removeUploadedFile(existing.FilePath);
                        res.status(existing ? 200 : 201).json({
                            message: "Document uploaded successfully.",
                            document: {
                                documentId: documentId,
                                requirementId: requirementId,
                                documentName: requirement.DocumentName,
                                originalFileName: req.file.originalname,
                                mimeType: req.file.mimetype,
                                fileSize: req.file.size,
                                status: "Pending Review",
                                uploadedAt: uploadedAt
                            }
                        });
                    };
                    if (existing) {
                        db.run(
                            `UPDATE EmployeeDocuments
                             SET OriginalFileName = ?, StoredFileName = ?, FilePath = ?, MimeType = ?,
                                 FileSize = ?, Status = ?, RejectionReason = ?, UploadedAt = CURRENT_TIMESTAMP,
                                 UpdatedAt = CURRENT_TIMESTAMP
                             WHERE Id = ?`,
                            values.concat(existing.Id),
                            function (updateError) {
                                if (updateError) {
                                    removeUploadedFile(req.file.path);
                                    return res.status(500).json({ message: "Unable to upload the selected document." });
                                }
                                db.get("SELECT UploadedAt FROM EmployeeDocuments WHERE Id = ?", [existing.Id], function (readError, row) {
                                    sendResponse(existing.Id, row && row.UploadedAt);
                                });
                            }
                        );
                    } else {
                        db.run(
                            `INSERT INTO EmployeeDocuments
                             (EmployeeId, RequirementId, OriginalFileName, StoredFileName, FilePath,
                              MimeType, FileSize, Status, RejectionReason)
                             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                            [req.employee.id, requirementId].concat(values),
                            function (insertError) {
                                if (insertError) {
                                    removeUploadedFile(req.file.path);
                                    return res.status(500).json({ message: "Unable to upload the selected document." });
                                }
                                sendResponse(this.lastID, new Date().toISOString());
                            }
                        );
                    }
                }
            );
        }
    );
});

app.get("/api/employee/documents/:documentId/download", findMayaEmployee, function (req, res) {
    const documentId = Number(req.params.documentId);
    db.get(
        "SELECT Id, EmployeeId, OriginalFileName, FilePath FROM EmployeeDocuments WHERE Id = ?",
        [Number.isInteger(documentId) ? documentId : -1],
        function (error, document) {
            if (error) return res.status(500).json({ message: "Unable to open the selected document." });
            if (!document) return res.status(404).json({ message: "Document not found." });
            if (Number(document.EmployeeId) !== Number(req.employee.id)) {
                return res.status(403).json({ message: "You are not allowed to access this document." });
            }
            const resolvedPath = path.resolve(document.FilePath);
            if (!resolvedPath.startsWith(path.resolve(uploadsDirectory) + path.sep) || !fs.existsSync(resolvedPath)) {
                return res.status(404).json({ message: "Uploaded file could not be found." });
            }
            res.download(resolvedPath, document.OriginalFileName);
        }
    );
});

app.delete("/api/employee/documents/:documentId", findMayaEmployee, function (req, res) {
    const documentId = Number(req.params.documentId);
    db.get(
        "SELECT Id, EmployeeId, Status, FilePath FROM EmployeeDocuments WHERE Id = ?",
        [Number.isInteger(documentId) ? documentId : -1],
        function (error, document) {
            if (error) return res.status(500).json({ message: "Unable to remove the document." });
            if (!document) return res.status(404).json({ message: "Document not found." });
            if (Number(document.EmployeeId) !== Number(req.employee.id)) {
                return res.status(403).json({ message: "You are not allowed to delete this document." });
            }
            if (document.Status === "Approved") {
                return res.status(409).json({ message: "Approved documents cannot be deleted." });
            }
            db.run("DELETE FROM EmployeeDocuments WHERE Id = ?", [document.Id], function (deleteError) {
                if (deleteError) return res.status(500).json({ message: "Unable to remove the document." });
                removeUploadedFile(document.FilePath);
                res.json({ message: "Document removed successfully." });
            });
        }
    );
});

app.put("/api/documents/:documentId/review", function (req, res) {
    const documentId = Number(req.params.documentId);
    const status = req.body.status;
    const reason = String(req.body.rejectionReason || "").trim();
    if (!["Approved", "Rejected", "Pending Review"].includes(status)) {
        return res.status(400).json({ message: "Invalid document review status." });
    }
    if (status === "Rejected" && !reason) {
        return res.status(400).json({ message: "A rejection reason is required." });
    }
    db.get("SELECT Id FROM EmployeeDocuments WHERE Id = ?", [Number.isInteger(documentId) ? documentId : -1], function (findError, document) {
        if (findError) return res.status(500).json({ message: "Unable to review the document." });
        if (!document) return res.status(404).json({ message: "Document not found." });
        const rejectionReason = status === "Rejected" ? reason : null;
        db.run(
            "UPDATE EmployeeDocuments SET Status = ?, RejectionReason = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?",
            [status, rejectionReason, document.Id],
            function (updateError) {
                if (updateError) return res.status(500).json({ message: "Unable to review the document." });
                res.json({
                    message: "Document review updated successfully.",
                    document: { documentId: document.Id, status: status, rejectionReason: rejectionReason }
                });
            }
        );
    });
});

app.get("/api/employee/tasks", function (req, res) {
    const employeeEmail = "employee@onboardflow.com";
    const employeeName = "Maya Hassan";
    const employeeSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Position AS position,
            Department AS department,
            Manager AS manager
        FROM Employees
        WHERE Email = ? OR FullName = ?
        ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail, employeeName, employeeEmail], function (employeeError, employee) {
        if (employeeError) {
            console.error("Employee tasks profile error:", employeeError.message);
            return res.status(500).json({ message: "Unable to load your tasks." });
        }
        if (!employee) {
            return res.status(404).json({ message: "Employee profile not found." });
        }

        const tasksSql = `
            SELECT
                Tasks.Id AS id,
                Tasks.EmployeeId AS employeeId,
                Tasks.EmployeeName AS employeeName,
                Tasks.Title AS title,
                Tasks.Department AS department,
                Tasks.Priority AS priority,
                Tasks.DueDate AS dueDate,
                Tasks.Status AS status,
                Tasks.CreatedAt AS createdAt
            FROM Tasks
            WHERE Tasks.EmployeeId = ? OR Tasks.EmployeeName = ?
            ORDER BY Tasks.DueDate ASC, Tasks.Id ASC
        `;

        db.all(tasksSql, [employee.id, employee.fullName], function (tasksError, rows) {
            if (tasksError) {
                console.error("Employee tasks fetch error:", tasksError.message);
                return res.status(500).json({ message: "Unable to load your tasks." });
            }

            const now = new Date();
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
            const isTaskOverdue = function (task) {
                const parts = String(task.dueDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
                if (!parts || task.status === "Completed") return false;
                const dueDate = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
                return dueDate < today;
            };
            const statusOrder = { Pending: 0, "In Progress": 1, Completed: 2 };
            const tasks = rows.map(function (task) {
                return Object.assign({}, task, { isOverdue: isTaskOverdue(task) });
            }).sort(function (left, right) {
                if (left.isOverdue !== right.isOverdue) return left.isOverdue ? -1 : 1;
                const statusDifference =
                    (statusOrder[left.status] === undefined ? 3 : statusOrder[left.status]) -
                    (statusOrder[right.status] === undefined ? 3 : statusOrder[right.status]);
                if (statusDifference) return statusDifference;
                return String(left.dueDate).localeCompare(String(right.dueDate)) || left.id - right.id;
            });

            res.json({
                employee: employee,
                summary: {
                    totalTasks: tasks.length,
                    pending: tasks.filter(function (task) { return task.status === "Pending"; }).length,
                    inProgress: tasks.filter(function (task) { return task.status === "In Progress"; }).length,
                    completed: tasks.filter(function (task) { return task.status === "Completed"; }).length,
                    overdue: tasks.filter(function (task) { return task.isOverdue; }).length
                },
                tasks: tasks
            });
        });
    });
});

app.put("/api/employee/tasks/:id/status", function (req, res) {
    const employeeEmail = "employee@onboardflow.com";
    const employeeName = "Maya Hassan";
    const status = req.body.status;
    const taskId = Number(req.params.id);

    if (status !== "In Progress" && status !== "Completed") {
        return res.status(400).json({ message: "Invalid task status." });
    }
    if (!Number.isInteger(taskId) || taskId < 1) {
        return res.status(404).json({ message: "Task not found." });
    }

    db.get(
        "SELECT Id, FullName FROM Employees WHERE Email = ? OR FullName = ? ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id LIMIT 1",
        [employeeEmail, employeeName, employeeEmail],
        function (employeeError, employee) {
            if (employeeError) {
                console.error("Employee task profile lookup error:", employeeError.message);
                return res.status(500).json({ message: "Unable to update the task." });
            }
            if (!employee) {
                return res.status(404).json({ message: "Employee profile not found." });
            }

            db.get("SELECT Id, EmployeeId, EmployeeName, Title, Status FROM Tasks WHERE Id = ?", [taskId], function (taskError, task) {
                if (taskError) {
                    console.error("Employee task lookup error:", taskError.message);
                    return res.status(500).json({ message: "Unable to update the task." });
                }
                if (!task) return res.status(404).json({ message: "Task not found." });

                const belongsToEmployee =
                    Number(task.EmployeeId) === Number(employee.Id) ||
                    task.EmployeeName === employee.FullName;
                if (!belongsToEmployee) {
                    return res.status(403).json({ message: "You are not allowed to update this task." });
                }

                db.run("UPDATE Tasks SET Status = ? WHERE Id = ?", [status, taskId], function (updateError) {
                    if (updateError) {
                        console.error("Employee task update error:", updateError.message);
                        return res.status(500).json({ message: "Unable to update the task." });
                    }
                    res.json({
                        message: "Task status updated successfully.",
                        task: {
                            id: task.Id,
                            title: task.Title,
                            status: status
                        }
                    });
                });
            });
        }
    );
});


// Employees CRUD Routes - SQLite Database


// GET all employees from database
app.get("/api/employees", function (req, res) {
    const sql = "SELECT * FROM Employees ORDER BY Id DESC";

    db.all(sql, [], function (error, rows) {
        if (error) {
            console.error("Fetch employees error:", error.message);

            return res.status(500).json({
                error: "Failed to fetch employees."
            });
        }

        res.json(rows);
    });
});

// POST add new employee to database
app.post("/api/employees", function (req, res) {
    const {
        fullName,
        email,
        password,
        phone,
        position,
        department,
        manager,
        startDate,
        workEmail,
        role,
        template,
        status
    } = req.body;

    if (
        !fullName ||
        !email ||
        !password ||
        !phone ||
        !position ||
        !department ||
        !startDate ||
        !workEmail ||
        !role ||
        !template ||
        !status
    ) {
        return res.status(400).json({
            error: "All required employee fields must be completed."
        });
    }

    const sql = `
        INSERT INTO Employees
        (FullName, Email, Password, Phone, Position, Department, Manager, StartDate, WorkEmail, Role, Template, Status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const values = [
        fullName,
        email,
        password,
        phone,
        position,
        department,
        manager || "",
        startDate,
        workEmail,
        role,
        template,
        status
    ];

    db.run(sql, values, function (error) {
        if (error) {
            console.error("Create employee error:", error.message);

            return res.status(500).json({
                error: "Failed to create employee."
            });
        }

        res.status(201).json({
            message: "Employee created successfully.",
            employee: {
                Id: this.lastID,
                FullName: fullName,
                Email: email,
                Password: password,
                Phone: phone,
                Position: position,
                Department: department,
                Manager: manager || "",
                StartDate: startDate,
                WorkEmail: workEmail,
                Role: role,
                Template: template,
                Status: status
            }
        });
    });
});

// PUT update employee in database
app.put("/api/employees/:id", function (req, res) {
    const employeeId = req.params.id;

    const {
        fullName,
        email,
        password,
        phone,
        position,
        department,
        manager,
        startDate,
        workEmail,
        role,
        template,
        status
    } = req.body;

    if (
        !fullName ||
        !email ||
        !password ||
        !phone ||
        !position ||
        !department ||
        !startDate ||
        !workEmail ||
        !role ||
        !template ||
        !status
    ) {
        return res.status(400).json({
            error: "All required employee fields must be completed."
        });
    }

    const sql = `
        UPDATE Employees
        SET FullName = ?,
            Email = ?,
            Password = ?,
            Phone = ?,
            Position = ?,
            Department = ?,
            Manager = ?,
            StartDate = ?,
            WorkEmail = ?,
            Role = ?,
            Template = ?,
            Status = ?
        WHERE Id = ?
    `;

    const values = [
        fullName,
        email,
        password,
        phone,
        position,
        department,
        manager || "",
        startDate,
        workEmail,
        role,
        template,
        status,
        employeeId
    ];

    db.run(sql, values, function (error) {
        if (error) {
            console.error("Update employee error:", error.message);

            return res.status(500).json({
                error: "Failed to update employee."
            });
        }

        if (this.changes === 0) {
            return res.status(404).json({
                error: "Employee not found."
            });
        }

        res.json({
            message: "Employee updated successfully."
        });
    });
});

// DELETE employee from database
app.delete("/api/employees/:id", function (req, res) {
    const employeeId = req.params.id;

    const sql = "DELETE FROM Employees WHERE Id = ?";

    db.run(sql, [employeeId], function (error) {
        if (error) {
            console.error("Delete employee error:", error.message);

            return res.status(500).json({
                error: "Failed to delete employee."
            });
        }

        if (this.changes === 0) {
            return res.status(404).json({
                error: "Employee not found."
            });
        }

        res.json({
            message: "Employee deleted successfully."
        });
    });
});


// Tasks CRUD Routes - SQLite Database
app.get("/api/tasks", function (req, res) {
    db.all("SELECT * FROM Tasks ORDER BY Id DESC", [], function (error, rows) {
        if (error) {
            console.error("Fetch tasks error:", error.message);
            return res.status(500).json({ error: "Failed to fetch tasks." });
        }
        res.json(rows);
    });
});

app.post("/api/tasks", function (req, res) {
    const { employeeId, title, employeeName, department, priority, dueDate, status } = req.body;
    if (!employeeId || !title || !department || !priority || !dueDate || !status) {
        return res.status(400).json({ error: "Employee ID, title, department, priority, due date, and status are required." });
    }

    const sql = `
        INSERT INTO Tasks (EmployeeId, Title, EmployeeName, Department, Priority, DueDate, Status)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    `;
    const values = [employeeId, title, employeeName || "", department, priority, dueDate, status];
    db.run(sql, values, function (error) {
        if (error) {
            console.error("Create task error:", error.message);
            return res.status(500).json({ error: "Failed to create task." });
        }
        res.status(201).json({
            message: "Task created successfully.",
            task: {
                Id: this.lastID, EmployeeId: employeeId, Title: title, EmployeeName: employeeName || "",
                Department: department, Priority: priority, DueDate: dueDate, Status: status
            }
        });
    });
});

app.put("/api/tasks/:id", function (req, res) {
    const { employeeId, title, employeeName, department, priority, dueDate, status } = req.body;
    if (!employeeId || !title || !department || !priority || !dueDate || !status) {
        return res.status(400).json({ error: "Employee ID, title, department, priority, due date, and status are required." });
    }

    const sql = `
        UPDATE Tasks
        SET EmployeeId = ?, Title = ?, EmployeeName = ?, Department = ?, Priority = ?, DueDate = ?, Status = ?
        WHERE Id = ?
    `;
    const values = [employeeId, title, employeeName || "", department, priority, dueDate, status, req.params.id];
    db.run(sql, values, function (error) {
        if (error) {
            console.error("Update task error:", error.message);
            return res.status(500).json({ error: "Failed to update task." });
        }
        if (this.changes === 0) return res.status(404).json({ error: "Task not found." });
        res.json({ message: "Task updated successfully." });
    });
});

app.delete("/api/tasks/:id", function (req, res) {
    db.run("DELETE FROM Tasks WHERE Id = ?", [req.params.id], function (error) {
        if (error) {
            console.error("Delete task error:", error.message);
            return res.status(500).json({ error: "Failed to delete task." });
        }
        if (this.changes === 0) return res.status(404).json({ error: "Task not found." });
        res.json({ message: "Task deleted successfully." });
    });
});

// Manager Tasks Routes - team-scoped task review and status updates
app.get("/api/manager/tasks", function (req, res) {
    const managerName = "Rami Saad";
    const managerKeywords = ["manager", "review", "approve", "mentor", "meeting", "access"];
    const sql = `
        SELECT DISTINCT
            t.Id AS id,
            t.EmployeeId AS employeeId,
            t.Title AS title,
            e.FullName AS employeeName,
            e.Position AS position,
            e.Department AS department,
            t.Priority AS priority,
            t.DueDate AS dueDate,
            t.Status AS status
        FROM Tasks t
        INNER JOIN Employees e
            ON t.EmployeeId = e.Id
            OR (
                t.EmployeeName IS NOT NULL
                AND t.EmployeeName <> ''
                AND t.EmployeeName = e.FullName
            )
        WHERE e.Manager = ?
          AND LOWER(COALESCE(e.Role, '')) NOT IN ('admin', 'hr admin')
        ORDER BY t.DueDate ASC, t.Id ASC
    `;

    db.all(sql, [managerName], function (error, rows) {
        if (error) {
            console.error("Manager tasks error:", error.message);
            return res.status(500).json({ error: "Unable to load manager tasks." });
        }

        const tasks = rows.map(function (row) {
            return {
                id: row.id,
                employeeId: row.employeeId,
                title: row.title,
                employeeName: row.employeeName,
                position: row.position,
                department: row.department,
                priority: row.priority,
                dueDate: row.dueDate,
                status: row.status
            };
        });
        const needsReview = tasks.filter(function (task) {
            const title = String(task.title || "").toLowerCase();
            return task.status !== "Completed" && managerKeywords.some(function (keyword) {
                return title.includes(keyword);
            });
        }).length;

        res.json({
            summary: {
                teamTasks: tasks.length,
                pending: tasks.filter(function (task) { return task.status === "Pending"; }).length,
                inProgress: tasks.filter(function (task) { return task.status === "In Progress"; }).length,
                completed: tasks.filter(function (task) { return task.status === "Completed"; }).length,
                needsReview: needsReview
            },
            tasks: tasks
        });
    });
});

app.put("/api/manager/tasks/:id/status", function (req, res) {
    const managerName = "Rami Saad";
    const taskId = req.params.id;
    const status = req.body.status;
    const allowedStatuses = ["Pending", "In Progress", "Completed"];

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
            error: "Status must be Pending, In Progress, or Completed."
        });
    }

    db.get("SELECT Id FROM Tasks WHERE Id = ?", [taskId], function (findError, task) {
        if (findError) {
            console.error("Manager task lookup error:", findError.message);
            return res.status(500).json({ error: "Unable to update task status." });
        }
        if (!task) return res.status(404).json({ error: "Task not found." });

        const ownershipSql = `
            SELECT 1 AS allowed
            FROM Tasks t
            INNER JOIN Employees e
                ON t.EmployeeId = e.Id
                OR (
                    t.EmployeeName IS NOT NULL
                    AND t.EmployeeName <> ''
                    AND t.EmployeeName = e.FullName
                )
            WHERE t.Id = ?
              AND e.Manager = ?
              AND LOWER(COALESCE(e.Role, '')) NOT IN ('admin', 'hr admin')
            LIMIT 1
        `;

        db.get(ownershipSql, [taskId, managerName], function (ownershipError, ownership) {
            if (ownershipError) {
                console.error("Manager task ownership error:", ownershipError.message);
                return res.status(500).json({ error: "Unable to update task status." });
            }
            if (!ownership) {
                return res.status(403).json({ error: "This task does not belong to the manager's team." });
            }

            db.run("UPDATE Tasks SET Status = ? WHERE Id = ?", [status, taskId], function (updateError) {
                if (updateError) {
                    console.error("Manager task status update error:", updateError.message);
                    return res.status(500).json({ error: "Unable to update task status." });
                }
                res.json({ message: "Task status updated successfully." });
            });
        });
    });
});

// Manager Analytics Route - team-only onboarding and task performance
app.get("/api/manager/analytics", function (req, res) {
    const managerName = "Rami Saad";
    const managerKeywords = ["manager", "review", "approve", "mentor", "meeting", "access"];
    const employeesSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Position AS position,
            Department AS department,
            StartDate AS startDate,
            Template AS template,
            Status AS status,
            CASE
                WHEN Status = 'Completed' THEN 100
                WHEN Status = 'In Progress' THEN 60
                WHEN Status = 'Not Started' THEN 0
                ELSE 25
            END AS progress
        FROM Employees
        WHERE Manager = ?
          AND LOWER(COALESCE(Role, '')) NOT IN ('admin', 'hr admin')
        ORDER BY StartDate ASC, Id ASC
    `;
    const tasksSql = `
        SELECT DISTINCT
            t.Id AS id,
            e.Id AS employeeId,
            t.Title AS title,
            t.DueDate AS dueDate,
            t.Status AS status
        FROM Tasks t
        INNER JOIN Employees e
            ON t.EmployeeId = e.Id
            OR (
                t.EmployeeName IS NOT NULL
                AND t.EmployeeName <> ''
                AND t.EmployeeName = e.FullName
            )
        WHERE e.Manager = ?
          AND LOWER(COALESCE(e.Role, '')) NOT IN ('admin', 'hr admin')
        ORDER BY t.DueDate ASC, t.Id ASC
    `;

    db.all(employeesSql, [managerName], function (employeesError, employees) {
        if (employeesError) {
            console.error("Manager analytics employees error:", employeesError.message);
            return res.status(500).json({ error: "Unable to load manager analytics." });
        }

        db.all(tasksSql, [managerName], function (tasksError, tasks) {
            if (tasksError) {
                console.error("Manager analytics tasks error:", tasksError.message);
                return res.status(500).json({ error: "Unable to load manager analytics." });
            }

            const employeeStatuses = ["Not Started", "In Progress", "Completed"];
            const taskStatuses = ["Pending", "In Progress", "Completed"];
            const today = new Date().toISOString().slice(0, 10);
            const completedTasks = tasks.filter(function (task) { return task.status === "Completed"; }).length;
            const pendingTasks = tasks.filter(function (task) { return task.status === "Pending"; }).length;
            const inProgressTasks = tasks.filter(function (task) { return task.status === "In Progress"; }).length;
            const needsReview = tasks.filter(function (task) {
                const title = String(task.title || "").toLowerCase();
                return task.status === "Pending" && managerKeywords.some(function (keyword) {
                    return title.includes(keyword);
                });
            }).length;
            const overdueTasks = tasks.filter(function (task) {
                return task.status !== "Completed" && task.dueDate && task.dueDate < today;
            }).length;
            const departments = {};

            employees.forEach(function (employee) {
                const name = employee.department || "Unassigned";
                if (!departments[name]) {
                    departments[name] = {
                        department: name,
                        totalEmployees: 0,
                        completed: 0,
                        inProgress: 0,
                        notStarted: 0
                    };
                }
                departments[name].totalEmployees += 1;
                if (employee.status === "Completed") departments[name].completed += 1;
                else if (employee.status === "In Progress") departments[name].inProgress += 1;
                else if (employee.status === "Not Started") departments[name].notStarted += 1;
            });

            const teamRecords = employees.map(function (employee) {
                const employeeTasks = tasks.filter(function (task) {
                    return task.employeeId === employee.id;
                });
                return {
                    id: employee.id,
                    fullName: employee.fullName,
                    position: employee.position,
                    department: employee.department,
                    startDate: employee.startDate,
                    template: employee.template,
                    status: employee.status,
                    progress: Number(employee.progress) || 0,
                    pendingTasks: employeeTasks.filter(function (task) { return task.status === "Pending"; }).length,
                    completedTasks: employeeTasks.filter(function (task) { return task.status === "Completed"; }).length
                };
            });

            res.json({
                summary: {
                    teamMembers: employees.length,
                    activeOnboarding: employees.filter(function (employee) { return employee.status === "In Progress"; }).length,
                    completedOnboarding: employees.filter(function (employee) { return employee.status === "Completed"; }).length,
                    notStarted: employees.filter(function (employee) { return employee.status === "Not Started"; }).length,
                    totalTasks: tasks.length,
                    pendingTasks: pendingTasks,
                    inProgressTasks: inProgressTasks,
                    completedTasks: completedTasks,
                    completionRate: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
                    overdueTasks: overdueTasks,
                    needsReview: needsReview
                },
                onboardingStatusBreakdown: employeeStatuses.map(function (status) {
                    return {
                        status: status,
                        count: employees.filter(function (employee) { return employee.status === status; }).length
                    };
                }),
                taskStatusBreakdown: taskStatuses.map(function (status) {
                    return {
                        status: status,
                        count: tasks.filter(function (task) { return task.status === status; }).length
                    };
                }),
                departmentBreakdown: Object.keys(departments).sort().map(function (department) {
                    return departments[department];
                }),
                teamRecords: teamRecords
            });
        });
    });
});

// Employee Contact Support Routes - requests owned by the Employee demo account.
app.get("/api/employee/contact-requests", findMayaEmployee, function (req, res) {
    const sql = `
        SELECT
            Id AS id,
            Subject AS subject,
            Category AS category,
            Priority AS priority,
            Message AS message,
            Status AS status,
            AssignedTo AS assignedTo,
            AdminResponse AS adminResponse,
            ResolvedAt AS resolvedAt,
            CreatedAt AS createdAt,
            COALESCE(UpdatedAt, CreatedAt) AS updatedAt
        FROM SupportRequests
        WHERE Email = ? AND Role = 'Employee'
        ORDER BY datetime(CreatedAt) DESC, Id DESC
    `;
    db.all(sql, [req.employee.email], function (error, requests) {
        if (error) {
            console.error("Employee contact requests fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load support requests." });
        }
        res.json({
            employee: {
                id: req.employee.id,
                fullName: req.employee.fullName,
                email: req.employee.email,
                role: "Employee"
            },
            summary: {
                totalRequests: requests.length,
                open: requests.filter(function (request) { return request.status === "Open"; }).length,
                inReview: requests.filter(function (request) { return request.status === "In Review"; }).length,
                inProgress: requests.filter(function (request) { return request.status === "In Progress"; }).length,
                resolved: requests.filter(function (request) {
                    return request.status === "Resolved" || request.status === "Closed";
                }).length
            },
            requests: requests
        });
    });
});

app.post("/api/employee/contact-requests", findMayaEmployee, function (req, res) {
    const categories = ["HR Support", "IT Support", "Documents", "Task Issue", "Onboarding Issue", "Account Access", "Equipment", "Other"];
    const priorities = ["Low", "Medium", "High", "Urgent"];
    const subject = String(req.body.subject || "").trim();
    const category = String(req.body.category || "").trim();
    const priority = String(req.body.priority || "").trim();
    const message = String(req.body.message || "").trim();

    if (subject.length < 5) return res.status(400).json({ message: "Subject must contain at least 5 characters." });
    if (subject.length > 120) return res.status(400).json({ message: "Subject cannot exceed 120 characters." });
    if (!categories.includes(category)) return res.status(400).json({ message: "Please select a valid support category." });
    if (!priorities.includes(priority)) return res.status(400).json({ message: "Please select a valid priority." });
    if (message.length < 10) return res.status(400).json({ message: "Message must contain at least 10 characters." });
    if (message.length > 2000) return res.status(400).json({ message: "Message cannot exceed 2000 characters." });

    const insertSql = `
        INSERT INTO SupportRequests
        (UserId, FullName, Email, Role, Subject, Category, Priority, Message, Status, UpdatedAt)
        VALUES ((SELECT Id FROM Users WHERE Email = ?), ?, ?, 'Employee', ?, ?, ?, ?, 'Open', CURRENT_TIMESTAMP)
    `;
    db.run(
        insertSql,
        [req.employee.email, req.employee.fullName, req.employee.email, subject, category, priority, message],
        function (insertError) {
            if (insertError) {
                console.error("Employee contact request insert error:", insertError.message);
                return res.status(500).json({ message: "Unable to submit your request." });
            }
            const requestId = this.lastID;
            db.get(
                `SELECT Id AS id, Subject AS subject, Category AS category, Priority AS priority,
                        Message AS message, Status AS status, CreatedAt AS createdAt
                 FROM SupportRequests WHERE Id = ?`,
                [requestId],
                function (selectError, request) {
                    if (selectError) return res.status(500).json({ message: "Unable to return the submitted request." });
                    res.status(201).json({ message: "Support request submitted successfully.", request: request });
                }
            );
        }
    );
});

app.get("/api/employee/contact-requests/:id", findMayaEmployee, function (req, res) {
    const requestId = Number(req.params.id);
    db.get(
        `SELECT
            Id AS id, Email AS email, Role AS role, Subject AS subject, Category AS category,
            Priority AS priority, Message AS message, Status AS status, AssignedTo AS assignedTo,
            AdminResponse AS adminResponse, ResolvedAt AS resolvedAt, CreatedAt AS createdAt,
            COALESCE(UpdatedAt, CreatedAt) AS updatedAt
         FROM SupportRequests WHERE Id = ?`,
        [Number.isInteger(requestId) ? requestId : -1],
        function (error, request) {
            if (error) {
                console.error("Employee contact request detail error:", error.message);
                return res.status(500).json({ message: "Unable to load the support request." });
            }
            if (!request) return res.status(404).json({ message: "Support request not found." });
            if (request.email !== req.employee.email || request.role !== "Employee") {
                return res.status(403).json({ message: "You are not allowed to view this support request." });
            }
            delete request.email;
            delete request.role;
            res.json({ request: request });
        }
    );
});

// Manager Contact Support Routes - requests created by the Manager account
app.get("/api/manager/contact-requests", function (req, res) {
    const managerEmail = "manager@onboardflow.com";
    const sql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Role AS role,
            Subject AS subject,
            Category AS category,
            Priority AS priority,
            Message AS message,
            Status AS status,
            CreatedAt AS createdAt
        FROM SupportRequests
        WHERE Email = ?
        ORDER BY datetime(CreatedAt) DESC, Id DESC
    `;

    db.all(sql, [managerEmail], function (error, rows) {
        if (error) {
            console.error("Manager contact requests error:", error.message);
            return res.status(500).json({ error: "Unable to load manager contact requests." });
        }
        res.json(rows);
    });
});

app.post("/api/manager/contact-requests", function (req, res) {
    const fullName = "Rami Saad";
    const email = "manager@onboardflow.com";
    const role = "Manager";
    const status = "Open";
    const subject = String(req.body.subject || "").trim();
    const category = String(req.body.category || "").trim();
    const priority = String(req.body.priority || "").trim();
    const message = String(req.body.message || "").trim();

    if (!subject || !category || !priority || !message) {
        return res.status(400).json({
            error: "Subject, category, priority, and message are required."
        });
    }

    const insertSql = `
        INSERT INTO SupportRequests
        (UserId, FullName, Email, Role, Subject, Category, Priority, Message, Status)
        VALUES (
            (SELECT Id FROM Users WHERE Email = ?),
            ?, ?, ?, ?, ?, ?, ?, ?
        )
    `;
    const values = [email, fullName, email, role, subject, category, priority, message, status];

    db.run(insertSql, values, function (insertError) {
        if (insertError) {
            console.error("Manager contact request create error:", insertError.message);
            return res.status(500).json({ error: "Unable to submit manager contact request." });
        }

        const requestId = this.lastID;
        const selectSql = `
            SELECT
                Id AS id,
                FullName AS fullName,
                Email AS email,
                Role AS role,
                Subject AS subject,
                Category AS category,
                Priority AS priority,
                Message AS message,
                Status AS status,
                CreatedAt AS createdAt
            FROM SupportRequests
            WHERE Id = ?
        `;
        db.get(selectSql, [requestId], function (selectError, request) {
            if (selectError) {
                console.error("Manager contact request response error:", selectError.message);
                return res.status(500).json({ error: "Support request was saved but could not be returned." });
            }
            res.status(201).json({
                message: "Your support request has been submitted successfully.",
                request: request
            });
        });
    });
});

// Manager Dashboard Route - team-scoped SQLite data
app.get("/api/manager/dashboard", function (req, res) {
    const managerName = "Rami Saad";
    const managerEmail = "manager@onboardflow.com";
    const managerSql = `
        SELECT Id AS id, FullName AS fullName, Email AS email, Role AS role
        FROM Users
        WHERE Email = ?
    `;
    const teamSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Position AS position,
            Department AS department,
            Status AS status,
            CASE
                WHEN Status = 'Completed' THEN 100
                WHEN Status = 'In Progress' THEN 60
                WHEN Status = 'Not Started' THEN 0
                ELSE 25
            END AS progress,
            StartDate AS startDate
        FROM Employees
        WHERE Manager = ?
          AND LOWER(COALESCE(Role, '')) NOT IN ('admin', 'hr admin')
        ORDER BY StartDate ASC, Id DESC
    `;
    const teamTasksSql = `
        SELECT DISTINCT
            t.Id AS id,
            t.Title AS title,
            COALESCE(NULLIF(t.EmployeeName, ''), e.FullName) AS employeeName,
            COALESCE(NULLIF(t.Department, ''), e.Department) AS department,
            t.Priority AS priority,
            t.DueDate AS dueDate,
            t.Status AS status
        FROM Tasks t
        INNER JOIN Employees e
            ON e.Manager = ?
            AND LOWER(COALESCE(e.Role, '')) NOT IN ('admin', 'hr admin')
            AND (
                t.EmployeeId = e.Id
                OR (t.EmployeeName IS NOT NULL AND t.EmployeeName <> '' AND t.EmployeeName = e.FullName)
            )
        ORDER BY t.Id DESC
    `;

    db.get(managerSql, [managerEmail], function (managerError, manager) {
        if (managerError) {
            return res.status(500).json({ message: "Unable to load manager profile.", error: managerError.message });
        }
        if (!manager) return res.status(404).json({ message: "Manager profile not found." });

        db.all(teamSql, [managerName], function (teamError, teamRows) {
            if (teamError) {
                return res.status(500).json({ message: "Unable to load manager team.", error: teamError.message });
            }

            db.all(teamTasksSql, [managerName], function (tasksError, taskRows) {
                if (tasksError) {
                    return res.status(500).json({ message: "Unable to load manager tasks.", error: tasksError.message });
                }

                const managerKeywords = ["manager", "review", "approve", "mentor", "meeting", "access"];
                const pendingTasks = taskRows.filter(function (task) { return task.status === "Pending"; });
                const managerRelated = taskRows.filter(function (task) {
                    const title = String(task.title || "").toLowerCase();
                    return task.status !== "Completed" && managerKeywords.some(function (keyword) { return title.includes(keyword); });
                });
                const pendingApprovals = pendingTasks.filter(function (task) {
                    const title = String(task.title || "").toLowerCase();
                    return managerKeywords.some(function (keyword) { return title.includes(keyword); });
                });
                const actionItems = (managerRelated.length ? managerRelated : taskRows.filter(function (task) {
                    return task.status !== "Completed";
                })).slice(0, 4);

                res.json({
                    manager: {
                        id: manager.id,
                        fullName: manager.fullName,
                        email: manager.email,
                        role: manager.role,
                        department: "Engineering"
                    },
                    summary: {
                        teamMembers: teamRows.length,
                        activeOnboarding: teamRows.filter(function (employee) { return employee.status === "In Progress"; }).length,
                        pendingTasks: pendingTasks.length,
                        pendingApprovals: pendingApprovals.length
                    },
                    teamProgress: teamRows,
                    actionItems: actionItems,
                    upcomingStartDates: teamRows.slice(0, 5).map(function (employee) {
                        return {
                            id: employee.id,
                            fullName: employee.fullName,
                            position: employee.position,
                            department: employee.department,
                            startDate: employee.startDate
                        };
                    }),
                    teamTasks: taskRows.slice(0, 5)
                });
            });
        });
    });
});

app.get("/api/manager/team", function (req, res) {
    const managerName = "Rami Saad";
    const sql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Phone AS phone,
            Position AS position,
            Department AS department,
            Manager AS manager,
            StartDate AS startDate,
            WorkEmail AS workEmail,
            Role AS role,
            Template AS template,
            Status AS status,
            CASE
                WHEN Status = 'Completed' THEN 100
                WHEN Status = 'In Progress' THEN 60
                WHEN Status = 'Not Started' THEN 0
                ELSE 25
            END AS progress
        FROM Employees
        WHERE Manager = ?
          AND LOWER(COALESCE(Role, '')) NOT IN ('admin', 'hr admin')
        ORDER BY StartDate ASC, Id ASC
    `;

    db.all(sql, [managerName], function (error, rows) {
        if (error) {
            console.error("Manager team error:", error.message);
            return res.status(500).json({
                message: "Unable to load manager team.",
                error: error.message
            });
        }
        res.json(rows);
    });
});

// Manager Workflows Route - one team-scoped workflow per employee
app.get("/api/manager/workflows", function (req, res) {
    const managerName = "Rami Saad";
    const managerKeywords = ["manager", "review", "approve", "mentor", "meeting", "access"];
    const keywordConditions = managerKeywords.map(function () {
        return "LOWER(COALESCE(t.Title, '')) LIKE ?";
    }).join(" OR ");
    const sql = `
        SELECT
            e.Id AS id,
            e.Id AS employeeId,
            e.FullName AS employeeName,
            e.Email AS email,
            e.Position AS position,
            e.Department AS department,
            e.Template AS template,
            e.Status AS status,
            e.StartDate AS startDate,
            CASE
                WHEN e.Status = 'Completed' THEN 100
                WHEN e.Status = 'In Progress' THEN 60
                WHEN e.Status = 'Not Started' THEN 0
                ELSE 25
            END AS progress,
            COALESCE(SUM(CASE WHEN t.Status IN ('Pending', 'In Progress') THEN 1 ELSE 0 END), 0) AS pendingTasks,
            COALESCE(SUM(CASE WHEN t.Status = 'Completed' THEN 1 ELSE 0 END), 0) AS completedTasks,
            CASE
                WHEN COALESCE(SUM(CASE
                    WHEN t.Status IN ('Pending', 'In Progress')
                    AND (${keywordConditions})
                    THEN 1 ELSE 0
                END), 0) > 0 THEN 1
                ELSE 0
            END AS needsReview
        FROM Employees e
        LEFT JOIN Tasks t
            ON t.EmployeeId = e.Id
            OR (
                t.EmployeeName IS NOT NULL
                AND t.EmployeeName <> ''
                AND t.EmployeeName = e.FullName
            )
        WHERE e.Manager = ?
          AND LOWER(COALESCE(e.Role, '')) NOT IN ('admin', 'hr admin')
        GROUP BY
            e.Id, e.FullName, e.Email, e.Position, e.Department,
            e.Template, e.Status, e.StartDate
        ORDER BY e.StartDate ASC, e.Id ASC
    `;
    const parameters = managerKeywords.map(function (keyword) {
        return "%" + keyword + "%";
    }).concat(managerName);

    db.all(sql, parameters, function (error, rows) {
        if (error) {
            console.error("Manager workflows error:", error.message);
            return res.status(500).json({
                error: "Unable to load manager workflows."
            });
        }

        const workflows = rows.map(function (row) {
            return {
                id: row.id,
                employeeId: row.employeeId,
                employeeName: row.employeeName,
                email: row.email,
                position: row.position,
                department: row.department,
                template: row.template,
                status: row.status,
                startDate: row.startDate,
                progress: Number(row.progress) || 0,
                pendingTasks: Number(row.pendingTasks) || 0,
                completedTasks: Number(row.completedTasks) || 0,
                needsReview: Boolean(row.needsReview)
            };
        });

        res.json({
            summary: {
                teamWorkflows: workflows.length,
                inProgress: workflows.filter(function (workflow) { return workflow.status === "In Progress"; }).length,
                completed: workflows.filter(function (workflow) { return workflow.status === "Completed"; }).length,
                needsReview: workflows.filter(function (workflow) { return workflow.needsReview; }).length
            },
            workflows: workflows
        });
    });
});

// Templates CRUD Routes - SQLite Database
app.get("/api/templates", function (req, res) {
    const sql = `
        SELECT t.*, COUNT(s.Id) AS StepCount
        FROM Templates t
        LEFT JOIN TemplateSteps s ON s.TemplateId = t.Id
        GROUP BY t.Id
        ORDER BY t.Id DESC
    `;
    db.all(sql, [], function (error, rows) {
        if (error) {
            console.error("Fetch templates error:", error.message);
            return res.status(500).json({ error: "Failed to fetch templates." });
        }
        res.json(rows);
    });
});

app.get("/api/templates/:id", function (req, res) {
    db.get("SELECT * FROM Templates WHERE Id = ?", [req.params.id], function (templateError, template) {
        if (templateError) {
            console.error("Fetch template error:", templateError.message);
            return res.status(500).json({ error: "Failed to fetch template." });
        }
        if (!template) return res.status(404).json({ error: "Template not found." });
        db.all("SELECT * FROM TemplateSteps WHERE TemplateId = ? ORDER BY StepOrder, Id", [req.params.id], function (stepsError, steps) {
            if (stepsError) {
                console.error("Fetch template steps error:", stepsError.message);
                return res.status(500).json({ error: "Failed to fetch template steps." });
            }
            template.steps = steps;
            template.StepCount = steps.length;
            res.json(template);
        });
    });
});

app.post("/api/templates", function (req, res) {
    const { templateName, category, department, durationDays, status, description } = req.body;
    if (!templateName || !category || !department || !durationDays || !status) {
        return res.status(400).json({ error: "Template name, category, department, duration, and status are required." });
    }
    const sql = `
        INSERT INTO Templates (TemplateName, Category, Department, DurationDays, Status, Description)
        VALUES (?, ?, ?, ?, ?, ?)
    `;
    const values = [templateName, category, department, durationDays, status, description || ""];
    db.run(sql, values, function (error) {
        if (error) {
            console.error("Create template error:", error.message);
            return res.status(500).json({ error: "Failed to create template." });
        }
        res.status(201).json({
            message: "Template created successfully.",
            template: {
                Id: this.lastID, TemplateName: templateName, Category: category, Department: department,
                DurationDays: durationDays, Status: status, Description: description || "", StepCount: 0
            }
        });
    });
});

app.put("/api/templates/:id", function (req, res) {
    const { templateName, category, department, durationDays, status, description } = req.body;
    if (!templateName || !category || !department || !durationDays || !status) {
        return res.status(400).json({ error: "Template name, category, department, duration, and status are required." });
    }
    const sql = `
        UPDATE Templates
        SET TemplateName = ?, Category = ?, Department = ?, DurationDays = ?, Status = ?,
            Description = ?, UpdatedAt = CURRENT_TIMESTAMP
        WHERE Id = ?
    `;
    db.run(sql, [templateName, category, department, durationDays, status, description || "", req.params.id], function (error) {
        if (error) {
            console.error("Update template error:", error.message);
            return res.status(500).json({ error: "Failed to update template." });
        }
        if (this.changes === 0) return res.status(404).json({ error: "Template not found." });
        res.json({ message: "Template updated successfully." });
    });
});

app.delete("/api/templates/:id", function (req, res) {
    db.get("SELECT Id FROM Templates WHERE Id = ?", [req.params.id], function (findError, template) {
        if (findError) {
            console.error("Find template error:", findError.message);
            return res.status(500).json({ error: "Failed to delete template." });
        }
        if (!template) return res.status(404).json({ error: "Template not found." });
        db.serialize(function () {
            db.run("BEGIN TRANSACTION");
            db.run("DELETE FROM TemplateSteps WHERE TemplateId = ?", [req.params.id]);
            db.run("DELETE FROM Templates WHERE Id = ?", [req.params.id], function (deleteError) {
                if (deleteError) {
                    db.run("ROLLBACK");
                    console.error("Delete template error:", deleteError.message);
                    return res.status(500).json({ error: "Failed to delete template." });
                }
                db.run("COMMIT", function (commitError) {
                    if (commitError) {
                        console.error("Commit template deletion error:", commitError.message);
                        return res.status(500).json({ error: "Failed to delete template." });
                    }
                    res.json({ message: "Template deleted successfully." });
                });
            });
        });
    });
});

app.get("/api/templates/:id/steps", function (req, res) {
    db.all("SELECT * FROM TemplateSteps WHERE TemplateId = ? ORDER BY StepOrder, Id", [req.params.id], function (error, rows) {
        if (error) {
            console.error("Fetch template steps error:", error.message);
            return res.status(500).json({ error: "Failed to fetch template steps." });
        }
        res.json(rows);
    });
});

app.post("/api/templates/:id/steps", function (req, res) {
    const { stepTitle, responsibleDepartment, isRequired, stepOrder } = req.body;
    if (!stepTitle || !responsibleDepartment || !stepOrder) {
        return res.status(400).json({ error: "Step title, responsible department, and step order are required." });
    }
    db.get("SELECT Id FROM Templates WHERE Id = ?", [req.params.id], function (findError, template) {
        if (findError) return res.status(500).json({ error: "Failed to create template step." });
        if (!template) return res.status(404).json({ error: "Template not found." });
        const sql = `
            INSERT INTO TemplateSteps (TemplateId, StepTitle, ResponsibleDepartment, IsRequired, StepOrder)
            VALUES (?, ?, ?, ?, ?)
        `;
        db.run(sql, [req.params.id, stepTitle, responsibleDepartment, isRequired === false || isRequired === 0 ? 0 : 1, stepOrder], function (error) {
            if (error) {
                console.error("Create template step error:", error.message);
                return res.status(500).json({ error: "Failed to create template step." });
            }
            res.status(201).json({
                message: "Template step created successfully.",
                step: {
                    Id: this.lastID, TemplateId: Number(req.params.id), StepTitle: stepTitle,
                    ResponsibleDepartment: responsibleDepartment, IsRequired: isRequired === false || isRequired === 0 ? 0 : 1,
                    StepOrder: stepOrder
                }
            });
        });
    });
});

app.put("/api/template-steps/:id", function (req, res) {
    const { stepTitle, responsibleDepartment, isRequired, stepOrder } = req.body;
    if (!stepTitle || !responsibleDepartment || !stepOrder) {
        return res.status(400).json({ error: "Step title, responsible department, and step order are required." });
    }
    const sql = `
        UPDATE TemplateSteps
        SET StepTitle = ?, ResponsibleDepartment = ?, IsRequired = ?, StepOrder = ?
        WHERE Id = ?
    `;
    db.run(sql, [stepTitle, responsibleDepartment, isRequired === false || isRequired === 0 ? 0 : 1, stepOrder, req.params.id], function (error) {
        if (error) {
            console.error("Update template step error:", error.message);
            return res.status(500).json({ error: "Failed to update template step." });
        }
        if (this.changes === 0) return res.status(404).json({ error: "Template step not found." });
        res.json({ message: "Template step updated successfully." });
    });
});

app.delete("/api/template-steps/:id", function (req, res) {
    db.run("DELETE FROM TemplateSteps WHERE Id = ?", [req.params.id], function (error) {
        if (error) {
            console.error("Delete template step error:", error.message);
            return res.status(500).json({ error: "Failed to delete template step." });
        }
        if (this.changes === 0) return res.status(404).json({ error: "Template step not found." });
        res.json({ message: "Template step deleted successfully." });
    });
});

// Demo Requests Routes
// Week 3 sample routes kept for API demo


let demoRequests = [
    {
        id: 1,
        fullName: "Daniella Jaber",
        email: "daniella@example.com",
        company: "OnboardFlow",
        message: "I would like to request a demo."
    }
];

// GET all demo requests
app.get("/api/demo-requests", function (req, res) {
    res.json(demoRequests);
});

// POST add new demo request
app.post("/api/demo-requests", function (req, res) {
    const fullName = req.body.fullName;
    const email = req.body.email;
    const company = req.body.company;
    const message = req.body.message;

    if (!fullName || !email || !company || !message) {
        return res.status(400).json({
            error: "Full name, email, company, and message are required."
        });
    }

    const newRequest = {
        id: demoRequests.length + 1,
        fullName: fullName,
        email: email,
        company: company,
        message: message
    };

    demoRequests.push(newRequest);

    res.status(201).json({
        message: "Demo request submitted successfully",
        request: newRequest
    });
});



app.listen(PORT, function () {
    console.log("OnboardFlow API is running on http://localhost:" + PORT);
});
