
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

function resolvePortalUser(expectedRole) {
    return function (req, res, next) {
        const email = String(req.get("X-OnboardFlow-User-Email") || "").trim().toLowerCase();
        const suppliedRole = String(req.get("X-OnboardFlow-User-Role") || "").trim();
        if (!email || !suppliedRole) {
            return res.status(401).json({ message: "Authentication headers are required." });
        }
        db.get(
            "SELECT Id AS id, FullName AS fullName, Email AS email, Role AS role FROM Users WHERE LOWER(Email) = ? LIMIT 1",
            [email],
            function (error, user) {
                if (error) {
                    console.error(expectedRole + " identity resolution error:", error.message);
                    return res.status(500).json({ message: "Unable to verify the signed-in user." });
                }
                if (!user || String(user.role).toLowerCase() !== suppliedRole.toLowerCase() ||
                    String(user.role).toLowerCase() !== expectedRole.toLowerCase()) {
                    return res.status(403).json({ message: "The signed-in user is not allowed to access this data." });
                }
                req.portalUser = user;
                next();
            }
        );
    };
}

app.use("/api/employee", resolvePortalUser("Employee"));
app.use("/api/employee", requireEmployeeUser);
app.use("/api/manager", resolvePortalUser("Manager"));
app.use("/api/hr", resolvePortalUser("HR"));
app.use("/api/dashboard", resolvePortalUser("Admin"));
app.use("/api/employees", resolvePortalUser("Admin"));
app.use("/api/tasks", resolvePortalUser("Admin"));
app.use("/api/templates", resolvePortalUser("Admin"));
app.use("/api/template-steps", resolvePortalUser("Admin"));
app.use("/api/documents", resolvePortalUser("HR"));

function resolveEmployeeUser(req, callback) {
    const sql = `
        SELECT Id AS id, FullName AS fullName, Email AS personalEmail, WorkEmail AS workEmail,
               Position AS position, Department AS department, Manager AS manager,
               StartDate AS startDate, Template AS template, Status AS status
        FROM Employees
        WHERE LOWER(WorkEmail) = LOWER(?)
          AND LOWER(COALESCE(Role, '')) = 'employee'
        ORDER BY Id
        LIMIT 1
    `;
    db.get(sql, [req.portalUser.email], function (error, employee) {
        if (error) return callback(error);
        if (!employee) return callback(null, null);
        callback(null, {
            userId: req.portalUser.id,
            employeeId: employee.id,
            fullName: employee.fullName,
            email: req.portalUser.email,
            employee: Object.assign({}, employee, { email: req.portalUser.email })
        });
    });
}

function requireEmployeeUser(req, res, next) {
    resolveEmployeeUser(req, function (error, identity) {
        if (error) {
            console.error("Employee identity resolution error:", error.message);
            return res.status(500).json({ message: "Unable to verify the Employee profile." });
        }
        if (!identity) return res.status(404).json({ message: "Employee onboarding record was not found." });
        req.employeeUser = identity;
        req.employee = identity.employee;
        next();
    });
}

function resolveEmployeeProfile(req, res, next) {
    next();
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
        WHERE LOWER(COALESCE(Role, '')) = 'employee'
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
        WHERE LOWER(COALESCE(Role, '')) = 'employee'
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
                        upcomingStartDates: employeesRows.filter(function (employee) {
                            return String(employee.StartDate || "").slice(0, 10) >= new Date().toISOString().slice(0, 10);
                        }).sort(function (a, b) {
                            return String(a.StartDate).localeCompare(String(b.StartDate));
                        }).slice(0, 5),
                        onboardingProgress: employeesRows.slice(0, 6),
                        recentEmployees: employeesRows.slice(0, 5)
                    });
                });
            });
        });
    });
});

// HR operations dashboard - organization-wide data from SQLite.
app.get("/api/hr/dashboard", function (req, res) {
    const today = new Date().toISOString().slice(0, 10);
    const getOne = function (sql, params) {
        return new Promise(function (resolve, reject) {
            db.get(sql, params || [], function (error, row) { error ? reject(error) : resolve(row); });
        });
    };
    const getAll = function (sql, params) {
        return new Promise(function (resolve, reject) {
            db.all(sql, params || [], function (error, rows) { error ? reject(error) : resolve(rows || []); });
        });
    };

    const profileQuery = getOne(`
        SELECT Id AS id, FullName AS fullName, Email AS email, Role AS role
        FROM Users WHERE Email = ? LIMIT 1
    `, ["hr@onboardflow.com"]);
    const summaryQuery = getOne(`
        SELECT
            (SELECT COUNT(*) FROM Employees) AS totalEmployees,
            (SELECT COUNT(*) FROM Employees WHERE Status = 'In Progress') AS activeOnboarding,
            (SELECT COUNT(*) FROM Employees WHERE Status = 'Completed') AS completedOnboarding,
            (SELECT COUNT(*) FROM Employees WHERE Status = 'Not Started') AS notStarted,
            (SELECT COUNT(*) FROM EmployeeDocuments WHERE Status = 'Pending Review') AS pendingDocuments,
            (SELECT COUNT(*) FROM EmployeeDocuments WHERE Status = 'Rejected') AS rejectedDocuments,
            (SELECT COUNT(*) FROM Tasks WHERE Department = 'HR' AND Status IN ('Pending', 'In Progress')) AS pendingHRTasks,
            (SELECT COUNT(*) FROM Tasks WHERE date(DueDate) < date(?) AND Status <> 'Completed') AS overdueTasks
    `, [today]);
    const progressQuery = getAll(`
        SELECT e.Id AS id, e.FullName AS fullName, e.Position AS position,
               e.Department AS department, COALESCE(e.Manager, '') AS manager,
               e.StartDate AS startDate, e.Template AS template, e.Status AS status,
               CASE
                   WHEN e.Status = 'Completed' THEN 100
                   WHEN e.Status = 'Not Started' THEN 0
                   WHEN e.Status = 'In Progress' AND COUNT(t.Id) > 0 THEN
                       ROUND(100.0 * SUM(CASE WHEN t.Status = 'Completed' THEN 1 ELSE 0 END) / COUNT(t.Id))
                   WHEN e.Status = 'In Progress' THEN 60
                   ELSE 25
               END AS progress
        FROM Employees e LEFT JOIN Tasks t ON t.EmployeeId = e.Id
        GROUP BY e.Id
        ORDER BY CASE e.Status WHEN 'In Progress' THEN 1 WHEN 'Not Started' THEN 2 WHEN 'Completed' THEN 3 ELSE 4 END,
                 e.StartDate ASC, e.Id DESC
        LIMIT 8
    `);
    const documentsQuery = getAll(`
        SELECT d.Id AS documentId, e.Id AS employeeId, e.FullName AS employeeName,
               r.DocumentName AS documentName, d.OriginalFileName AS originalFileName,
               d.UploadedAt AS uploadedAt, d.Status AS status,
               e.Department AS department, e.Position AS position
        FROM EmployeeDocuments d
        INNER JOIN Employees e ON e.Id = d.EmployeeId
        INNER JOIN DocumentRequirements r ON r.Id = d.RequirementId
        WHERE d.Status = 'Pending Review'
        ORDER BY datetime(d.UploadedAt) DESC, d.Id DESC LIMIT 5
    `);
    const actionsQuery = getAll(`
        SELECT t.Id AS id, t.Title AS title,
               COALESCE(NULLIF(t.EmployeeName, ''), e.FullName, 'Organization') AS employeeName,
               t.Department AS department, t.Priority AS priority, t.DueDate AS dueDate,
               t.Status AS status,
               CASE WHEN date(t.DueDate) < date(?) AND t.Status <> 'Completed' THEN 1 ELSE 0 END AS isOverdue
        FROM Tasks t LEFT JOIN Employees e ON e.Id = t.EmployeeId
        WHERE t.Department = 'HR' AND t.Status <> 'Completed'
        ORDER BY isOverdue DESC,
                 CASE t.Priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 WHEN 'Low' THEN 3 ELSE 4 END,
                 date(t.DueDate) ASC, t.Id DESC LIMIT 5
    `, [today]);
    const startsQuery = getAll(`
        SELECT Id AS id, FullName AS fullName, Position AS position, Department AS department,
               COALESCE(Manager, '') AS manager, StartDate AS startDate, Status AS status
        FROM Employees WHERE date(StartDate) >= date(?)
        ORDER BY date(StartDate) ASC, Id ASC LIMIT 5
    `, [today]);
    const activityQuery = getAll(`
        SELECT type, title, description, timestamp FROM (
            SELECT 'employee' AS type, 'New employee added' AS title,
                   FullName || ' was added to ' || Department || '.' AS description, CreatedAt AS timestamp
            FROM Employees WHERE CreatedAt IS NOT NULL
            UNION ALL
            SELECT 'document', 'Document uploaded', e.FullName || ' uploaded ' || r.DocumentName || '.', d.UploadedAt
            FROM EmployeeDocuments d JOIN Employees e ON e.Id = d.EmployeeId
                 JOIN DocumentRequirements r ON r.Id = d.RequirementId WHERE d.UploadedAt IS NOT NULL
            UNION ALL
            SELECT 'support', 'Support request created', FullName || ': ' || Subject || '.', CreatedAt
            FROM SupportRequests WHERE CreatedAt IS NOT NULL
            UNION ALL
            SELECT 'task', 'Onboarding task created', Title || ' for ' || COALESCE(NULLIF(EmployeeName, ''), 'an employee') || '.', CreatedAt
            FROM Tasks WHERE CreatedAt IS NOT NULL
        ) ORDER BY datetime(timestamp) DESC LIMIT 6
    `);
    const templatesQuery = getAll(`
        SELECT Template AS templateName, COUNT(*) AS employeeCount
        FROM Employees WHERE TRIM(COALESCE(Template, '')) <> ''
        GROUP BY Template ORDER BY employeeCount DESC, Template ASC LIMIT 5
    `);
    const supportQuery = getAll(`
        SELECT Id AS id, FullName AS fullName, Email AS email, Role AS role,
               Subject AS subject, Category AS category, Priority AS priority,
               Status AS status, CreatedAt AS createdAt
        FROM SupportRequests WHERE Status IN ('Open', 'In Review', 'In Progress')
        ORDER BY CASE WHEN Role = 'Employee' THEN 0 ELSE 1 END,
                 CASE Priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END,
                 datetime(CreatedAt) DESC LIMIT 5
    `);

    Promise.all([profileQuery, summaryQuery, progressQuery, documentsQuery, actionsQuery,
        startsQuery, activityQuery, templatesQuery, supportQuery])
        .then(function (results) {
            if (!results[0]) return res.status(404).json({ message: "HR profile not found." });
            results[4].forEach(function (item) { item.isOverdue = Boolean(item.isOverdue); });
            res.json({
                hr: results[0], summary: results[1], employeeProgress: results[2],
                documentReviews: results[3], actionItems: results[4], upcomingStartDates: results[5],
                recentActivity: results[6], templateUsage: results[7], openSupportRequests: results[8]
            });
        })
        .catch(function (error) {
            console.error("HR dashboard query error:", error.message);
            res.status(500).json({ message: "Unable to load HR dashboard data." });
        });
});

const HR_EMPLOYEE_SELECT = `
    SELECT e.Id AS id, e.FullName AS fullName, e.Email AS email, e.Phone AS phone,
           e.Position AS position, e.Department AS department, COALESCE(e.Manager, '') AS manager,
           e.StartDate AS startDate, e.WorkEmail AS workEmail, e.Role AS role,
           e.Template AS template, e.Status AS status, e.CreatedAt AS createdAt,
           CASE
               WHEN COUNT(t.Id) > 0 THEN ROUND(100.0 * SUM(CASE WHEN t.Status = 'Completed' THEN 1 ELSE 0 END) / COUNT(t.Id))
               WHEN e.Status = 'Completed' THEN 100
               WHEN e.Status = 'In Progress' THEN 60
               WHEN e.Status = 'Not Started' THEN 0
               ELSE 25
           END AS progress
    FROM Employees e LEFT JOIN Tasks t ON t.EmployeeId = e.Id
`;

function validHrEmployeePayload(body, requirePassword) {
    const required = ["fullName", "email", "phone", "position", "department", "startDate", "workEmail", "template", "status"];
    if (requirePassword) required.push("password");
    if (required.some(function (field) { return !String(body[field] || "").trim(); })) {
        return "All required employee fields must be completed.";
    }
    if (!["Not Started", "In Progress", "Completed"].includes(body.status)) return "Invalid onboarding status.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.workEmail)) {
        return "Valid personal and work email addresses are required.";
    }
    if (requirePassword && String(body.password).length < 6) return "Password must be at least 6 characters.";
    return "";
}

