// Import Express and CORS
const express = require("express");
const cors = require("cors");

// Create Express app
const app = express();

// Choose port number
const PORT = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Sample employees data
let employees = [
    {
        id: 1,
        fullName: "Daniella Jaber",
        position: "Software Developer",
        department: "Engineering",
        progress: 60,
        status: "In Progress"
    },
    {
        id: 2,
        fullName: "Maya Hassan",
        position: "Marketing Specialist",
        department: "Marketing",
        progress: 100,
        status: "Completed"
    }
];

// Sample onboarding tasks data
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

// Sample demo requests data
let demoRequests = [
    {
        id: 1,
        fullName: "Daniella Jaber",
        email: "daniella@example.com",
        company: "OnboardFlow",
        message: "I would like to request a demo."
    }
];

// Home route
app.get("/", function (req, res) {
    res.json({
        message: "Welcome to OnboardFlow Backend API"
    });
});

// Get all employees
app.get("/api/employees", function (req, res) {
    res.json(employees);
});

// Add new employee
app.post("/api/employees", function (req, res) {
    const fullName = req.body.fullName;
    const position = req.body.position;
    const department = req.body.department;

    if (!fullName || !position || !department) {
        return res.status(400).json({
            error: "Full name, position, and department are required."
        });
    }

    const newEmployee = {
        id: employees.length + 1,
        fullName: fullName,
        position: position,
        department: department,
        progress: 0,
        status: "Not Started"
    };

    employees.push(newEmployee);

    res.status(201).json({
        message: "Employee added successfully",
        employee: newEmployee
    });
});

// Get all onboarding tasks
app.get("/api/tasks", function (req, res) {
    res.json(tasks);
});

// Add new onboarding task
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

// Get all demo requests
app.get("/api/demo-requests", function (req, res) {
    res.json(demoRequests);
});

// Add new demo request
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

// Dashboard summary route
app.get("/api/dashboard", function (req, res) {
    const totalEmployees = employees.length;

    const activeOnboardings = employees.filter(function (employee) {
        return employee.status === "In Progress";
    }).length;

    const completedOnboardings = employees.filter(function (employee) {
        return employee.status === "Completed";
    }).length;

    const pendingTasks = tasks.filter(function (task) {
        return task.status === "Pending";
    }).length;

    const completedTasks = tasks.filter(function (task) {
        return task.status === "Completed";
    }).length;

    let totalProgress = 0;

    employees.forEach(function (employee) {
        totalProgress += employee.progress;
    });

    const averageProgress = Math.round(totalProgress / employees.length);

    res.json({
        totalEmployees: totalEmployees,
        activeOnboardings: activeOnboardings,
        completedOnboardings: completedOnboardings,
        pendingTasks: pendingTasks,
        completedTasks: completedTasks,
        averageProgress: averageProgress
    });
});

// Start server
app.listen(PORT, function () {
    console.log("OnboardFlow API is running on http://localhost:" + PORT);
});