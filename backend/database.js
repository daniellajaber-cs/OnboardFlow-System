
// OnboardFlow Database Connection
// Week 4 - SQLite Database Integration

const sqlite3 = require("sqlite3").verbose();
const path = require("path");

// Always open the database beside this module. Using a cwd-relative path caused
// the root-level legacy database to be opened when the server was started from
// the repository root.
const dbPath = path.join(__dirname, "onboardflow.db");
console.log("SQLite database path:", dbPath);
const db = new sqlite3.Database(dbPath, function (error) {
    if (error) {
        console.error("Database connection error:", error.message);
    } else {
        console.log("Connected to OnboardFlow SQLite database.");
    }
});

// Create Employees table if it does not exist
db.run(`
    CREATE TABLE IF NOT EXISTS Employees (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        FullName TEXT NOT NULL,
        Email TEXT NOT NULL,
        Password TEXT NOT NULL,
        Phone TEXT NOT NULL,
        Position TEXT NOT NULL,
        Department TEXT NOT NULL,
        Manager TEXT,
        StartDate TEXT NOT NULL,
        WorkEmail TEXT NOT NULL,
        Role TEXT NOT NULL,
        Template TEXT NOT NULL,
        Status TEXT NOT NULL,
        CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);

// Seed the manager demo team by unique email without duplicating rows on restart.
db.serialize(function () {
    const managerTeam = [
        ["Daniella Jaber", "daniella@onboardflow.com", "123456", "70123456", "Software Developer", "Engineering", "Rami Saad", "2026-08-03", "daniella.jaber@onboardflow.com", "Employee", "Technical Onboarding", "In Progress"],
        ["Adam Khalil", "adam@onboardflow.com", "123456", "71111222", "UI/UX Designer", "Design", "Rami Saad", "2026-08-10", "adam.khalil@onboardflow.com", "Employee", "Standard Office Onboarding", "Not Started"],
        ["Maya Hassan", "maya@onboardflow.com", "123456", "70999888", "Marketing Specialist", "Marketing", "Rami Saad", "2026-08-05", "maya.hassan@onboardflow.com", "Employee", "Standard Office Onboarding", "Completed"]
    ];
    const insertEmployee = `
        INSERT INTO Employees
        (FullName, Email, Password, Phone, Position, Department, Manager, StartDate, WorkEmail, Role, Template, Status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    managerTeam.forEach(function (employee) {
        db.get("SELECT Id FROM Employees WHERE Email = ?", [employee[1]], function (findError, existing) {
            if (findError) {
                console.error("Manager team lookup error:", findError.message);
                return;
            }
            if (!existing) {
                db.run(insertEmployee, employee, function (insertError) {
                    if (insertError) console.error("Manager team insert error:", insertError.message);
                });
            }
        });
    });
});

// Create Tasks table and seed it once when empty.
db.serialize(function () {
    db.run(`
        CREATE TABLE IF NOT EXISTS Tasks (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            EmployeeId INTEGER NOT NULL,
            Title TEXT NOT NULL,
            EmployeeName TEXT,
            Department TEXT NOT NULL,
            Priority TEXT NOT NULL,
            DueDate TEXT NOT NULL,
            Status TEXT NOT NULL,
            CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `, function (createError) {
        if (createError) {
            console.error("Tasks table creation error:", createError.message);
            return;
        }

        db.get("SELECT COUNT(*) AS count FROM Tasks", function (countError, row) {
            if (countError) {
                console.error("Tasks count error:", countError.message);
                return;
            }

            if (row.count === 0) {
                const insertTask = `
                    INSERT INTO Tasks
                    (EmployeeId, Title, EmployeeName, Department, Priority, DueDate, Status)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                `;
                const sampleTasks = [
                    [1, "Submit employment documents", "Daniella Jaber", "Human Resources", "High", "2026-08-03", "Completed"],
                    [1, "Create company email", "Daniella Jaber", "Information Technology", "High", "2026-08-04", "Completed"],
                    [1, "Assign developer laptop", "Daniella Jaber", "Information Technology", "High", "2026-08-06", "Pending"],
                    [1, "Create GitHub access", "Daniella Jaber", "Engineering", "Medium", "2026-08-07", "Pending"],
                    [2, "Schedule manager introduction", "Maya Hassan", "Marketing", "Medium", "2026-08-08", "In Progress"],
                    [3, "Complete policy review", "Rami Saad", "Human Resources", "Low", "2026-08-10", "In Progress"]
                ];

                sampleTasks.forEach(function (task) {
                    db.run(insertTask, task, function (insertError) {
                        if (insertError) console.error("Sample task insert error:", insertError.message);
                    });
                });
                console.log("Sample tasks inserted successfully.");
            }
        });
    });
});