function createEmployeeWithLoginAccount(body, callback) {
    const employee = {
        fullName: String(body.fullName || "").trim(), email: String(body.email || "").trim(),
        password: String(body.password || ""), phone: String(body.phone || "").trim(),
        position: String(body.position || "").trim(), department: String(body.department || "").trim(),
        manager: String(body.manager || "").trim(), startDate: String(body.startDate || "").trim(),
        workEmail: String(body.workEmail || "").trim(), template: String(body.template || "").trim(),
        status: String(body.status || "").trim()
    };
    db.get("SELECT Id FROM Users WHERE LOWER(Email) = LOWER(?) LIMIT 1", [employee.workEmail], function (userError, user) {
        if (userError) return callback(userError);
        if (user) return callback(null, null, "A login account already exists for this work email.");
        db.get(`SELECT Id FROM Employees WHERE LOWER(Email) = LOWER(?) OR LOWER(WorkEmail) = LOWER(?) LIMIT 1`,
            [employee.email, employee.workEmail], function (employeeError, existingEmployee) {
                if (employeeError) return callback(employeeError);
                if (existingEmployee) return callback(null, null, "An employee with this personal or work email already exists.");
                db.serialize(function () {
                    db.run("BEGIN TRANSACTION", function (beginError) {
                        if (beginError) return callback(beginError);
                        db.run(`INSERT INTO Employees
                            (FullName, Email, Password, Phone, Position, Department, Manager, StartDate, WorkEmail, Role, Template, Status)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Employee', ?, ?)`,
                            [employee.fullName, employee.email, employee.password, employee.phone, employee.position,
                                employee.department, employee.manager, employee.startDate, employee.workEmail, employee.template, employee.status],
                            function (insertEmployeeError) {
                                if (insertEmployeeError) return db.run("ROLLBACK", function () { callback(insertEmployeeError); });
                                const employeeId = this.lastID;
                                db.run(`INSERT INTO Users (FullName, Email, Password, Role) VALUES (?, ?, ?, 'Employee')`,
                                    [employee.fullName, employee.workEmail, employee.password], function (insertUserError) {
                                        if (insertUserError) return db.run("ROLLBACK", function () { callback(insertUserError); });
                                        const userId = this.lastID;
                                        db.run("COMMIT", function (commitError) {
                                            if (commitError) return db.run("ROLLBACK", function () { callback(commitError); });
                                            callback(null, { employeeId: employeeId, userId: userId, employee: employee });
                                        });
                                    });
                            });
                    });
                });
            });
    });
}

function updateEmployeeWithLoginAccount(id, body, callback) {
    db.get(`SELECT Id, FullName, WorkEmail, Password FROM Employees
            WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'`, [id], function (findError, existing) {
        if (findError || !existing) return callback(findError, null, existing ? null : "not_found");
        const workEmail = String(body.workEmail || "").trim();
        db.get(`SELECT Id FROM Users WHERE LOWER(Email) = LOWER(?) AND LOWER(Email) <> LOWER(?) LIMIT 1`,
            [workEmail, existing.WorkEmail], function (duplicateError, duplicate) {
                if (duplicateError) return callback(duplicateError);
                if (duplicate) return callback(null, null, "A login account already exists for this work email.");
                db.get(`SELECT Id FROM Users WHERE LOWER(Email) = LOWER(?) AND Role = 'Employee' LIMIT 1`,
                    [existing.WorkEmail], function (loginError, login) {
                        if (loginError) return callback(loginError);
                        const password = String(body.password || existing.Password);
                        db.serialize(function () {
                            db.run("BEGIN TRANSACTION");
                            db.run(`UPDATE Employees SET FullName=?, Email=?, Password=?, Phone=?, Position=?, Department=?, Manager=?,
                                    StartDate=?, WorkEmail=?, Role='Employee', Template=?, Status=? WHERE Id=?`,
                                [String(body.fullName).trim(), String(body.email).trim(), password, String(body.phone).trim(),
                                    String(body.position).trim(), String(body.department).trim(), String(body.manager || "").trim(),
                                    body.startDate, workEmail, String(body.template).trim(), body.status, id], function (updateError) {
                                    if (updateError) return db.run("ROLLBACK", function () { callback(updateError); });
                                    const sql = login ? `UPDATE Users SET FullName=?, Email=?, Password=?, Role='Employee' WHERE Id=?` :
                                        `INSERT INTO Users (FullName, Email, Password, Role) VALUES (?, ?, ?, 'Employee')`;
                                    const values = login ? [String(body.fullName).trim(), workEmail, password, login.Id] :
                                        [String(body.fullName).trim(), workEmail, password];
                                    db.run(sql, values, function (userUpdateError) {
                                        if (userUpdateError) return db.run("ROLLBACK", function () { callback(userUpdateError); });
                                        db.run("COMMIT", function (commitError) { callback(commitError, { id: id }); });
                                    });
                                });
                        });
                    });
            });
    });
}

app.get("/api/hr/team", function (req, res) {
    const sql = HR_EMPLOYEE_SELECT + `
        WHERE LOWER(COALESCE(e.Role, '')) = 'employee'
        GROUP BY e.Id ORDER BY date(e.StartDate) ASC, e.FullName ASC
    `;
    db.all(sql, [], function (error, employees) {
        if (error) {
            console.error("HR team fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load employee records." });
        }
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const soon = new Date(today); soon.setDate(soon.getDate() + 14);
        const startingSoon = employees.filter(function (employee) {
            const match = String(employee.startDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
            if (!match) return false;
            const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
            return date >= today && date <= soon;
        }).length;
        res.json({
            summary: {
                totalEmployees: employees.length,
                activeOnboarding: employees.filter(function (item) { return item.status === "In Progress"; }).length,
                startingSoon: startingSoon,
                completed: employees.filter(function (item) { return item.status === "Completed"; }).length,
                notStarted: employees.filter(function (item) { return item.status === "Not Started"; }).length
            },
            employees: employees
        });
    });
});

app.get("/api/hr/managers", function (req, res) {
    db.all(`SELECT Id AS id, FullName AS fullName, Email AS email FROM Users
            WHERE LOWER(Role) = 'manager' ORDER BY FullName ASC`, [], function (error, rows) {
        if (error) {
            console.error("HR managers fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load managers." });
        }
        res.json(rows);
    });
});

app.get("/api/hr/templates", function (req, res) {
    const status = String(req.query.status || "").trim();
    const where = status ? "WHERE t.Status = ?" : "";
    const params = status ? [status] : [];
    db.all(`SELECT t.Id AS id, t.TemplateName AS templateName, t.Category AS category,
                   t.Department AS department, t.DurationDays AS durationDays, t.Status AS status,
                   COALESCE(t.Description, '') AS description, t.CreatedAt AS createdAt, t.UpdatedAt AS updatedAt,
                   COUNT(DISTINCT s.Id) AS stepCount,
                   COUNT(DISTINCT CASE WHEN LOWER(COALESCE(e.Role, '')) = 'employee' THEN e.Id END) AS assignedEmployees
            FROM Templates t
            LEFT JOIN TemplateSteps s ON s.TemplateId = t.Id
            LEFT JOIN Employees e ON e.Template = t.TemplateName
            ${where} GROUP BY t.Id ORDER BY t.UpdatedAt DESC, t.TemplateName ASC`, params, function (error, rows) {
        if (error) {
            console.error("HR templates fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load onboarding templates." });
        }
        const templates = rows || [];
        res.json({
            summary: {
                totalTemplates: templates.length,
                activeTemplates: templates.filter(function (item) { return item.status === "Active"; }).length,
                draftTemplates: templates.filter(function (item) { return item.status === "Draft"; }).length,
                archivedTemplates: templates.filter(function (item) { return item.status === "Archived"; }).length,
                totalAssignments: templates.reduce(function (sum, item) { return sum + Number(item.assignedEmployees || 0); }, 0)
            },
            templates: templates
        });
    });
});

function validateHrTemplate(body, allowArchived) {
    const name = String(body.templateName || "").trim();
    const category = String(body.category || "").trim();
    const department = String(body.department || "").trim();
    const duration = Number(body.durationDays);
    const status = String(body.status || "").trim();
    const description = String(body.description || "").trim();
    if (name.length < 3 || name.length > 100) return "Template name must be between 3 and 100 characters.";
    if (!category) return "Category is required.";
    if (!department) return "Department is required.";
    if (!Number.isInteger(duration) || duration < 1 || duration > 365) return "Duration must be a whole number between 1 and 365.";
    if ((allowArchived ? ["Active", "Draft", "Archived"] : ["Active", "Draft"]).indexOf(status) === -1) return "Select a valid template status.";
    if (description.length > 1000) return "Description must be 1000 characters or fewer.";
    return "";
}

function sendHrTemplate(id, res) {
    db.get(`SELECT t.Id AS id, t.TemplateName AS templateName, t.Category AS category,
                   t.Department AS department, t.DurationDays AS durationDays, t.Status AS status,
                   COALESCE(t.Description, '') AS description, t.CreatedAt AS createdAt, t.UpdatedAt AS updatedAt,
                   COUNT(DISTINCT CASE WHEN LOWER(COALESCE(e.Role, '')) = 'employee' THEN e.Id END) AS assignedEmployees
            FROM Templates t LEFT JOIN Employees e ON e.Template = t.TemplateName WHERE t.Id = ? GROUP BY t.Id`, [id], function (error, template) {
        if (error) return res.status(500).json({ message: "Unable to load template details." });
        if (!template) return res.status(404).json({ message: "Template not found." });
        db.all(`SELECT Id AS id, TemplateId AS templateId, StepTitle AS stepTitle,
                       ResponsibleDepartment AS responsibleDepartment, IsRequired AS isRequired, StepOrder AS stepOrder
                FROM TemplateSteps WHERE TemplateId = ? ORDER BY StepOrder ASC, Id ASC`, [id], function (stepError, steps) {
            if (stepError) return res.status(500).json({ message: "Unable to load template steps." });
            db.all(`SELECT Id AS id, FullName AS fullName, Position AS position, Department AS department, Status AS status
                    FROM Employees WHERE LOWER(COALESCE(Role, '')) = 'employee' AND Template = ? ORDER BY FullName`, [template.templateName], function (employeeError, assignedEmployeesList) {
                if (employeeError) return res.status(500).json({ message: "Unable to load template usage." });
                res.json({ template: template, steps: (steps || []).map(function (step) { step.isRequired = Boolean(step.isRequired); return step; }), assignedEmployeesList: assignedEmployeesList || [] });
            });
        });
    });
}

app.get("/api/hr/templates/active/list", function (req, res) {
    db.all(`SELECT Id AS id, TemplateName AS templateName, Category AS category, Department AS department,
                   DurationDays AS durationDays, Status AS status FROM Templates WHERE Status = 'Active' ORDER BY TemplateName`, [], function (error, rows) {
        if (error) return res.status(500).json({ message: "Unable to load active templates." });
        res.json(rows || []);
    });
});

app.get("/api/hr/templates/:id", function (req, res) { sendHrTemplate(Number(req.params.id), res); });

app.post("/api/hr/templates", function (req, res) {
    const body = req.body || {}, validation = validateHrTemplate(body, false);
    if (validation) return res.status(400).json({ message: validation });
    const values = [body.templateName.trim(), body.category.trim(), body.department.trim(), Number(body.durationDays), body.status, String(body.description || "").trim()];
    db.get("SELECT Id FROM Templates WHERE LOWER(TemplateName) = LOWER(?) LIMIT 1", [values[0]], function (findError, duplicate) {
        if (findError) return res.status(500).json({ message: "Unable to create template." });
        if (duplicate) return res.status(409).json({ message: "A template with this name already exists." });
        db.run(`INSERT INTO Templates (TemplateName, Category, Department, DurationDays, Status, Description) VALUES (?, ?, ?, ?, ?, ?)`, values, function (error) {
            if (error) return res.status(500).json({ message: "Unable to create template." });
            const id = this.lastID;
            db.get(`SELECT Id AS id, TemplateName AS templateName, Category AS category, Department AS department,
                           DurationDays AS durationDays, Status AS status, Description AS description, CreatedAt AS createdAt, UpdatedAt AS updatedAt
                    FROM Templates WHERE Id = ?`, [id], function (readError, template) {
                if (readError) return res.status(500).json({ message: "Template was created but could not be reloaded." });
                res.status(201).json({ message: "Template created successfully.", template: template });
            });
        });
    });
});

