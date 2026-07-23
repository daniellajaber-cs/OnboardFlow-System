
// OnboardFlow Backend API
// Week 4 - Database Integration


// Import Express, CORS, and Database
const express = require("express");
const cors = require("cors");
const db = require("./database");

// Create Express app
const app = express();

// Choose port number
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());


// Home Route


app.get("/", function (req, res) {
    res.json({
        message: "Welcome to OnboardFlow Backend API"
    });
});


// Employees CRUD Routes - SQLite Database


// GET all employees from database
app.get("/api/employees", function (req, res) {
    const sql = "SELECT * FROM Employees ORDER BY Id DESC";

    db.all(sql, [], function (error, rows) {
        if (error) {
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


// Onboarding Tasks Routes
// Week 3 sample routes kept for API demo

let tasks = [
    {
        id: 1,
        employeeId: 1,
        title: "Submit employment documents",
        department: "HR",
        status: "Completed"
    },
    {
        id: 2,
        employeeId: 1,
        title: "Create HR employee profile",
        department: "HR",
        status: "Completed"
    },
    {
        id: 3,
        employeeId: 1,
        title: "Create company email",
        department: "IT",
        status: "Completed"
    },
    {
        id: 4,
        employeeId: 1,
        title: "Assign developer laptop",
        department: "IT",
        status: "Pending"
    },
    {
        id: 5,
        employeeId: 1,
        title: "Create GitHub access",
        department: "IT",
        status: "Pending"
    }
];

// GET all onboarding tasks
app.get("/api/tasks", function (req, res) {
    res.json(tasks);
});

// POST add new onboarding task
app.post("/api/tasks", function (req, res) {
    const employeeId = req.body.employeeId;
    const title = req.body.title;
    const department = req.body.department;

    if (!employeeId || !title || !department) {
        return res.status(400).json({
            error: "Employee ID, title, and department are required."
        });
    }

    const newTask = {
        id: tasks.length + 1,
        employeeId: employeeId,
        title: title,
        department: department,
        status: "Pending"
    };

    tasks.push(newTask);

    res.status(201).json({
        message: "Task added successfully",
        task: newTask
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


// Dashboard Summary Route - SQLite Database


app.get("/api/dashboard", function (req, res) {
    const employeeSql = `
        SELECT
            COUNT(*) AS totalEmployees,
            SUM(CASE WHEN Status = 'In Progress' THEN 1 ELSE 0 END) AS activeOnboardings,
            SUM(CASE WHEN Status = 'Completed' THEN 1 ELSE 0 END) AS completedOnboardings,
            SUM(CASE WHEN Status = 'Not Started' THEN 1 ELSE 0 END) AS notStartedOnboardings
        FROM Employees
    `;

    db.get(employeeSql, [], function (error, row) {
        if (error) {
            return res.status(500).json({
                error: "Failed to fetch dashboard summary."
            });
        }

        const pendingTasks = tasks.filter(function (task) {
            return task.status === "Pending";
        }).length;

        const completedTasks = tasks.filter(function (task) {
            return task.status === "Completed";
        }).length;

        res.json({
            totalEmployees: row.totalEmployees || 0,
            activeOnboardings: row.activeOnboardings || 0,
            completedOnboardings: row.completedOnboardings || 0,
            notStartedOnboardings: row.notStartedOnboardings || 0,
            pendingTasks: pendingTasks,
            completedTasks: completedTasks
        });
    });
});


// Start Server


app.listen(PORT, function () {
    console.log("OnboardFlow API is running on http://localhost:" + PORT);
});