// Keep the Employee Portal demo profile and its tasks available without
// creating duplicate records each time the server starts.
db.serialize(function () {
    const employeeValues = [
        "Maya Hassan",
        "employee@onboardflow.com",
        "123456",
        "70999888",
        "Marketing Specialist",
        "Marketing",
        "Rami Saad",
        "2026-08-05",
        "employee@onboardflow.com",
        "Employee",
        "Standard Office Onboarding",
        "In Progress"
    ];
    const findEmployeeSql = `
        SELECT Id
        FROM Employees
        WHERE Email = ? OR FullName = ?
        ORDER BY CASE WHEN Email = ? THEN 0 ELSE 1 END, Id
        LIMIT 1
    `;

    db.get(findEmployeeSql, [employeeValues[1], employeeValues[0], employeeValues[1]], function (findError, employee) {
        if (findError) {
            console.error("Employee portal profile lookup error:", findError.message);
            return;
        }

        function seedEmployeeTasks(employeeId) {
            const employeeTasks = [
                ["Submit employment documents", "HR", "High", "2026-08-03", "Pending"],
                ["Create HR employee profile", "HR", "Medium", "2026-08-04", "Completed"],
                ["Create company email", "IT", "Medium", "2026-08-04", "In Progress"],
                ["Assign laptop and equipment", "IT", "High", "2026-08-05", "Pending"],
                ["Schedule first meeting with manager", "Manager", "Low", "2026-08-05", "Completed"],
                ["Complete company policy review", "HR", "Medium", "2026-08-06", "Pending"],
                ["Confirm company email access", "IT", "Low", "2026-08-06", "Completed"]
            ];
            const insertTaskSql = `
                INSERT INTO Tasks
                (EmployeeId, Title, EmployeeName, Department, Priority, DueDate, Status)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            `;

            employeeTasks.forEach(function (task) {
                db.get(
                    "SELECT Id FROM Tasks WHERE EmployeeName = ? AND Title = ? LIMIT 1",
                    [employeeValues[0], task[0]],
                    function (taskFindError, existingTask) {
                        if (taskFindError) {
                            console.error("Employee portal task lookup error:", taskFindError.message);
                            return;
                        }
                        if (existingTask) {
                            db.run(
                                "UPDATE Tasks SET EmployeeId = ? WHERE Id = ?",
                                [employeeId, existingTask.Id],
                                function (taskUpdateError) {
                                    if (taskUpdateError) console.error("Employee portal task link error:", taskUpdateError.message);
                                }
                            );
                            return;
                        }
                        db.run(
                            insertTaskSql,
                            [employeeId, task[0], employeeValues[0], task[1], task[2], task[3], task[4]],
                            function (taskInsertError) {
                                if (taskInsertError) console.error("Employee portal task insert error:", taskInsertError.message);
                            }
                        );
                    }
                );
            });
        }

        if (employee) {
            const updateEmployeeSql = `
                UPDATE Employees
                SET FullName = ?, Email = ?, Password = ?, Phone = ?, Position = ?,
                    Department = ?, Manager = ?, StartDate = ?, WorkEmail = ?,
                    Role = ?, Template = ?, Status = ?
                WHERE Id = ?
            `;
            db.run(updateEmployeeSql, employeeValues.concat(employee.Id), function (updateError) {
                if (updateError) {
                    console.error("Employee portal profile update error:", updateError.message);
                    return;
                }
                seedEmployeeTasks(employee.Id);
            });
            return;
        }

        const insertEmployeeSql = `
            INSERT INTO Employees
            (FullName, Email, Password, Phone, Position, Department, Manager, StartDate, WorkEmail, Role, Template, Status)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;
        db.run(insertEmployeeSql, employeeValues, function (insertError) {
            if (insertError) {
                console.error("Employee portal profile insert error:", insertError.message);
                return;
            }
            seedEmployeeTasks(this.lastID);
        });
    });
});

// Create reusable onboarding template tables and seed them once when empty.
db.serialize(function () {
    db.run("PRAGMA foreign_keys = ON");
    db.run(`
        CREATE TABLE IF NOT EXISTS Templates (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            TemplateName TEXT NOT NULL,
            Category TEXT NOT NULL,
            Department TEXT NOT NULL,
            DurationDays INTEGER NOT NULL,
            Status TEXT NOT NULL,
            Description TEXT,
            CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
    db.run(`
        CREATE TABLE IF NOT EXISTS TemplateSteps (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            TemplateId INTEGER NOT NULL,
            StepTitle TEXT NOT NULL,
            ResponsibleDepartment TEXT NOT NULL,
            IsRequired INTEGER DEFAULT 1,
            StepOrder INTEGER NOT NULL,
            CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (TemplateId) REFERENCES Templates(Id)
        )
    `);
    db.get("SELECT COUNT(*) AS count FROM Templates", function (countError, row) {
        if (countError) {
            console.error("Templates count error:", countError.message);
            return;
        }
        if (row.count !== 0) {
            const standardTemplateValues = [
                "Standard Office Onboarding",
                "General Employee",
                "HR + IT",
                14,
                "Active",
                "Standard onboarding checklist for office-based employees."
            ];
            const standardSteps = [
                ["Submit employment documents", "HR", 1],
                ["Create HR employee profile", "HR", 1],
                ["Create company email", "IT", 1],
                ["Assign laptop and equipment", "IT", 1],
                ["Schedule first meeting with manager", "Manager", 1]
            ];

            function ensureStandardSteps(templateId) {
                standardSteps.forEach(function (step, index) {
                    db.get(
                        "SELECT Id FROM TemplateSteps WHERE TemplateId = ? AND StepTitle = ? LIMIT 1",
                        [templateId, step[0]],
                        function (stepFindError, existingStep) {
                            if (stepFindError) {
                                console.error("Standard template step lookup error:", stepFindError.message);
                                return;
                            }
                            if (existingStep) return;
                            db.run(
                                `INSERT INTO TemplateSteps
                                 (TemplateId, StepTitle, ResponsibleDepartment, IsRequired, StepOrder)
                                 VALUES (?, ?, ?, ?, ?)`,
                                [templateId, step[0], step[1], step[2], index + 1],
                                function (stepInsertError) {
                                    if (stepInsertError) console.error("Standard template step insert error:", stepInsertError.message);
                                }
                            );
                        }
                    );
                });
            }

            db.get(
                "SELECT Id FROM Templates WHERE TemplateName = ? ORDER BY Id LIMIT 1",
                [standardTemplateValues[0]],
                function (templateFindError, standardTemplate) {
                    if (templateFindError) {
                        console.error("Standard template lookup error:", templateFindError.message);
                        return;
                    }
                    if (standardTemplate) {
                        ensureStandardSteps(standardTemplate.Id);
                        return;
                    }
                    db.run(
                        `INSERT INTO Templates
                         (TemplateName, Category, Department, DurationDays, Status, Description)
                         VALUES (?, ?, ?, ?, ?, ?)`,
                        standardTemplateValues,
                        function (templateInsertError) {
                            if (templateInsertError) {
                                console.error("Standard template insert error:", templateInsertError.message);
                                return;
                            }
                            ensureStandardSteps(this.lastID);
                        }
                    );
                }
            );
            return;
        }

        const templateSeeds = [
            {
                values: ["Standard Office Onboarding", "General Employee", "HR + IT", 14, "Active", "Standard onboarding checklist for office-based employees."],
                steps: [
                    ["Submit employment documents", "HR", 1], ["Create HR employee profile", "HR", 1],
                    ["Create company email", "IT", 1], ["Assign laptop and equipment", "IT", 1],
                    ["Schedule first meeting with manager", "Manager", 1]
                ]
            },
            {
                values: ["Remote First Onboarding", "Remote Employee", "HR + IT", 21, "Active", "Digital onboarding flow for remote employees with online setup."],
                steps: [
                    ["Submit digital documents", "HR", 1], ["Create company email", "IT", 1],
                    ["Setup remote tools access", "IT", 1], ["Send remote work policy", "HR", 1],
                    ["Schedule online orientation", "Manager", 1]
                ]
            },
            {
                values: ["Technical Onboarding", "Engineering / IT", "Engineering", 14, "Active", "Setup process for developers and technical employees."],
                steps: [
                    ["Create company email", "IT", 1], ["Create GitHub access", "IT", 1],
                    ["Assign developer laptop", "IT", 1], ["Setup development environment", "Engineering", 1],
                    ["Security training", "IT", 1]
                ]
            },
            {
                values: ["Executive Onboarding", "Leadership", "HR", 30, "Active", "High-touch onboarding plan for executive roles."],
                steps: [
                    ["Prepare executive profile", "HR", 1], ["Schedule leadership orientation", "HR", 1],
                    ["Setup executive equipment", "IT", 1], ["Assign assistant/contact person", "HR", 0],
                    ["Schedule strategy meeting", "Manager", 1]
                ]
            },
            {
                values: ["Intern Onboarding", "Internship", "HR", 7, "Draft", "Simple onboarding plan for interns and trainees."],
                steps: [
                    ["Submit internship documents", "HR", 1], ["Create temporary email account", "IT", 1],
                    ["Assign mentor", "Manager", 1], ["Internship orientation", "HR", 1]
                ]
            }
        ];
        const insertTemplate = `
            INSERT INTO Templates (TemplateName, Category, Department, DurationDays, Status, Description)
            VALUES (?, ?, ?, ?, ?, ?)
        `;
        const insertStep = `
            INSERT INTO TemplateSteps (TemplateId, StepTitle, ResponsibleDepartment, IsRequired, StepOrder)
            VALUES (?, ?, ?, ?, ?)
        `;

        templateSeeds.forEach(function (template) {
            db.run(insertTemplate, template.values, function (templateError) {
                if (templateError) {
                    console.error("Sample template insert error:", templateError.message);
                    return;
                }
                const templateId = this.lastID;
                template.steps.forEach(function (step, index) {
                    db.run(insertStep, [templateId, step[0], step[1], step[2], index + 1], function (stepError) {
                        if (stepError) console.error("Sample template step insert error:", stepError.message);
                    });
                });
            });
        });
        console.log("Sample templates inserted successfully.");
    });
});


// Create Users table if it does not exist
db.run(`
    CREATE TABLE IF NOT EXISTS Users (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        FullName TEXT NOT NULL,
        Email TEXT NOT NULL UNIQUE,
        Password TEXT NOT NULL,
        Role TEXT NOT NULL,
        CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
`);

// Shared per-user preferences for the Settings Center.
db.run(`
    CREATE TABLE IF NOT EXISTS UserSettings (
        Id INTEGER PRIMARY KEY AUTOINCREMENT,
        UserId INTEGER NOT NULL UNIQUE,
        EmailNotifications INTEGER NOT NULL DEFAULT 1,
        TaskReminders INTEGER NOT NULL DEFAULT 1,
        DocumentNotifications INTEGER NOT NULL DEFAULT 1,
        SupportNotifications INTEGER NOT NULL DEFAULT 1,
        OnboardingNotifications INTEGER NOT NULL DEFAULT 1,
        TeamNotifications INTEGER NOT NULL DEFAULT 1,
        HrReviewNotifications INTEGER NOT NULL DEFAULT 1,
        SystemNotifications INTEGER NOT NULL DEFAULT 1,
        UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (UserId) REFERENCES Users(Id)
    )
`);

// Insert sample users for authentication
db.serialize(function () {
    db.get("SELECT COUNT(*) AS count FROM Users", function (error, row) {
        if (error) {
            console.error("Users count error:", error.message);
            return;
        }

        if (row.count === 0) {
            const insertUser = `
                INSERT INTO Users (FullName, Email, Password, Role)
                VALUES (?, ?, ?, ?)
            `;

            db.run(insertUser, ["Sarah Mansour", "admin@onboardflow.com", "123456", "Admin"]);
            db.run(insertUser, ["Rania Ali", "hr@onboardflow.com", "123456", "HR"]);
            db.run(insertUser, ["Rami Saad", "manager@onboardflow.com", "123456", "Manager"]);
            db.run(insertUser, ["Maya Hassan", "employee@onboardflow.com", "123456", "Employee"]);

            console.log("Sample users inserted successfully.");
        }
    });

    // Keep the HR dashboard account available even in databases that were
    // created before the demo users were introduced.
    db.run(
        `INSERT OR IGNORE INTO Users (FullName, Email, Password, Role)
         VALUES (?, ?, ?, ?)`,
        ["Rania Ali", "hr@onboardflow.com", "123456", "HR"],
        function (error) {
            if (error) console.error("HR user seed error:", error.message);
        }
    );
});

// Create Manager Portal support requests and seed them only when the table is empty.
db.serialize(function () {
    db.run(`
        CREATE TABLE IF NOT EXISTS SupportRequests (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            UserId INTEGER,
            FullName TEXT NOT NULL,
            Email TEXT NOT NULL,
            Role TEXT NOT NULL,
            Subject TEXT NOT NULL,
            Category TEXT NOT NULL,
            Priority TEXT NOT NULL,
            Message TEXT NOT NULL,
            Status TEXT NOT NULL DEFAULT 'Open',
            AssignedTo TEXT,
            AdminResponse TEXT,
            ResolvedAt TEXT,
            CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `, function (createError) {
        if (createError) {
            console.error("SupportRequests table creation error:", createError.message);
            return;
        }

        db.all("PRAGMA table_info(SupportRequests)", [], function (schemaError, columns) {
            if (schemaError) {
                console.error("SupportRequests schema check error:", schemaError.message);
                return;
            }
            const existingColumns = new Set(columns.map(function (column) { return column.name; }));
            const migrations = [
                ["AssignedTo", "ALTER TABLE SupportRequests ADD COLUMN AssignedTo TEXT"],
                ["AdminResponse", "ALTER TABLE SupportRequests ADD COLUMN AdminResponse TEXT"],
                ["ResolvedAt", "ALTER TABLE SupportRequests ADD COLUMN ResolvedAt TEXT"],
                ["UpdatedAt", "ALTER TABLE SupportRequests ADD COLUMN UpdatedAt TEXT"]
            ];
            migrations.forEach(function (migration) {
                if (!existingColumns.has(migration[0])) {
                    db.run(migration[1], function (migrationError) {
                        if (migrationError) {
                            console.error("SupportRequests migration error:", migrationError.message);
                        } else if (migration[0] === "UpdatedAt") {
                            db.run("UPDATE SupportRequests SET UpdatedAt = COALESCE(UpdatedAt, CreatedAt, CURRENT_TIMESTAMP)");
                        }
                    });
                }
            });
        });

        db.get("SELECT COUNT(*) AS count FROM SupportRequests", [], function (countError, row) {
            if (countError) {
                console.error("SupportRequests count error:", countError.message);
                return;
            }
            if (row.count !== 0) return;

            const insertRequest = `
                INSERT INTO SupportRequests
                (UserId, FullName, Email, Role, Subject, Category, Priority, Message, Status)
                VALUES (
                    (SELECT Id FROM Users WHERE Email = ?),
                    ?, ?, ?, ?, ?, ?, ?, ?
                )
            `;
            const sampleRequests = [
                ["Laptop access issue", "IT Support", "High", "New employee needs laptop and account access before start date.", "Open"],
                ["Review onboarding delay", "Workflow Issue", "Medium", "One onboarding workflow has pending manager review tasks.", "In Review"],
                ["Employee record update request", "HR Support", "Low", "Please confirm the employee department information.", "Resolved"]
            ];

            sampleRequests.forEach(function (request) {
                db.run(insertRequest, [
                    "manager@onboardflow.com",
                    "Rami Saad",
                    "manager@onboardflow.com",
                    "Manager",
                    request[0],
                    request[1],
                    request[2],
                    request[3],
                    request[4]
                ], function (insertError) {
                    if (insertError) console.error("Sample support request insert error:", insertError.message);
                });
            });
            console.log("Sample support requests inserted successfully.");
        });
    });
});

// Employee Portal document requirements and uploaded-file metadata.
db.serialize(function () {
    db.run("PRAGMA foreign_keys = ON");
    db.run(`
        CREATE TABLE IF NOT EXISTS DocumentRequirements (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            DocumentName TEXT NOT NULL UNIQUE,
            Description TEXT,
            IsRequired INTEGER NOT NULL DEFAULT 1,
            AllowedExtensions TEXT NOT NULL,
            MaxFileSizeMB INTEGER NOT NULL DEFAULT 5,
            DisplayOrder INTEGER NOT NULL DEFAULT 0,
            IsActive INTEGER NOT NULL DEFAULT 1,
            CreatedAt TEXT DEFAULT CURRENT_TIMESTAMP
        )
    `);
    db.run(`
        CREATE TABLE IF NOT EXISTS EmployeeDocuments (
            Id INTEGER PRIMARY KEY AUTOINCREMENT,
            EmployeeId INTEGER NOT NULL,
            RequirementId INTEGER NOT NULL,
            OriginalFileName TEXT NOT NULL,
            StoredFileName TEXT NOT NULL,
            FilePath TEXT NOT NULL,
            MimeType TEXT NOT NULL,
            FileSize INTEGER NOT NULL,
            Status TEXT NOT NULL DEFAULT 'Pending Review',
            RejectionReason TEXT,
            UploadedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            UpdatedAt TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (EmployeeId) REFERENCES Employees(Id),
            FOREIGN KEY (RequirementId) REFERENCES DocumentRequirements(Id),
            UNIQUE(EmployeeId, RequirementId)
        )
    `, function (createError) {
        if (createError) {
            console.error("EmployeeDocuments table creation error:", createError.message);
            return;
        }
        const requirements = [
            ["National ID or Passport", "Upload a clear copy of your national ID or passport.", 1, ".pdf,.png,.jpg,.jpeg", 5, 1],
            ["Curriculum Vitae", "Upload your latest CV or resume.", 1, ".pdf,.doc,.docx", 5, 2],
            ["Signed Employment Contract", "Upload the signed copy of your employment contract.", 1, ".pdf", 5, 3],
            ["Bank Details Form", "Upload the completed bank details or salary transfer form.", 1, ".pdf,.png,.jpg,.jpeg", 5, 4],
            ["Profile Photo", "Upload a professional profile photograph.", 0, ".png,.jpg,.jpeg", 3, 5],
            ["Academic Certificates", "Upload relevant academic certificates or qualifications.", 0, ".pdf,.png,.jpg,.jpeg", 5, 6]
        ];
        const insertRequirement = `
            INSERT OR IGNORE INTO DocumentRequirements
            (DocumentName, Description, IsRequired, AllowedExtensions, MaxFileSizeMB, DisplayOrder, IsActive)
            VALUES (?, ?, ?, ?, ?, ?, 1)
        `;
        requirements.forEach(function (requirement) {
            db.run(insertRequirement, requirement, function (insertError) {
                if (insertError) console.error("Document requirement seed error:", insertError.message);
            });
        });
    });
});

// Export database connection
module.exports = db;