app.put("/api/hr/templates/:id", function (req, res) {
    const id = Number(req.params.id), body = req.body || {}, validation = validateHrTemplate(body, false);
    if (validation) return res.status(400).json({ message: validation });
    db.get("SELECT Id, TemplateName, Status FROM Templates WHERE Id = ?", [id], function (findError, current) {
        if (findError) return res.status(500).json({ message: "Unable to update template." });
        if (!current) return res.status(404).json({ message: "Template not found." });
        if (current.Status === "Archived") return res.status(409).json({ message: "Restore this template before editing it." });
        const newName = body.templateName.trim();
        db.get("SELECT Id FROM Templates WHERE LOWER(TemplateName) = LOWER(?) AND Id <> ? LIMIT 1", [newName, id], function (duplicateError, duplicate) {
            if (duplicateError) return res.status(500).json({ message: "Unable to update template." });
            if (duplicate) return res.status(409).json({ message: "A template with this name already exists." });
            db.serialize(function () {
                db.run("BEGIN TRANSACTION");
                db.run(`UPDATE Templates SET TemplateName = ?, Category = ?, Department = ?, DurationDays = ?, Status = ?, Description = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?`,
                    [newName, body.category.trim(), body.department.trim(), Number(body.durationDays), body.status, String(body.description || "").trim(), id], function (updateError) {
                    if (updateError) { db.run("ROLLBACK"); return res.status(500).json({ message: "Unable to update template." }); }
                    db.run("UPDATE Employees SET Template = ? WHERE Template = ?", [newName, current.TemplateName], function (employeeError) {
                        if (employeeError) { db.run("ROLLBACK"); return res.status(500).json({ message: "Unable to preserve template assignments." }); }
                        db.run("COMMIT", function (commitError) {
                            if (commitError) return res.status(500).json({ message: "Unable to update template." });
                            res.json({ message: "Template updated successfully." });
                        });
                    });
                });
            });
        });
    });
});

app.put("/api/hr/templates/:id/archive", function (req, res) {
    db.run("UPDATE Templates SET Status = 'Archived', UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?", [req.params.id], function (error) {
        if (error) return res.status(500).json({ message: "Unable to archive template." });
        if (!this.changes) return res.status(404).json({ message: "Template not found." });
        res.json({ message: "Template archived successfully." });
    });
});

app.put("/api/hr/templates/:id/restore", function (req, res) {
    const status = String((req.body || {}).status || "Draft");
    if (["Active", "Draft"].indexOf(status) === -1) return res.status(400).json({ message: "Restore status must be Active or Draft." });
    db.run("UPDATE Templates SET Status = ?, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ? AND Status = 'Archived'", [status, req.params.id], function (error) {
        if (error) return res.status(500).json({ message: "Unable to restore template." });
        if (!this.changes) return res.status(404).json({ message: "Archived template not found." });
        res.json({ message: "Template restored successfully." });
    });
});

app.post("/api/hr/templates/:templateId/steps", function (req, res) {
    const id = Number(req.params.templateId), body = req.body || {}, title = String(body.stepTitle || "").trim(), department = String(body.responsibleDepartment || "").trim(), order = Number(body.stepOrder);
    if (!title || !department || !Number.isInteger(order) || order < 1) return res.status(400).json({ message: "Step title, responsible department, and a valid order are required." });
    db.get("SELECT Status FROM Templates WHERE Id = ?", [id], function (error, template) {
        if (error) return res.status(500).json({ message: "Unable to add onboarding step." });
        if (!template) return res.status(404).json({ message: "Template not found." });
        if (template.Status === "Archived") return res.status(409).json({ message: "Archived templates cannot be edited." });
        db.run(`INSERT INTO TemplateSteps (TemplateId, StepTitle, ResponsibleDepartment, IsRequired, StepOrder) VALUES (?, ?, ?, ?, ?)`, [id, title, department, body.isRequired === false ? 0 : 1, order], function (insertError) {
            if (insertError) return res.status(500).json({ message: "Unable to add onboarding step." });
            res.status(201).json({ message: "Onboarding step added successfully.", step: { id: this.lastID, templateId: id, stepTitle: title, responsibleDepartment: department, isRequired: body.isRequired !== false, stepOrder: order } });
        });
    });
});

app.put("/api/hr/template-steps/:id", function (req, res) {
    const body = req.body || {}, title = String(body.stepTitle || "").trim(), department = String(body.responsibleDepartment || "").trim(), order = Number(body.stepOrder);
    if (!title || !department || !Number.isInteger(order) || order < 1) return res.status(400).json({ message: "Step title, responsible department, and a valid order are required." });
    db.get(`SELECT s.Id, t.Status FROM TemplateSteps s JOIN Templates t ON t.Id = s.TemplateId WHERE s.Id = ?`, [req.params.id], function (error, step) {
        if (error) return res.status(500).json({ message: "Unable to update onboarding step." });
        if (!step) return res.status(404).json({ message: "Template step not found." });
        if (step.Status === "Archived") return res.status(409).json({ message: "Archived templates cannot be edited." });
        db.run(`UPDATE TemplateSteps SET StepTitle = ?, ResponsibleDepartment = ?, IsRequired = ?, StepOrder = ? WHERE Id = ?`, [title, department, body.isRequired === false ? 0 : 1, order, req.params.id], function (updateError) {
            if (updateError) return res.status(500).json({ message: "Unable to update onboarding step." });
            res.json({ message: "Onboarding step updated successfully." });
        });
    });
});

app.delete("/api/hr/template-steps/:id", function (req, res) {
    db.get(`SELECT s.Id, s.TemplateId, t.Status FROM TemplateSteps s JOIN Templates t ON t.Id = s.TemplateId WHERE s.Id = ?`, [req.params.id], function (error, step) {
        if (error) return res.status(500).json({ message: "Unable to remove onboarding step." });
        if (!step) return res.status(404).json({ message: "Template step not found." });
        if (step.Status === "Archived") return res.status(409).json({ message: "Archived templates cannot be edited." });
        db.run("DELETE FROM TemplateSteps WHERE Id = ?", [step.Id], function (deleteError) {
            if (deleteError) return res.status(500).json({ message: "Unable to remove onboarding step." });
            db.run(`UPDATE TemplateSteps SET StepOrder = (SELECT COUNT(*) FROM TemplateSteps prior WHERE prior.TemplateId = ? AND (prior.StepOrder < TemplateSteps.StepOrder OR (prior.StepOrder = TemplateSteps.StepOrder AND prior.Id <= TemplateSteps.Id))) WHERE TemplateId = ?`, [step.TemplateId, step.TemplateId], function (reorderError) {
                if (reorderError) return res.status(500).json({ message: "Step removed, but remaining steps could not be reordered." });
                res.json({ message: "Template step removed successfully." });
            });
        });
    });
});

app.put("/api/hr/templates/:templateId/steps/reorder", function (req, res) {
    const templateId = Number(req.params.templateId), steps = Array.isArray((req.body || {}).steps) ? req.body.steps : [];
    if (!steps.length || steps.some(function (item) { return !Number.isInteger(Number(item.id)) || !Number.isInteger(Number(item.stepOrder)) || Number(item.stepOrder) < 1; })) return res.status(400).json({ message: "Provide valid steps and order values." });
    db.get("SELECT Status FROM Templates WHERE Id = ?", [templateId], function (templateError, template) {
        if (templateError) return res.status(500).json({ message: "Unable to reorder onboarding steps." });
        if (!template) return res.status(404).json({ message: "Template not found." });
        if (template.Status === "Archived") return res.status(409).json({ message: "Archived templates cannot be edited." });
        const ids = steps.map(function (item) { return Number(item.id); });
        db.all(`SELECT Id FROM TemplateSteps WHERE TemplateId = ? AND Id IN (${ids.map(function () { return "?"; }).join(",")})`, [templateId].concat(ids), function (findError, rows) {
            if (findError) return res.status(500).json({ message: "Unable to reorder onboarding steps." });
            if (rows.length !== ids.length) return res.status(400).json({ message: "Every step must belong to this template." });
            db.serialize(function () {
                db.run("BEGIN TRANSACTION");
                let pending = steps.length, failed = false;
                steps.forEach(function (item) {
                    db.run("UPDATE TemplateSteps SET StepOrder = ? WHERE Id = ? AND TemplateId = ?", [Number(item.stepOrder), Number(item.id), templateId], function (updateError) {
                        if (updateError) failed = true;
                        pending -= 1;
                        if (!pending) db.run(failed ? "ROLLBACK" : "COMMIT", function (finishError) {
                            if (failed || finishError) return res.status(500).json({ message: "Unable to reorder onboarding steps." });
                            res.json({ message: "Onboarding steps reordered successfully." });
                        });
                    });
                });
            });
        });
    });
});

app.get("/api/hr/team/:id", function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(404).json({ message: "Employee not found." });
    const sql = HR_EMPLOYEE_SELECT + `
        WHERE e.Id = ? AND LOWER(COALESCE(e.Role, '')) = 'employee' GROUP BY e.Id
    `;
    db.get(sql, [id], function (error, employee) {
        if (error) {
            console.error("HR employee fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load employee information." });
        }
        if (!employee) return res.status(404).json({ message: "Employee not found." });
        res.json({ employee: employee });
    });
});

app.post("/api/hr/team", function (req, res) {
    const body = req.body || {};
    const validationError = validHrEmployeePayload(body, true);
    if (validationError) return res.status(400).json({ message: validationError });
    return createEmployeeWithLoginAccount(body, function (error, result, conflict) {
        if (error) {
            console.error("HR employee and login creation error:", error.message);
            return res.status(500).json({ message: "Unable to save employee information." });
        }
        if (conflict) return res.status(409).json({ message: conflict });
        db.get(HR_EMPLOYEE_SELECT + " WHERE e.Id = ? GROUP BY e.Id", [result.employeeId], function (readError, employee) {
            if (readError) return res.status(500).json({ message: "Employee was created but could not be returned." });
            res.status(201).json({ message: "Employee and login account added successfully.", employee: employee });
        });
    });
    /* Transactional helper returns above. */
    db.get("SELECT Id FROM Employees WHERE LOWER(Email) = LOWER(?) LIMIT 1", [body.email.trim()], function (findError, existing) {
        if (findError) {
            console.error("HR employee email check error:", findError.message);
            return res.status(500).json({ message: "Unable to save employee information." });
        }
        if (existing) return res.status(409).json({ message: "An employee with this email already exists." });
        const sql = `INSERT INTO Employees
            (FullName, Email, Password, Phone, Position, Department, Manager, StartDate, WorkEmail, Role, Template, Status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Employee', ?, ?)`;
        const values = [body.fullName.trim(), body.email.trim(), body.password, body.phone.trim(), body.position.trim(),
            body.department.trim(), String(body.manager || "").trim(), body.startDate, body.workEmail.trim(), body.template.trim(), body.status];
        db.run(sql, values, function (insertError) {
            if (insertError) {
                console.error("HR employee create error:", insertError.message);
                return res.status(500).json({ message: "Unable to save employee information." });
            }
            const employeeId = this.lastID;
            db.get(HR_EMPLOYEE_SELECT + " WHERE e.Id = ? GROUP BY e.Id", [employeeId], function (readError, employee) {
                if (readError) {
                    console.error("HR created employee read error:", readError.message);
                    return res.status(500).json({ message: "Employee was created but could not be returned." });
                }
                res.status(201).json({ message: "Employee added successfully.", employee: employee });
            });
        });
    });
});

app.put("/api/hr/team/:id", function (req, res) {
    const id = Number(req.params.id), body = req.body || {};
    if (!Number.isInteger(id) || id < 1) return res.status(404).json({ message: "Employee not found." });
    const validationError = validHrEmployeePayload(body, false);
    if (validationError) return res.status(400).json({ message: validationError });
    return updateEmployeeWithLoginAccount(id, body, function (error, result, conflict) {
        if (error) {
            console.error("HR employee and login update error:", error.message);
            return res.status(500).json({ message: "Unable to save employee information." });
        }
        if (conflict === "not_found") return res.status(404).json({ message: "Employee not found." });
        if (conflict) return res.status(409).json({ message: conflict });
        db.get(HR_EMPLOYEE_SELECT + " WHERE e.Id = ? GROUP BY e.Id", [result.id], function (readError, updated) {
            if (readError) return res.status(500).json({ message: "Employee was updated but could not be returned." });
            res.json({ message: "Employee and login account updated successfully.", employee: updated });
        });
    });
    /* Transactional helper returns above. */
    db.get("SELECT Id FROM Employees WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'", [id], function (findError, employee) {
        if (findError) {
            console.error("HR employee update lookup error:", findError.message);
            return res.status(500).json({ message: "Unable to save employee information." });
        }
        if (!employee) return res.status(404).json({ message: "Employee not found." });
        db.get("SELECT Id FROM Employees WHERE LOWER(Email) = LOWER(?) AND Id <> ? LIMIT 1", [body.email.trim(), id], function (emailError, duplicate) {
            if (emailError) return res.status(500).json({ message: "Unable to save employee information." });
            if (duplicate) return res.status(409).json({ message: "An employee with this email already exists." });
            const sql = `UPDATE Employees SET FullName = ?, Email = ?, Phone = ?, Position = ?, Department = ?,
                         Manager = ?, StartDate = ?, WorkEmail = ?, Role = 'Employee', Template = ?, Status = ?
                         WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'`;
            const values = [body.fullName.trim(), body.email.trim(), body.phone.trim(), body.position.trim(), body.department.trim(),
                String(body.manager || "").trim(), body.startDate, body.workEmail.trim(), body.template.trim(), body.status, id];
            db.run(sql, values, function (updateError) {
                if (updateError) {
                    console.error("HR employee update error:", updateError.message);
                    return res.status(500).json({ message: "Unable to save employee information." });
                }
                db.get(HR_EMPLOYEE_SELECT + " WHERE e.Id = ? GROUP BY e.Id", [id], function (readError, updated) {
                    if (readError) return res.status(500).json({ message: "Employee was updated but could not be returned." });
                    res.json({ message: "Employee onboarding information updated successfully.", employee: updated });
                });
            });
        });
    });
});

