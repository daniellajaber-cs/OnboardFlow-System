
// OnboardFlow Database Connection
// Week 4 - SQLite Database Integration

const sqlite3 = require("sqlite3").verbose();

// Connect to SQLite database file
const db = new sqlite3.Database("./onboardflow.db", function (error) {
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

// Export database connection
module.exports = db;