function hrWorkflowTaskMatches(task, employee, validEmployeeIds) {
    if (Number(task.EmployeeId) === Number(employee.Id)) return true;
    const hasValidEmployee = validEmployeeIds.has(Number(task.EmployeeId));
    return !hasValidEmployee && String(task.EmployeeName || "").trim() === String(employee.FullName || "").trim();
}

function buildHrWorkflow(employee, tasks, today) {
    const totalTasks = tasks.length;
    const completedTasks = tasks.filter(function (task) { return task.Status === "Completed"; }).length;
    const pendingTasks = tasks.filter(function (task) { return task.Status === "Pending"; }).length;
    const inProgressTasks = tasks.filter(function (task) { return task.Status === "In Progress"; }).length;
    const overdueTasks = tasks.filter(function (task) {
        return task.Status !== "Completed" && String(task.DueDate || "").slice(0, 10) < today;
    }).length;
    let progress = totalTasks ? Math.round((completedTasks / totalTasks) * 100) :
        employee.Status === "Completed" ? 100 : employee.Status === "In Progress" ? 60 : employee.Status === "Not Started" ? 0 : 25;
    const hrKeywords = ["document", "contract", "policy", "hr", "profile", "payroll", "employment"];
    const hasPendingHrTask = tasks.some(function (task) {
        const title = String(task.Title || "").toLowerCase();
        return task.Status !== "Completed" && hrKeywords.some(function (keyword) { return title.includes(keyword); });
    });
    const needsAttention = overdueTasks > 0 ||
        (employee.Status === "In Progress" && totalTasks === 0) ||
        (employee.Status === "Not Started" && String(employee.StartDate || "").slice(0, 10) < today) ||
        hasPendingHrTask;
    return {
        employeeId: employee.Id, employeeName: employee.FullName, email: employee.Email,
        position: employee.Position, department: employee.Department, manager: employee.Manager || "",
        template: employee.Template, startDate: employee.StartDate, status: employee.Status,
        progress: progress, totalTasks: totalTasks, pendingTasks: pendingTasks,
        inProgressTasks: inProgressTasks, completedTasks: completedTasks,
        overdueTasks: overdueTasks, needsAttention: needsAttention
    };
}

app.get("/api/hr/workflows", function (req, res) {
    db.all(`SELECT Id, FullName, Email, Position, Department, Manager, StartDate, Template, Status
            FROM Employees WHERE LOWER(COALESCE(Role, '')) = 'employee'
            ORDER BY date(StartDate) ASC, FullName ASC`, [], function (employeeError, employeeRows) {
        if (employeeError) {
            console.error("HR workflows employees error:", employeeError.message);
            return res.status(500).json({ message: "Unable to load onboarding workflows." });
        }
        db.all(`SELECT Id, EmployeeId, EmployeeName, Title, Department, Priority, DueDate, Status, CreatedAt
                FROM Tasks ORDER BY date(DueDate) ASC, Id ASC`, [], function (taskError, taskRows) {
            if (taskError) {
                console.error("HR workflows tasks error:", taskError.message);
                return res.status(500).json({ message: "Unable to load onboarding workflows." });
            }
            const today = new Date().toISOString().slice(0, 10);
            const validIds = new Set(employeeRows.map(function (employee) { return Number(employee.Id); }));
            const workflows = employeeRows.map(function (employee) {
                const tasks = taskRows.filter(function (task) { return hrWorkflowTaskMatches(task, employee, validIds); });
                return buildHrWorkflow(employee, tasks, today);
            });
            res.json({
                summary: {
                    totalWorkflows: workflows.length,
                    notStarted: workflows.filter(function (item) { return item.status === "Not Started"; }).length,
                    inProgress: workflows.filter(function (item) { return item.status === "In Progress"; }).length,
                    completed: workflows.filter(function (item) { return item.status === "Completed"; }).length,
                    needsAttention: workflows.filter(function (item) { return item.needsAttention; }).length
                },
                workflows: workflows
            });
        });
    });
});

app.get("/api/hr/workflows/:employeeId", function (req, res) {
    const employeeId = Number(req.params.employeeId);
    if (!Number.isInteger(employeeId) || employeeId < 1) return res.status(404).json({ message: "Employee workflow not found." });
    db.get(`SELECT Id, FullName, Email, Position, Department, Manager, StartDate, Template, Status
            FROM Employees WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'`, [employeeId], function (employeeError, employee) {
        if (employeeError) return res.status(500).json({ message: "Unable to load workflow details." });
        if (!employee) return res.status(404).json({ message: "Employee workflow not found." });
        db.all(`SELECT Id AS id, Title AS title, Department AS department, Priority AS priority,
                       DueDate AS dueDate, Status AS status, CreatedAt AS createdAt
                FROM Tasks WHERE EmployeeId = ? OR ((EmployeeId IS NULL OR EmployeeId = 0) AND EmployeeName = ?)
                ORDER BY date(DueDate) ASC, Id ASC`, [employeeId, employee.FullName], function (taskError, tasks) {
            if (taskError) return res.status(500).json({ message: "Unable to load workflow details." });
            db.get(`SELECT Id AS id, TemplateName AS templateName, Category AS category,
                           Department AS department, DurationDays AS durationDays
                    FROM Templates WHERE TemplateName = ? ORDER BY Id LIMIT 1`, [employee.Template], function (templateError, template) {
                if (templateError) {
                    console.error("HR workflow template detail error:", templateError.message);
                    template = null;
                }
                const sendResponse = function (steps) {
                    const today = new Date().toISOString().slice(0, 10);
                    const normalizedEmployee = { Id: employee.Id, FullName: employee.FullName, Email: employee.Email,
                        Position: employee.Position, Department: employee.Department, Manager: employee.Manager,
                        StartDate: employee.StartDate, Template: employee.Template, Status: employee.Status };
                    const rawTasks = tasks.map(function (task) { return { Status: task.status, DueDate: task.dueDate }; });
                    const workflow = buildHrWorkflow(normalizedEmployee, rawTasks, today);
                    res.json({
                        employee: { id: employee.Id, fullName: employee.FullName, email: employee.Email,
                            position: employee.Position, department: employee.Department, manager: employee.Manager || "",
                            startDate: employee.StartDate, template: employee.Template, status: employee.Status, progress: workflow.progress },
                        template: template || null,
                        summary: { totalTasks: workflow.totalTasks, pendingTasks: workflow.pendingTasks,
                            inProgressTasks: workflow.inProgressTasks, completedTasks: workflow.completedTasks, overdueTasks: workflow.overdueTasks },
                        tasks: tasks, steps: steps || []
                    });
                };
                if (!template) return sendResponse([]);
                db.all(`SELECT Id AS id, StepTitle AS stepTitle, ResponsibleDepartment AS responsibleDepartment,
                               IsRequired AS isRequired, StepOrder AS stepOrder
                        FROM TemplateSteps WHERE TemplateId = ? ORDER BY StepOrder ASC, Id ASC`, [template.id], function (stepsError, steps) {
                    if (stepsError) {
                        console.error("HR workflow steps detail error:", stepsError.message);
                        return sendResponse([]);
                    }
                    sendResponse(steps);
                });
            });
        });
    });
});

app.put("/api/hr/workflows/:employeeId/status", function (req, res) {
    const employeeId = Number(req.params.employeeId), status = String((req.body || {}).status || "");
    if (!["Not Started", "In Progress", "Completed"].includes(status)) return res.status(400).json({ message: "Invalid onboarding status." });
    db.get("SELECT Id, FullName FROM Employees WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'", [employeeId], function (findError, employee) {
        if (findError) return res.status(500).json({ message: "Unable to update workflow status." });
        if (!employee) return res.status(404).json({ message: "Employee workflow not found." });
        const update = function () {
            db.run("UPDATE Employees SET Status = ? WHERE Id = ? AND LOWER(Role) = 'employee'", [status, employeeId], function (error) {
                if (error) return res.status(500).json({ message: "Unable to update workflow status." });
                res.json({ message: "Workflow status updated successfully.", employeeId: employeeId, status: status });
            });
        };
        if (status !== "Completed") return update();
        db.get(`SELECT COUNT(*) AS count FROM Tasks
                WHERE (EmployeeId = ? OR ((EmployeeId IS NULL OR EmployeeId = 0) AND EmployeeName = ?))
                  AND Status <> 'Completed'`, [employeeId, employee.FullName], function (taskError, row) {
            if (taskError) return res.status(500).json({ message: "Unable to validate workflow tasks." });
            if (row.count > 0) return res.status(409).json({
                message: "The workflow cannot be completed while onboarding tasks are still unfinished.", unfinishedTasks: row.count
            });
            update();
        });
    });
});

app.put("/api/hr/workflows/:employeeId/template", function (req, res) {
    const employeeId = Number(req.params.employeeId), templateName = String((req.body || {}).template || "").trim();
    db.get("SELECT Id, Status FROM Employees WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'", [employeeId], function (employeeError, employee) {
        if (employeeError) return res.status(500).json({ message: "Unable to update onboarding template." });
        if (!employee) return res.status(404).json({ message: "Employee workflow not found." });
        if (employee.Status === "Completed") return res.status(409).json({ message: "A completed workflow cannot change templates." });
        db.get("SELECT Id FROM Templates WHERE TemplateName = ? AND Status = 'Active' LIMIT 1", [templateName], function (templateError, template) {
            if (templateError) return res.status(500).json({ message: "Unable to update onboarding template." });
            if (!template) return res.status(404).json({ message: "Template not found." });
            db.run("UPDATE Employees SET Template = ? WHERE Id = ? AND LOWER(Role) = 'employee'", [templateName, employeeId], function (error) {
                if (error) return res.status(500).json({ message: "Unable to update onboarding template." });
                res.json({ message: "Onboarding template updated successfully.", employeeId: employeeId, template: templateName });
            });
        });
    });
});

app.post("/api/hr/workflows/:employeeId/start", function (req, res) {
    const employeeId = Number(req.params.employeeId);
    db.get(`SELECT Id, FullName, StartDate, Template, Status FROM Employees
            WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'`, [employeeId], function (employeeError, employee) {
        if (employeeError) return res.status(500).json({ message: "Unable to start onboarding." });
        if (!employee) return res.status(404).json({ message: "Employee workflow not found." });
        if (!String(employee.Template || "").trim()) return res.status(400).json({ message: "Assign an onboarding template before starting." });
        db.get("SELECT Id FROM Templates WHERE TemplateName = ? AND Status = 'Active' LIMIT 1", [employee.Template], function (templateError, template) {
            if (templateError) return res.status(500).json({ message: "Unable to start onboarding." });
            if (!template) return res.status(404).json({ message: "Template not found." });
            db.all(`SELECT StepTitle, ResponsibleDepartment, StepOrder FROM TemplateSteps
                    WHERE TemplateId = ? ORDER BY StepOrder ASC, Id ASC`, [template.Id], function (stepsError, steps) {
                if (stepsError) return res.status(500).json({ message: "Unable to start onboarding." });
                db.serialize(function () {
                    db.run("BEGIN TRANSACTION");
                    let pending = steps.length, tasksCreated = 0, failed = false;
                    const finish = function () {
                        if (pending > 0) return;
                        if (failed) return db.run("ROLLBACK", function () { res.status(500).json({ message: "Unable to start onboarding." }); });
                        db.run("UPDATE Employees SET Status = 'In Progress' WHERE Id = ? AND LOWER(Role) = 'employee'", [employeeId], function (updateError) {
                            if (updateError) return db.run("ROLLBACK", function () { res.status(500).json({ message: "Unable to start onboarding." }); });
                            db.run("COMMIT", function (commitError) {
                                if (commitError) return res.status(500).json({ message: "Unable to start onboarding." });
                                res.json({ message: employee.Status === "In Progress" ? "Onboarding is already in progress; existing tasks were kept." : "Onboarding started successfully.", tasksCreated: tasksCreated });
                            });
                        });
                    };
                    if (!steps.length) return finish();
                    const baseText = String(employee.StartDate || new Date().toISOString().slice(0, 10)).slice(0, 10);
                    steps.forEach(function (step) {
                        db.get("SELECT Id FROM Tasks WHERE EmployeeId = ? AND Title = ? LIMIT 1", [employeeId, step.StepTitle], function (findError, existing) {
                            if (findError) { failed = true; pending -= 1; return finish(); }
                            if (existing) { pending -= 1; return finish(); }
                            const dueDate = new Date(baseText + "T00:00:00Z");
                            dueDate.setUTCDate(dueDate.getUTCDate() + Math.max(0, Number(step.StepOrder || 1) - 1));
                            db.run(`INSERT INTO Tasks (EmployeeId, Title, EmployeeName, Department, Priority, DueDate, Status)
                                    VALUES (?, ?, ?, ?, 'Medium', ?, 'Pending')`,
                                [employeeId, step.StepTitle, employee.FullName, step.ResponsibleDepartment, dueDate.toISOString().slice(0, 10)], function (insertError) {
                                    if (insertError) failed = true; else tasksCreated += 1;
                                    pending -= 1; finish();
                                });
                        });
                    });
                });
            });
        });
    });
});

const HR_TASK_STATUSES = ["Pending", "In Progress", "Completed"];
const HR_TASK_PRIORITIES = ["Low", "Medium", "High", "Urgent"];
const HR_TASK_KEYWORDS = ["document", "contract", "policy", "hr", "profile", "employment", "payroll", "bank", "onboarding", "orientation"];

function normalizeHrTask(task, employee, today) {
    const title = String(task.Title || "");
    const department = String(task.Department || "");
    return {
        id: task.Id, employeeId: employee.Id, employeeName: employee.FullName,
        position: employee.Position, employeeDepartment: employee.Department,
        title: title, department: department, priority: task.Priority,
        dueDate: task.DueDate, status: task.Status, createdAt: task.CreatedAt,
        isOverdue: task.Status !== "Completed" && String(task.DueDate || "").slice(0, 10) < today,
        isHrTask: department.toLowerCase() === "hr" || HR_TASK_KEYWORDS.some(function (keyword) {
            return title.toLowerCase().includes(keyword);
        })
    };
}

function findHrTask(taskId, callback) {
    db.get("SELECT * FROM Tasks WHERE Id = ?", [taskId], function (taskError, task) {
        if (taskError || !task) return callback(taskError, null);
        db.get(`SELECT Id, FullName, Position, Department FROM Employees
                WHERE Id = ? AND LOWER(COALESCE(Role, '')) = 'employee'`, [task.EmployeeId], function (employeeError, employee) {
            if (employeeError) return callback(employeeError, null);
            if (employee) return callback(null, normalizeHrTask(task, employee, new Date().toISOString().slice(0, 10)));
            db.get(`SELECT Id, FullName, Position, Department FROM Employees
                    WHERE FullName = ? AND LOWER(COALESCE(Role, '')) = 'employee'
                    ORDER BY Id LIMIT 1`, [task.EmployeeName], function (fallbackError, fallbackEmployee) {
                callback(fallbackError, fallbackEmployee ? normalizeHrTask(task, fallbackEmployee, new Date().toISOString().slice(0, 10)) : null);
            });
        });
    });
}

function validateHrTaskPayload(body) {
    if (!Number.isInteger(Number(body.employeeId)) || Number(body.employeeId) < 1 ||
        !String(body.title || "").trim() || !String(body.department || "").trim() ||
        !String(body.priority || "").trim() || !String(body.dueDate || "").trim() || !String(body.status || "").trim()) {
        return "Employee, title, department, priority, due date, and status are required.";
    }
    const title = String(body.title).trim();
    if (title.length < 3 || title.length > 150) return "Task title must be between 3 and 150 characters.";
    if (!HR_TASK_PRIORITIES.includes(body.priority)) return "Invalid task priority.";
    if (!HR_TASK_STATUSES.includes(body.status)) return "Invalid task status.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate))) return "A valid due date is required.";
    return "";
}

app.get("/api/hr/tasks", function (req, res) {
    db.all(`SELECT Id, FullName, Position, Department FROM Employees
            WHERE LOWER(COALESCE(Role, '')) = 'employee' ORDER BY Id`, [], function (employeeError, employeeRows) {
        if (employeeError) return res.status(500).json({ message: "Unable to load onboarding tasks." });
        db.all("SELECT * FROM Tasks ORDER BY date(DueDate) ASC, Id ASC", [], function (taskError, taskRows) {
            if (taskError) {
                console.error("HR tasks fetch error:", taskError.message);
                return res.status(500).json({ message: "Unable to load onboarding tasks." });
            }
            const byId = new Map(employeeRows.map(function (employee) { return [Number(employee.Id), employee]; }));
            const byName = new Map();
            employeeRows.forEach(function (employee) { if (!byName.has(employee.FullName)) byName.set(employee.FullName, employee); });
            const today = new Date().toISOString().slice(0, 10);
            const tasks = taskRows.map(function (task) {
                const employee = byId.get(Number(task.EmployeeId)) || byName.get(task.EmployeeName);
                return employee ? normalizeHrTask(task, employee, today) : null;
            }).filter(Boolean);
            res.json({
                summary: {
                    totalTasks: tasks.length,
                    pending: tasks.filter(function (task) { return task.status === "Pending"; }).length,
                    inProgress: tasks.filter(function (task) { return task.status === "In Progress"; }).length,
                    completed: tasks.filter(function (task) { return task.status === "Completed"; }).length,
                    overdue: tasks.filter(function (task) { return task.isOverdue; }).length,
                    hrTasks: tasks.filter(function (task) { return task.isHrTask; }).length
                },
                tasks: tasks
            });
        });
    });
});

app.get("/api/hr/tasks/:id", function (req, res) {
    findHrTask(Number(req.params.id), function (error, task) {
        if (error) {
            console.error("HR task detail error:", error.message);
            return res.status(500).json({ message: "Unable to load task details." });
        }
        if (!task) return res.status(404).json({ message: "Task not found." });
        res.json({ task: task });
    });
});

app.post("/api/hr/tasks", function (req, res) {
    const body = req.body || {}, validationError = validateHrTaskPayload(body);
    if (validationError) return res.status(400).json({ message: validationError });
    db.get(`SELECT Id, FullName FROM Employees WHERE Id = ?
            AND LOWER(COALESCE(Role, '')) = 'employee'`, [Number(body.employeeId)], function (employeeError, employee) {
        if (employeeError) return res.status(500).json({ message: "Unable to save task information." });
        if (!employee) return res.status(404).json({ message: "Employee not found." });
        db.run(`INSERT INTO Tasks (EmployeeId, EmployeeName, Title, Department, Priority, DueDate, Status)
                VALUES (?, ?, ?, ?, ?, ?, ?)`, [employee.Id, employee.FullName, String(body.title).trim(),
            String(body.department).trim(), body.priority, body.dueDate, body.status], function (insertError) {
            if (insertError) return res.status(500).json({ message: "Unable to save task information." });
            findHrTask(this.lastID, function (readError, task) {
                if (readError) return res.status(500).json({ message: "Task was created but could not be returned." });
                res.status(201).json({ message: "Task created successfully.", task: task });
            });
        });
    });
});

app.put("/api/hr/tasks/:id", function (req, res) {
    const taskId = Number(req.params.id), body = req.body || {}, validationError = validateHrTaskPayload(body);
    if (validationError) return res.status(400).json({ message: validationError });
    findHrTask(taskId, function (taskError, existingTask) {
        if (taskError) return res.status(500).json({ message: "Unable to save task information." });
        if (!existingTask) return res.status(404).json({ message: "Task not found." });
        db.get(`SELECT Id, FullName FROM Employees WHERE Id = ?
                AND LOWER(COALESCE(Role, '')) = 'employee'`, [Number(body.employeeId)], function (employeeError, employee) {
            if (employeeError) return res.status(500).json({ message: "Unable to save task information." });
            if (!employee) return res.status(404).json({ message: "Employee not found." });
            db.run(`UPDATE Tasks SET EmployeeId = ?, EmployeeName = ?, Title = ?, Department = ?,
                    Priority = ?, DueDate = ?, Status = ? WHERE Id = ?`, [employee.Id, employee.FullName,
                String(body.title).trim(), String(body.department).trim(), body.priority, body.dueDate, body.status, taskId], function (updateError) {
                if (updateError) return res.status(500).json({ message: "Unable to save task information." });
                findHrTask(taskId, function (readError, task) {
                    if (readError) return res.status(500).json({ message: "Task was updated but could not be returned." });
                    res.json({ message: "Task updated successfully.", task: task });
                });
            });
        });
    });
});

app.put("/api/hr/tasks/:id/status", function (req, res) {
    const taskId = Number(req.params.id), status = String((req.body || {}).status || "");
    if (!HR_TASK_STATUSES.includes(status)) return res.status(400).json({ message: "Invalid task status." });
    findHrTask(taskId, function (findError, task) {
        if (findError) return res.status(500).json({ message: "Unable to update task status." });
        if (!task) return res.status(404).json({ message: "Task not found." });
        db.run("UPDATE Tasks SET Status = ? WHERE Id = ?", [status, taskId], function (error) {
            if (error) return res.status(500).json({ message: "Unable to update task status." });
            res.json({ message: "Task status updated successfully." });
        });
    });
});

app.get("/api/hr/documents", function (req, res) {
    const sql = `
        SELECT e.Id AS employeeId, e.FullName AS employeeName, e.Email AS employeeEmail,
               e.Position AS position, e.Department AS department,
               r.Id AS requirementId, r.DocumentName AS documentName, r.Description AS description,
               r.IsRequired AS isRequired, r.AllowedExtensions AS allowedExtensions,
               r.MaxFileSizeMB AS maxFileSizeMB, r.DisplayOrder AS displayOrder,
               d.Id AS documentId, d.OriginalFileName AS originalFileName, d.MimeType AS mimeType,
               d.FileSize AS fileSize, CASE WHEN d.Id IS NULL THEN 'Missing' ELSE d.Status END AS status,
               d.RejectionReason AS rejectionReason, d.UploadedAt AS uploadedAt, d.UpdatedAt AS updatedAt
        FROM Employees e CROSS JOIN DocumentRequirements r
        LEFT JOIN EmployeeDocuments d ON d.EmployeeId = e.Id AND d.RequirementId = r.Id
        WHERE LOWER(COALESCE(e.Role, '')) = 'employee' AND r.IsActive = 1
        ORDER BY e.FullName ASC, r.DisplayOrder ASC, r.Id ASC
    `;
    db.all(sql, [], function (error, rows) {
        if (error) {
            console.error("HR documents fetch error:", error.message);
            return res.status(500).json({ message: "Unable to load employee documents." });
        }
        const documents = rows.map(function (row) {
            return Object.assign({}, row, { isRequired: Boolean(row.isRequired) });
        });
        const employeeMap = new Map();
        documents.forEach(function (item) {
            if (!employeeMap.has(item.employeeId)) employeeMap.set(item.employeeId, {
                employeeId: item.employeeId, employeeName: item.employeeName, position: item.position,
                department: item.department, requiredDocuments: 0, submittedDocuments: 0,
                approvedDocuments: 0, pendingDocuments: 0, rejectedDocuments: 0, missingDocuments: 0
            });
            if (!item.isRequired) return;
            const completion = employeeMap.get(item.employeeId);
            completion.requiredDocuments += 1;
            if (item.documentId !== null) completion.submittedDocuments += 1;
            if (item.status === "Approved") completion.approvedDocuments += 1;
            if (item.status === "Pending Review") completion.pendingDocuments += 1;
            if (item.status === "Rejected") completion.rejectedDocuments += 1;
            if (item.status === "Missing") completion.missingDocuments += 1;
        });
        const employeeCompletion = Array.from(employeeMap.values()).map(function (item) {
            item.completionPercentage = item.requiredDocuments ? Math.round(item.submittedDocuments / item.requiredDocuments * 100) : 100;
            item.approvalPercentage = item.requiredDocuments ? Math.round(item.approvedDocuments / item.requiredDocuments * 100) : 100;
            return item;
        });
        const pendingDocuments = documents.filter(function (item) { return item.status === "Pending Review"; })
            .sort(function (a, b) { return String(a.uploadedAt).localeCompare(String(b.uploadedAt)); })
            .map(function (item) {
                return { documentId: item.documentId, employeeId: item.employeeId, employeeName: item.employeeName,
                    position: item.position, department: item.department, documentName: item.documentName,
                    originalFileName: item.originalFileName, fileSize: item.fileSize,
                    uploadedAt: item.uploadedAt, status: item.status };
            });
        res.json({
            summary: {
                totalRequirements: documents.length,
                submitted: documents.filter(function (item) { return item.documentId !== null; }).length,
                pendingReview: documents.filter(function (item) { return item.status === "Pending Review"; }).length,
                approved: documents.filter(function (item) { return item.status === "Approved"; }).length,
                rejected: documents.filter(function (item) { return item.status === "Rejected"; }).length,
                missing: documents.filter(function (item) { return item.status === "Missing"; }).length,
                employeesWithMissingDocs: employeeCompletion.filter(function (item) { return item.missingDocuments > 0; }).length
            },
            documents: documents,
            pendingDocuments: pendingDocuments,
            employeeCompletion: employeeCompletion
        });
    });
});

app.get("/api/hr/documents/:documentId", function (req, res) {
    const documentId = Number(req.params.documentId);
    const sql = `
        SELECT e.Id AS employeeId, e.FullName AS employeeName, e.Email AS employeeEmail,
               e.Position AS position, e.Department AS department, e.Manager AS manager, e.StartDate AS startDate,
               r.Id AS requirementId, r.DocumentName AS documentName, r.Description AS description,
               r.IsRequired AS isRequired, r.AllowedExtensions AS allowedExtensions, r.MaxFileSizeMB AS maxFileSizeMB,
               d.Id AS documentId, d.OriginalFileName AS originalFileName, d.MimeType AS mimeType,
               d.FileSize AS fileSize, d.Status AS status, d.RejectionReason AS rejectionReason,
               d.UploadedAt AS uploadedAt, d.UpdatedAt AS updatedAt
        FROM EmployeeDocuments d JOIN Employees e ON e.Id = d.EmployeeId
        JOIN DocumentRequirements r ON r.Id = d.RequirementId
        WHERE d.Id = ? AND LOWER(COALESCE(e.Role, '')) = 'employee'
    `;
    db.get(sql, [Number.isInteger(documentId) ? documentId : -1], function (error, row) {
        if (error) return res.status(500).json({ message: "Unable to load document details." });
        if (!row) return res.status(404).json({ message: "Document not found." });
        row.isRequired = Boolean(row.isRequired);
        res.json({ document: row });
    });
});

app.get("/api/hr/documents/:documentId/download", function (req, res) {
    const documentId = Number(req.params.documentId);
    db.get(`SELECT d.OriginalFileName, d.FilePath FROM EmployeeDocuments d
            JOIN Employees e ON e.Id = d.EmployeeId
            WHERE d.Id = ? AND LOWER(COALESCE(e.Role, '')) = 'employee'`,
        [Number.isInteger(documentId) ? documentId : -1], function (error, document) {
            if (error) return res.status(500).json({ message: "Unable to open the selected document." });
            if (!document) return res.status(404).json({ message: "Document not found." });
            const resolvedPath = path.resolve(document.FilePath);
            const uploadsRoot = path.resolve(uploadsDirectory) + path.sep;
            if (!resolvedPath.startsWith(uploadsRoot) || !fs.existsSync(resolvedPath)) {
                return res.status(404).json({ message: "Uploaded file could not be found." });
            }
            res.download(resolvedPath, document.OriginalFileName);
        });
});

app.put("/api/hr/documents/:documentId/review", function (req, res) {
    const documentId = Number(req.params.documentId), status = String((req.body || {}).status || "");
    const reason = String((req.body || {}).rejectionReason || "").trim();
    if (!["Approved", "Rejected", "Pending Review"].includes(status)) {
        return res.status(400).json({ message: "Invalid document review status." });
    }
    if (status === "Rejected" && reason.length < 5) {
        return res.status(400).json({ message: "A rejection reason is required." });
    }
    db.get(`SELECT d.Id FROM EmployeeDocuments d JOIN Employees e ON e.Id = d.EmployeeId
            WHERE d.Id = ? AND LOWER(COALESCE(e.Role, '')) = 'employee'`,
        [Number.isInteger(documentId) ? documentId : -1], function (findError, document) {
            if (findError) return res.status(500).json({ message: "Unable to review the document." });
            if (!document) return res.status(404).json({ message: "Document not found." });
            const rejectionReason = status === "Rejected" ? reason : null;
            db.run(`UPDATE EmployeeDocuments SET Status = ?, RejectionReason = ?, UpdatedAt = CURRENT_TIMESTAMP
                    WHERE Id = ?`, [status, rejectionReason, document.Id], function (updateError) {
                if (updateError) return res.status(500).json({ message: "Unable to review the document." });
                res.json({
                    message: status === "Approved" ? "Document approved successfully." :
                        status === "Rejected" ? "Document rejected successfully." : "Document review updated successfully.",
                    document: { documentId: document.Id, status: status, rejectionReason: rejectionReason }
                });
            });
        });
});

app.get("/api/hr/analytics", function (req, res) {
    const all = function (sql, params) {
        return new Promise(function (resolve, reject) {
            db.all(sql, params || [], function (error, rows) { error ? reject(error) : resolve(rows || []); });
        });
    };
    const today = new Date().toISOString().slice(0, 10);
    const soonDate = new Date(today + "T00:00:00Z"); soonDate.setUTCDate(soonDate.getUTCDate() + 14);
    const soon = soonDate.toISOString().slice(0, 10);
    const reviewCutoffDate = new Date(); reviewCutoffDate.setUTCDate(reviewCutoffDate.getUTCDate() - 3);
    const reviewCutoff = reviewCutoffDate.toISOString().slice(0, 10);
    Promise.all([
        all(`SELECT Id, FullName, Email, Position, Department, Manager, StartDate, Template, Status
             FROM Employees WHERE LOWER(COALESCE(Role, '')) = 'employee' ORDER BY FullName ASC`),
        all("SELECT Id, EmployeeId, EmployeeName, Title, Department, Priority, DueDate, Status, CreatedAt FROM Tasks"),
        all(`SELECT d.Id, d.EmployeeId, d.RequirementId, d.Status, d.UploadedAt, d.UpdatedAt
             FROM EmployeeDocuments d JOIN Employees e ON e.Id = d.EmployeeId
             WHERE LOWER(COALESCE(e.Role, '')) = 'employee'`),
        all("SELECT Id, IsRequired FROM DocumentRequirements WHERE IsActive = 1")
    ]).then(function (results) {
        const employees = results[0], taskRows = results[1], documentRows = results[2], requirements = results[3];
        const validIds = new Set(employees.map(function (employee) { return Number(employee.Id); }));
        const requiredIds = requirements.filter(function (item) { return Number(item.IsRequired) === 1; }).map(function (item) { return Number(item.Id); });
        const hrKeywords = ["document", "contract", "policy", "hr", "profile", "employment", "payroll", "bank", "onboarding", "orientation"];
        const taskMap = new Map(), documentMap = new Map();
        employees.forEach(function (employee) { taskMap.set(employee.Id, []); documentMap.set(employee.Id, []); });
        taskRows.forEach(function (task) {
            let employee = employees.find(function (item) { return Number(item.Id) === Number(task.EmployeeId); });
            if (!employee && !validIds.has(Number(task.EmployeeId))) {
                employee = employees.find(function (item) { return item.FullName === task.EmployeeName; });
            }
            if (employee) taskMap.get(employee.Id).push(task);
        });
        documentRows.forEach(function (document) {
            if (documentMap.has(document.EmployeeId)) documentMap.get(document.EmployeeId).push(document);
        });
        const employeeProgress = employees.map(function (employee) {
            const tasks = taskMap.get(employee.Id), docs = documentMap.get(employee.Id);
            const completedTasks = tasks.filter(function (task) { return task.Status === "Completed"; }).length;
            const pendingTasks = tasks.filter(function (task) { return task.Status === "Pending"; }).length;
            const inProgressTasks = tasks.filter(function (task) { return task.Status === "In Progress"; }).length;
            const overdueTasks = tasks.filter(function (task) { return task.Status !== "Completed" && String(task.DueDate).slice(0, 10) < today; }).length;
            const pendingDocuments = docs.filter(function (document) { return document.Status === "Pending Review"; }).length;
            const rejectedDocuments = docs.filter(function (document) { return document.Status === "Rejected"; }).length;
            const submittedRequiredIds = new Set(docs.filter(function (document) { return requiredIds.includes(Number(document.RequirementId)); })
                .map(function (document) { return Number(document.RequirementId); }));
            const missingRequiredDocuments = requiredIds.filter(function (id) { return !submittedRequiredIds.has(id); }).length;
            const pendingHrTasks = tasks.filter(function (task) {
                const title = String(task.Title || "").toLowerCase();
                return task.Status !== "Completed" && (String(task.Department || "").toLowerCase() === "hr" ||
                    hrKeywords.some(function (keyword) { return title.includes(keyword); }));
            }).length;
            const staleReviews = docs.filter(function (document) {
                return document.Status === "Pending Review" && String(document.UploadedAt || "").slice(0, 10) < reviewCutoff;
            }).length;
            const totalTasks = tasks.length;
            const progress = totalTasks ? Math.round(completedTasks / totalTasks * 100) :
                employee.Status === "Completed" ? 100 : employee.Status === "In Progress" ? 60 : employee.Status === "Not Started" ? 0 : 25;
            const needsAttention = overdueTasks > 0 || rejectedDocuments > 0 || missingRequiredDocuments > 0 ||
                (employee.Status === "Not Started" && String(employee.StartDate).slice(0, 10) < today) || pendingHrTasks > 0 || staleReviews > 0;
            return {
                employeeId: employee.Id, fullName: employee.FullName, position: employee.Position,
                department: employee.Department, manager: employee.Manager || "", template: employee.Template,
                startDate: employee.StartDate, status: employee.Status, progress: progress,
                totalTasks: totalTasks, completedTasks: completedTasks, pendingTasks: pendingTasks,
                inProgressTasks: inProgressTasks, overdueTasks: overdueTasks,
                submittedDocuments: docs.length, pendingDocuments: pendingDocuments,
                rejectedDocuments: rejectedDocuments, missingRequiredDocuments: missingRequiredDocuments,
                pendingHrTasks: pendingHrTasks, staleReviews: staleReviews, needsAttention: needsAttention
            };
        });
        const onboardingCount = function (status) { return employeeProgress.filter(function (item) { return item.status === status; }).length; };
        const allTasks = employeeProgress.reduce(function (sum, item) { return sum + item.totalTasks; }, 0);
        const completedTasks = employeeProgress.reduce(function (sum, item) { return sum + item.completedTasks; }, 0);
        const pendingTasks = employeeProgress.reduce(function (sum, item) { return sum + item.pendingTasks; }, 0);
        const inProgressTasks = employeeProgress.reduce(function (sum, item) { return sum + item.inProgressTasks; }, 0);
        const overdueTasks = employeeProgress.reduce(function (sum, item) { return sum + item.overdueTasks; }, 0);
        const pendingDocumentReviews = documentRows.filter(function (item) { return item.Status === "Pending Review"; }).length;
        const approvedDocuments = documentRows.filter(function (item) { return item.Status === "Approved"; }).length;
        const rejectedDocuments = documentRows.filter(function (item) { return item.Status === "Rejected"; }).length;
        const missingRequiredDocuments = employeeProgress.reduce(function (sum, item) { return sum + item.missingRequiredDocuments; }, 0);
        const percentage = function (count, total) { return total ? Math.round(count / total * 100) : 0; };
        const departmentNames = Array.from(new Set(employeeProgress.map(function (item) { return item.department || "Unassigned"; }))).sort();
        const departmentBreakdown = departmentNames.map(function (department) {
            const records = employeeProgress.filter(function (item) { return (item.department || "Unassigned") === department; });
            const departmentTasks = records.reduce(function (sum, item) { return sum + item.totalTasks; }, 0);
            const departmentCompleted = records.reduce(function (sum, item) { return sum + item.completedTasks; }, 0);
            return { department: department, totalEmployees: records.length,
                notStarted: records.filter(function (item) { return item.status === "Not Started"; }).length,
                inProgress: records.filter(function (item) { return item.status === "In Progress"; }).length,
                completed: records.filter(function (item) { return item.status === "Completed"; }).length,
                totalTasks: departmentTasks, completedTasks: departmentCompleted,
                overdueTasks: records.reduce(function (sum, item) { return sum + item.overdueTasks; }, 0),
                taskCompletionRate: percentage(departmentCompleted, departmentTasks) };
        });
        const attentionItems = [];
        employeeProgress.forEach(function (item) {
            const add = function (type, count, singular, plural, severity) {
                if (count) attentionItems.push({ type: type, employeeId: item.employeeId, employeeName: item.fullName,
                    message: count + " " + (count === 1 ? singular : plural), severity: severity });
            };
            add("Overdue Task", item.overdueTasks, "onboarding task is overdue.", "onboarding tasks are overdue.", "High");
            add("Rejected Document", item.rejectedDocuments, "onboarding document was rejected.", "onboarding documents were rejected.", "Medium");
            add("Missing Documents", item.missingRequiredDocuments, "required document is still missing.", "required documents are still missing.", "Medium");
            if (item.status === "Not Started" && String(item.startDate).slice(0, 10) < today) attentionItems.push({
                type: "Delayed Workflow", employeeId: item.employeeId, employeeName: item.fullName,
                message: "The employee start date has passed and onboarding has not started.", severity: "High" });
            add("Pending HR Task", item.pendingHrTasks, "HR-related task requires action.", "HR-related tasks require action.", "Medium");
            add("Pending Document Review", item.staleReviews, "document review has been pending for more than 3 days.", "document reviews have been pending for more than 3 days.", "Medium");
        });
        res.json({
            summary: {
                totalEmployees: employees.length, activeOnboarding: onboardingCount("In Progress"),
                completedOnboarding: onboardingCount("Completed"), notStarted: onboardingCount("Not Started"),
                startingSoon: employeeProgress.filter(function (item) { return item.startDate >= today && item.startDate <= soon; }).length,
                totalTasks: allTasks, pendingTasks: pendingTasks, inProgressTasks: inProgressTasks,
                completedTasks: completedTasks, overdueTasks: overdueTasks,
                taskCompletionRate: percentage(completedTasks, allTasks), pendingDocumentReviews: pendingDocumentReviews,
                approvedDocuments: approvedDocuments, rejectedDocuments: rejectedDocuments,
                missingRequiredDocuments: missingRequiredDocuments,
                needsAttention: employeeProgress.filter(function (item) { return item.needsAttention; }).length
            },
            onboardingStatusBreakdown: ["Not Started", "In Progress", "Completed"].map(function (status) {
                const count = onboardingCount(status); return { status: status, count: count, percentage: percentage(count, employees.length) };
            }),
            taskStatusBreakdown: [
                { status: "Pending", count: pendingTasks, percentage: percentage(pendingTasks, allTasks) },
                { status: "In Progress", count: inProgressTasks, percentage: percentage(inProgressTasks, allTasks) },
                { status: "Completed", count: completedTasks, percentage: percentage(completedTasks, allTasks) },
                { status: "Overdue", count: overdueTasks, percentage: percentage(overdueTasks, allTasks) }
            ],
            documentStatusBreakdown: [
                { status: "Pending Review", count: pendingDocumentReviews }, { status: "Approved", count: approvedDocuments },
                { status: "Rejected", count: rejectedDocuments }, { status: "Missing Required", count: missingRequiredDocuments }
            ],
            departmentBreakdown: departmentBreakdown,
            employeeProgress: employeeProgress,
            upcomingStartDates: employeeProgress.filter(function (item) { return item.startDate >= today; })
                .sort(function (a, b) { return a.startDate.localeCompare(b.startDate); }).slice(0, 10).map(function (item) {
                    return { employeeId: item.employeeId, fullName: item.fullName, position: item.position,
                        department: item.department, manager: item.manager, startDate: item.startDate, status: item.status };
                }),
            attentionItems: attentionItems.sort(function (a, b) {
                const rank = { High: 0, Medium: 1, Low: 2 }; return rank[a.severity] - rank[b.severity];
            }).slice(0, 20)
        });
    }).catch(function (error) {
        console.error("HR analytics error:", error.message);
        res.status(500).json({ message: "Unable to load HR analytics." });
    });
});

// Employee Portal dashboard - scoped to the demo employee account only.
app.get("/api/employee/dashboard", function (req, res) {
    const employeeEmail = req.employee.workEmail;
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
        WHERE LOWER(WorkEmail) = LOWER(?)
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail], function (employeeError, employee) {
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
            WHERE EmployeeId = ?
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

        db.all(tasksSql, [employee.id], function (tasksError, tasks) {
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
            const completedTasks = statusCount("Completed");
            employee.progress = tasks.length
                ? Math.round((completedTasks / tasks.length) * 100)
                : employee.status === "Completed" ? 100 : employee.status === "In Progress" ? 60 : 0;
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
    const employeeEmail = req.employee.workEmail;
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
        WHERE LOWER(WorkEmail) = LOWER(?)
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail], function (employeeError, employee) {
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
            WHERE EmployeeId = ?
            ORDER BY DueDate ASC, Id ASC
        `;
        db.all(tasksSql, [employee.id], function (tasksError, tasks) {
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
                    const progress = tasks.length
                        ? Math.round((completedTasks / tasks.length) * 100)
                        : employee.status === "Completed" ? 100 : employee.status === "In Progress" ? 60 : 0;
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

app.get("/api/employee/documents", resolveEmployeeProfile, function (req, res) {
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

app.post("/api/employee/documents/:requirementId/upload", resolveEmployeeProfile, runDocumentUpload, function (req, res) {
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

app.get("/api/employee/documents/:documentId/download", resolveEmployeeProfile, function (req, res) {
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

app.delete("/api/employee/documents/:documentId", resolveEmployeeProfile, function (req, res) {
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
    const employeeEmail = req.employee.workEmail;
    const employeeSql = `
        SELECT
            Id AS id,
            FullName AS fullName,
            Email AS email,
            Position AS position,
            Department AS department,
            Manager AS manager
        FROM Employees
        WHERE LOWER(WorkEmail) = LOWER(?)
        LIMIT 1
    `;

    db.get(employeeSql, [employeeEmail], function (employeeError, employee) {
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
            WHERE Tasks.EmployeeId = ?
            ORDER BY Tasks.DueDate ASC, Tasks.Id ASC
        `;

        db.all(tasksSql, [employee.id], function (tasksError, rows) {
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
    const status = req.body.status;
    const taskId = Number(req.params.id);

    if (status !== "In Progress" && status !== "Completed") {
        return res.status(400).json({ message: "Invalid task status." });
    }
    if (!Number.isInteger(taskId) || taskId < 1) {
        return res.status(404).json({ message: "Task not found." });
    }

    db.get(
        "SELECT Id, FullName FROM Employees WHERE Id = ? LIMIT 1",
        [req.employee.id],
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

                const belongsToEmployee = Number(task.EmployeeId) === Number(employee.Id);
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

    return createEmployeeWithLoginAccount(req.body, function (error, result, conflict) {
        if (error) {
            console.error("Create employee and login error:", error.message);
            return res.status(500).json({ error: "Failed to create employee and login account." });
        }
        if (conflict) return res.status(409).json({ message: conflict });
        res.status(201).json({
            message: "Employee and login account created successfully.",
            employee: {
                Id: result.employeeId, FullName: result.employee.fullName, Email: result.employee.email,
                Password: result.employee.password, Phone: result.employee.phone, Position: result.employee.position,
                Department: result.employee.department, Manager: result.employee.manager, StartDate: result.employee.startDate,
                WorkEmail: result.employee.workEmail, Role: "Employee", Template: result.employee.template, Status: result.employee.status
            }
        });
    });

    /* Transactional helper returns above. */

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

    return updateEmployeeWithLoginAccount(Number(employeeId), req.body, function (error, result, conflict) {
        if (error) {
            console.error("Update employee and login error:", error.message);
            return res.status(500).json({ error: "Failed to update employee and login account." });
        }
        if (conflict === "not_found") return res.status(404).json({ error: "Employee not found." });
        if (conflict) return res.status(409).json({ message: conflict });
        res.json({ message: "Employee and login account updated successfully." });
    });

    /* Transactional helper returns above. */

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

    return db.get("SELECT Id, WorkEmail, Role FROM Employees WHERE Id = ?", [employeeId], function (findError, employee) {
        if (findError) return res.status(500).json({ error: "Failed to delete employee." });
        if (!employee) return res.status(404).json({ error: "Employee not found." });
        db.serialize(function () {
            db.run("BEGIN TRANSACTION");
            db.run("DELETE FROM Employees WHERE Id = ?", [employeeId], function (deleteError) {
                if (deleteError) return db.run("ROLLBACK", function () { res.status(500).json({ error: "Failed to delete employee." }); });
                db.run(`DELETE FROM Users WHERE LOWER(Email) = LOWER(?) AND Role = 'Employee'`, [employee.WorkEmail], function (userDeleteError) {
                    if (userDeleteError) return db.run("ROLLBACK", function () { res.status(500).json({ error: "Failed to delete employee login account." }); });
                    db.run("COMMIT", function (commitError) {
                        if (commitError) return res.status(500).json({ error: "Failed to delete employee." });
                        res.json({ message: "Employee and login account deleted successfully." });
                    });
                });
            });
        });
    });

    /* Transactional delete returns above. */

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
    const managerName = req.portalUser.fullName;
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
    const managerName = req.portalUser.fullName;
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
    const managerName = req.portalUser.fullName;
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

// Shared Support Center routes. This project uses database-validated identity
// headers because its existing authentication state lives in localStorage.
const supportCategories = ["HR Support", "IT Support", "Documents", "Task Issue", "Workflow Issue", "Onboarding Issue", "Account Access", "Equipment", "System Issue", "Admin Support", "Other"];
const supportPriorities = ["Low", "Medium", "High", "Urgent"];
const supportStatuses = ["Open", "In Review", "In Progress", "Resolved", "Closed"];
const supportAssignments = ["Unassigned", "Admin Support", "HR Support", "IT Support"];
const hrSupportCategories = ["HR Support", "Documents", "Onboarding Issue"];

function supportDbGet(sql, values) {
    return new Promise(function (resolve, reject) {
        db.get(sql, values || [], function (error, row) { if (error) reject(error); else resolve(row); });
    });
}
function supportDbAll(sql, values) {
    return new Promise(function (resolve, reject) {
        db.all(sql, values || [], function (error, rows) { if (error) reject(error); else resolve(rows); });
    });
}
function supportDbRun(sql, values) {
    return new Promise(function (resolve, reject) {
        db.run(sql, values || [], function (error) { if (error) reject(error); else resolve({ lastID: this.lastID, changes: this.changes }); });
    });
}
function mapSupportRequest(row) {
    if (!row) return null;
    return {
        id: row.Id, userId: row.UserId, fullName: row.FullName, email: row.Email, role: row.Role,
        subject: row.Subject, category: row.Category, priority: row.Priority, message: row.Message,
        status: row.Status, assignedTo: row.AssignedTo || "Unassigned",
        supportResponse: row.AdminResponse || "", resolvedAt: row.ResolvedAt || null,
        createdAt: row.CreatedAt, updatedAt: row.UpdatedAt || row.CreatedAt
    };
}
function isHrSupportRequest(request) {
    return request && (request.AssignedTo === "HR Support" || hrSupportCategories.includes(request.Category));
}
async function resolveSupportUser(req, res, next) {
    const email = String(req.get("X-OnboardFlow-User-Email") || "").trim().toLowerCase();
    const suppliedRole = String(req.get("X-OnboardFlow-User-Role") || "").trim();
    if (!email || !suppliedRole) return res.status(401).json({ message: "Support authentication headers are required." });
    try {
        let user = await supportDbGet(
            "SELECT Id, FullName, Email, Role FROM Users WHERE LOWER(Email) = ? LIMIT 1", [email]
        );
        if (!user) {
            user = await supportDbGet(
                "SELECT Id, FullName, Email, Role FROM Employees WHERE LOWER(Email) = ? OR LOWER(WorkEmail) = ? LIMIT 1",
                [email, email]
            );
        }
        if (!user || String(user.Role).toLowerCase() !== suppliedRole.toLowerCase()) {
            return res.status(403).json({ message: "The supplied support identity could not be verified." });
        }
        req.supportUser = { id: user.Id, fullName: user.FullName, email: user.Email, role: user.Role };
        next();
    } catch (error) {
        console.error("Support identity resolution error:", error.message);
        res.status(500).json({ message: "Unable to verify support identity." });
    }
}
function supportSummary(requests) {
    function count(status) { return requests.filter(function (request) { return request.status === status; }).length; }
    return { total: requests.length, open: count("Open"), inReview: count("In Review"), inProgress: count("In Progress"), resolved: count("Resolved"), closed: count("Closed") };
}
function validateSupportRequest(body) {
    const value = {
        subject: String(body.subject || "").trim(), category: String(body.category || "").trim(),
        priority: String(body.priority || "").trim(), message: String(body.message || "").trim()
    };
    if (value.subject.length < 5) return { error: "Subject must contain at least 5 characters." };
    if (value.subject.length > 120) return { error: "Subject cannot exceed 120 characters." };
    if (!supportCategories.includes(value.category)) return { error: "Please select a valid support category." };
    if (!supportPriorities.includes(value.priority)) return { error: "Please select a valid priority." };
    if (value.message.length < 10) return { error: "Message must contain at least 10 characters." };
    if (value.message.length > 2000) return { error: "Message cannot exceed 2000 characters." };
    return { value: value };
}

app.get("/api/support/my-requests", resolveSupportUser, async function (req, res) {
    try {
        const rows = await supportDbAll("SELECT * FROM SupportRequests WHERE LOWER(Email) = LOWER(?) ORDER BY datetime(CreatedAt) DESC, Id DESC", [req.supportUser.email]);
        const requests = rows.map(mapSupportRequest);
        res.json({ summary: supportSummary(requests), requests: requests });
    } catch (error) { console.error("My support requests error:", error.message); res.status(500).json({ message: "Unable to load support requests." }); }
});

app.post("/api/support/requests", resolveSupportUser, async function (req, res) {
    const validation = validateSupportRequest(req.body || {});
    if (validation.error) return res.status(400).json({ message: validation.error });
    const user = req.supportUser, value = validation.value;
    try {
        const result = await supportDbRun(`INSERT INTO SupportRequests
            (UserId, FullName, Email, Role, Subject, Category, Priority, Message, Status, AssignedTo, AdminResponse, UpdatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open', NULL, NULL, CURRENT_TIMESTAMP)`,
            [user.id, user.fullName, user.email, user.role, value.subject, value.category, value.priority, value.message]);
        const row = await supportDbGet("SELECT * FROM SupportRequests WHERE Id = ?", [result.lastID]);
        res.status(201).json({ message: "Your support request has been submitted successfully.", request: mapSupportRequest(row) });
    } catch (error) { console.error("Support request creation error:", error.message); res.status(500).json({ message: "Unable to submit the support request." }); }
});

app.get("/api/support/requests/:id", resolveSupportUser, async function (req, res) {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ message: "Invalid support request ID." });
    try {
        const row = await supportDbGet("SELECT * FROM SupportRequests WHERE Id = ?", [id]);
        if (!row) return res.status(404).json({ message: "Support request not found." });
        const user = req.supportUser;
        const allowed = user.role === "Admin" || row.Email.toLowerCase() === user.email.toLowerCase() || (user.role === "HR" && isHrSupportRequest(row));
        if (!allowed) return res.status(403).json({ message: "You are not allowed to view this support request." });
        res.json({ request: mapSupportRequest(row), canManage: user.role === "Admin" || (user.role === "HR" && isHrSupportRequest(row)) });
    } catch (error) { console.error("Support request detail error:", error.message); res.status(500).json({ message: "Unable to load the support request." }); }
});

app.get("/api/support/hr-queue", resolveSupportUser, async function (req, res) {
    if (req.supportUser.role !== "HR") return res.status(403).json({ message: "HR access is required." });
    try {
        const rows = await supportDbAll(`SELECT * FROM SupportRequests
            WHERE AssignedTo = 'HR Support' OR Category IN ('HR Support', 'Documents', 'Onboarding Issue')
            ORDER BY CASE Priority WHEN 'Urgent' THEN 0 WHEN 'High' THEN 1 ELSE 2 END, datetime(CreatedAt) DESC`, []);
        const requests = rows.map(mapSupportRequest);
        res.json({ summary: { totalAssigned: requests.length, open: requests.filter(r => r.status === "Open").length, inProgress: requests.filter(r => r.status === "In Progress").length, urgent: requests.filter(r => r.priority === "Urgent" && !["Resolved", "Closed"].includes(r.status)).length }, requests: requests });
    } catch (error) { console.error("HR support queue error:", error.message); res.status(500).json({ message: "Unable to load the HR support queue." }); }
});

app.put("/api/support/hr-queue/:id", resolveSupportUser, async function (req, res) {
    if (req.supportUser.role !== "HR") return res.status(403).json({ message: "HR access is required." });
    const id = Number(req.params.id), status = String(req.body.status || "").trim(), response = String(req.body.supportResponse || "").trim();
    if (!["In Review", "In Progress", "Resolved"].includes(status)) return res.status(400).json({ message: "Please select an allowed HR status." });
    if (response.length > 2000) return res.status(400).json({ message: "Support response cannot exceed 2000 characters." });
    try {
        const row = await supportDbGet("SELECT * FROM SupportRequests WHERE Id = ?", [Number.isInteger(id) ? id : -1]);
        if (!row) return res.status(404).json({ message: "Support request not found." });
        if (!isHrSupportRequest(row)) return res.status(403).json({ message: "This request is not part of the HR queue." });
        await supportDbRun(`UPDATE SupportRequests SET Status = ?, AdminResponse = ?,
            ResolvedAt = CASE WHEN ? = 'Resolved' THEN CURRENT_TIMESTAMP ELSE NULL END, UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?`,
            [status, response || null, status, id]);
        res.json({ message: "Support request updated successfully.", request: mapSupportRequest(await supportDbGet("SELECT * FROM SupportRequests WHERE Id = ?", [id])) });
    } catch (error) { console.error("HR support update error:", error.message); res.status(500).json({ message: "Unable to update the support request." }); }
});

app.get("/api/support/admin", resolveSupportUser, async function (req, res) {
    if (req.supportUser.role !== "Admin") return res.status(403).json({ message: "Admin access is required." });
    try {
        const rows = await supportDbAll(`SELECT * FROM SupportRequests ORDER BY
            CASE WHEN Status NOT IN ('Resolved','Closed') AND Priority = 'Urgent' THEN 0 WHEN Status NOT IN ('Resolved','Closed') AND Priority = 'High' THEN 1 ELSE 2 END,
            CASE Status WHEN 'Open' THEN 0 WHEN 'In Review' THEN 1 ELSE 2 END, datetime(CreatedAt) DESC`, []);
        const requests = rows.map(mapSupportRequest), base = supportSummary(requests);
        res.json({ summary: { totalRequests: base.total, open: base.open, inReview: base.inReview, inProgress: base.inProgress, resolved: base.resolved, closed: base.closed, urgent: requests.filter(r => r.priority === "Urgent" && !["Resolved", "Closed"].includes(r.status)).length, unassigned: requests.filter(r => r.assignedTo === "Unassigned").length }, requests: requests });
    } catch (error) { console.error("Admin support queue error:", error.message); res.status(500).json({ message: "Unable to load support management." }); }
});

app.put("/api/support/admin/:id", resolveSupportUser, async function (req, res) {
    if (req.supportUser.role !== "Admin") return res.status(403).json({ message: "Admin access is required." });
    const id = Number(req.params.id), status = String(req.body.status || "").trim(), assignment = String(req.body.assignedTo || "Unassigned").trim(), response = String(req.body.supportResponse || "").trim();
    if (!supportStatuses.includes(status)) return res.status(400).json({ message: "Please select a valid support status." });
    if (!supportAssignments.includes(assignment)) return res.status(400).json({ message: "Please select a valid support assignment." });
    if (response.length > 2000) return res.status(400).json({ message: "Support response cannot exceed 2000 characters." });
    try {
        const existing = await supportDbGet("SELECT Id FROM SupportRequests WHERE Id = ?", [Number.isInteger(id) ? id : -1]);
        if (!existing) return res.status(404).json({ message: "Support request not found." });
        await supportDbRun(`UPDATE SupportRequests SET AssignedTo = ?, Status = ?, AdminResponse = ?,
            ResolvedAt = CASE WHEN ? IN ('Resolved','Closed') THEN COALESCE(ResolvedAt, CURRENT_TIMESTAMP) ELSE NULL END,
            UpdatedAt = CURRENT_TIMESTAMP WHERE Id = ?`, [assignment === "Unassigned" ? null : assignment, status, response || null, status, id]);
        res.json({ message: "Support request updated successfully.", request: mapSupportRequest(await supportDbGet("SELECT * FROM SupportRequests WHERE Id = ?", [id])) });
    } catch (error) { console.error("Admin support update error:", error.message); res.status(500).json({ message: "Unable to update the support request." }); }
});

function mapUserSettings(row) {
    return {
        emailNotifications: Boolean(row.EmailNotifications), taskReminders: Boolean(row.TaskReminders),
        documentNotifications: Boolean(row.DocumentNotifications), supportNotifications: Boolean(row.SupportNotifications),
        onboardingNotifications: Boolean(row.OnboardingNotifications), teamNotifications: Boolean(row.TeamNotifications),
        hrReviewNotifications: Boolean(row.HrReviewNotifications), systemNotifications: Boolean(row.SystemNotifications),
        updatedAt: row.UpdatedAt
    };
}
async function ensureUserSettings(userId) {
    await supportDbRun("INSERT OR IGNORE INTO UserSettings (UserId) VALUES (?)", [userId]);
    return supportDbGet("SELECT * FROM UserSettings WHERE UserId = ?", [userId]);
}

app.get("/api/settings", resolveSupportUser, async function (req, res) {
    try {
        const user = await supportDbGet("SELECT Id, FullName, Email, Role, CreatedAt FROM Users WHERE Id = ?", [req.supportUser.id]);
        const settings = await ensureUserSettings(user.Id);
        let employeeProfile = null;
        if (user.Role === "Employee") {
            employeeProfile = await supportDbGet(`SELECT Phone AS phone, Position AS position, Department AS department,
                Manager AS manager, WorkEmail AS workEmail, StartDate AS startDate FROM Employees
                WHERE LOWER(WorkEmail) = LOWER(?) LIMIT 1`, [user.Email]);
        }
        res.json({
            profile: { id: user.Id, fullName: user.FullName, email: user.Email, role: user.Role, createdAt: user.CreatedAt },
            employeeProfile: employeeProfile || null,
            settings: mapUserSettings(settings)
        });
    } catch (error) {
        console.error("Settings fetch error:", error.message);
        res.status(500).json({ message: "Unable to load your settings." });
    }
});

app.put("/api/settings/notifications", resolveSupportUser, async function (req, res) {
    const keys = ["emailNotifications", "taskReminders", "documentNotifications", "supportNotifications", "onboardingNotifications", "teamNotifications", "hrReviewNotifications", "systemNotifications"];
    if (keys.some(function (key) { return typeof req.body[key] !== "boolean"; })) {
        return res.status(400).json({ message: "All notification preferences must be true or false." });
    }
    try {
        await ensureUserSettings(req.supportUser.id);
        await supportDbRun(`UPDATE UserSettings SET EmailNotifications=?, TaskReminders=?, DocumentNotifications=?,
            SupportNotifications=?, OnboardingNotifications=?, TeamNotifications=?, HrReviewNotifications=?,
            SystemNotifications=?, UpdatedAt=CURRENT_TIMESTAMP WHERE UserId=?`,
            keys.map(function (key) { return req.body[key] ? 1 : 0; }).concat(req.supportUser.id));
        res.json({ message: "Notification preferences saved successfully.", settings: mapUserSettings(await supportDbGet("SELECT * FROM UserSettings WHERE UserId = ?", [req.supportUser.id])) });
    } catch (error) {
        console.error("Settings notification update error:", error.message);
        res.status(500).json({ message: "Unable to save notification preferences." });
    }
});

app.put("/api/settings/password", resolveSupportUser, async function (req, res) {
    const currentPassword = String(req.body.currentPassword || ""), newPassword = String(req.body.newPassword || ""), confirmPassword = String(req.body.confirmPassword || "");
    if (!currentPassword || !newPassword || !confirmPassword) return res.status(400).json({ message: "All password fields are required." });
    if (newPassword.length < 6) return res.status(400).json({ message: "New password must contain at least 6 characters." });
    if (newPassword !== confirmPassword) return res.status(400).json({ message: "New password and confirmation do not match." });
    if (newPassword === currentPassword) return res.status(400).json({ message: "New password must be different from the current password." });
    try {
        const user = await supportDbGet("SELECT Id, Email, Password, Role FROM Users WHERE Id = ?", [req.supportUser.id]);
        if (!user || user.Password !== currentPassword) return res.status(400).json({ message: "Current password is incorrect." });
        await supportDbRun("UPDATE Users SET Password = ? WHERE Id = ?", [newPassword, user.Id]);
        if (user.Role === "Employee") await supportDbRun("UPDATE Employees SET Password = ? WHERE LOWER(WorkEmail) = LOWER(?)", [newPassword, user.Email]);
        res.json({ message: "Password updated successfully." });
    } catch (error) {
        console.error("Settings password update error:", error.message);
        res.status(500).json({ message: "Unable to update the password." });
    }
});

// Employee Contact Support Routes - retained as compatibility endpoints.
app.get("/api/employee/contact-requests", resolveEmployeeProfile, function (req, res) {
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

app.post("/api/employee/contact-requests", resolveEmployeeProfile, function (req, res) {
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

app.get("/api/employee/contact-requests/:id", resolveEmployeeProfile, function (req, res) {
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
    const managerEmail = req.portalUser.email;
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
    const fullName = req.portalUser.fullName;
    const email = req.portalUser.email;
    const role = req.portalUser.role;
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
    const managerName = req.portalUser.fullName;
    const managerEmail = req.portalUser.email;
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
    const managerName = req.portalUser.fullName;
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
    const managerName = req.portalUser.fullName;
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



const server = app.listen(PORT);

server.on("listening", function () {
    console.log(`OnboardFlow API is running on http://localhost:${PORT}`);
});

server.on("error", function (error) {
    if (error.code === "EADDRINUSE") {
        console.error(
            `Port ${PORT} is already in use. Stop the existing OnboardFlow backend before starting another instance.`
        );
        return;
    }

    console.error("Express server error:", error);
});
