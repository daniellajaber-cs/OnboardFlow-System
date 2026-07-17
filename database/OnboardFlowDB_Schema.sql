-- =============================================
-- OnboardFlow Database Schema
-- Employee Onboarding Management System
-- =============================================

-- Create Database
CREATE DATABASE OnboardFlowDB;
GO

USE OnboardFlowDB;
GO

-- =============================================
-- 1. Roles Table
-- Stores system roles such as Admin, HR, Manager, Employee
-- =============================================
CREATE TABLE Roles (
    Id INT PRIMARY KEY IDENTITY(1,1),
    RoleName VARCHAR(50) NOT NULL UNIQUE
);

-- =============================================
-- 2. Departments Table
-- Stores company departments
-- =============================================
CREATE TABLE Departments (
    Id INT PRIMARY KEY IDENTITY(1,1),
    DepartmentName VARCHAR(100) NOT NULL UNIQUE
);

-- =============================================
-- 3. Users Table
-- Stores users who will log in to the system
-- =============================================
CREATE TABLE Users (
    Id INT PRIMARY KEY IDENTITY(1,1),
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(150) NOT NULL UNIQUE,
    PasswordHash VARCHAR(255) NOT NULL,
    RoleId INT NOT NULL,
    DepartmentId INT NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (RoleId) REFERENCES Roles(Id),
    FOREIGN KEY (DepartmentId) REFERENCES Departments(Id)
);

-- =============================================
-- 4. Employees Table
-- Stores employee profile information
-- =============================================
CREATE TABLE Employees (
    Id INT PRIMARY KEY IDENTITY(1,1),
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(150) NOT NULL UNIQUE,
    Position VARCHAR(100) NOT NULL,
    DepartmentId INT NOT NULL,
    ManagerId INT NULL,
    StartDate DATE NOT NULL,
    Status VARCHAR(50) DEFAULT 'Active',
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (DepartmentId) REFERENCES Departments(Id),
    FOREIGN KEY (ManagerId) REFERENCES Users(Id)
);

-- =============================================
-- 5. OnboardingProcesses Table
-- Stores the main onboarding process for each employee
-- =============================================
CREATE TABLE OnboardingProcesses (
    Id INT PRIMARY KEY IDENTITY(1,1),
    EmployeeId INT NOT NULL,
    StartDate DATE NOT NULL,
    TargetDate DATE NULL,
    Progress INT DEFAULT 0,
    Status VARCHAR(50) DEFAULT 'Not Started',
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (EmployeeId) REFERENCES Employees(Id)
);

-- =============================================
-- 6. OnboardingTasks Table
-- Stores tasks related to each onboarding process
-- =============================================
CREATE TABLE OnboardingTasks (
    Id INT PRIMARY KEY IDENTITY(1,1),
    OnboardingProcessId INT NOT NULL,
    TaskTitle VARCHAR(150) NOT NULL,
    DepartmentId INT NULL,
    AssignedToUserId INT NULL,
    Status VARCHAR(50) DEFAULT 'Pending',
    Priority VARCHAR(50) DEFAULT 'Medium',
    DueDate DATE NULL,
    CompletedAt DATETIME NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (OnboardingProcessId) REFERENCES OnboardingProcesses(Id),
    FOREIGN KEY (DepartmentId) REFERENCES Departments(Id),
    FOREIGN KEY (AssignedToUserId) REFERENCES Users(Id)
);

-- =============================================
-- 7. DemoRequests Table
-- Stores request demo form submissions from the landing page
-- =============================================
CREATE TABLE DemoRequests (
    Id INT PRIMARY KEY IDENTITY(1,1),
    FullName VARCHAR(100) NOT NULL,
    Email VARCHAR(150) NOT NULL,
    CompanyName VARCHAR(150) NOT NULL,
    Message VARCHAR(500) NOT NULL,
    CreatedAt DATETIME DEFAULT GETDATE()
);

-- =============================================
-- 8. Notifications Table
-- Stores user notifications
-- =============================================
CREATE TABLE Notifications (
    Id INT PRIMARY KEY IDENTITY(1,1),
    UserId INT NOT NULL,
    Title VARCHAR(150) NOT NULL,
    Message VARCHAR(500) NOT NULL,
    IsRead BIT DEFAULT 0,
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (UserId) REFERENCES Users(Id)
);

-- =============================================
-- 9. ActivityLogs Table
-- Stores system activity history
-- =============================================
CREATE TABLE ActivityLogs (
    Id INT PRIMARY KEY IDENTITY(1,1),
    UserId INT NULL,
    Action VARCHAR(150) NOT NULL,
    Details VARCHAR(500) NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),

    FOREIGN KEY (UserId) REFERENCES Users(Id)
);

-- =============================================
-- Insert Sample Roles
-- =============================================
INSERT INTO Roles (RoleName)
VALUES
('Admin'),
('HR Manager'),
('Department Manager'),
('Employee'),
('Task Assignee');

-- =============================================
-- Insert Sample Departments
-- =============================================
INSERT INTO Departments (DepartmentName)
VALUES
('Human Resources'),
('Engineering'),
('Information Technology'),
('Marketing'),
('Finance'),
('Security');

-- =============================================
-- Insert Sample Users
-- PasswordHash values are sample placeholders only
-- =============================================
INSERT INTO Users (FullName, Email, PasswordHash, RoleId, DepartmentId)
VALUES
('Sarah Mansour', 'sarah@onboardflow.com', 'hashed_password_here', 1, 1),
('Rania Ali', 'rania@onboardflow.com', 'hashed_password_here', 2, 1),
('Rami Saad', 'rami@onboardflow.com', 'hashed_password_here', 3, 2),
('Ahmad Hassan', 'ahmad@onboardflow.com', 'hashed_password_here', 5, 3);

-- =============================================
-- Insert Sample Employees
-- =============================================
INSERT INTO Employees (FullName, Email, Position, DepartmentId, ManagerId, StartDate, Status)
VALUES
('Daniella Jaber', 'daniella@company.com', 'Software Developer', 2, 3, '2026-08-03', 'Active'),
('Maya Hassan', 'maya@company.com', 'Marketing Specialist', 4, NULL, '2026-08-05', 'Active');

-- =============================================
-- Insert Sample Onboarding Process
-- =============================================
INSERT INTO OnboardingProcesses (EmployeeId, StartDate, TargetDate, Progress, Status)
VALUES
(1, '2026-08-03', '2026-08-10', 60, 'In Progress'),
(2, '2026-08-05', '2026-08-12', 0, 'Not Started');

-- =============================================
-- Insert Sample Onboarding Tasks
-- =============================================
INSERT INTO OnboardingTasks (OnboardingProcessId, TaskTitle, DepartmentId, AssignedToUserId, Status, Priority, DueDate, CompletedAt)
VALUES
(1, 'Submit employment documents', 1, 2, 'Completed', 'High', '2026-08-03', GETDATE()),
(1, 'Create HR employee profile', 1, 2, 'Completed', 'High', '2026-08-03', GETDATE()),
(1, 'Create company email', 3, 4, 'Completed', 'High', '2026-08-04', GETDATE()),
(1, 'Assign developer laptop', 3, 4, 'Pending', 'High', '2026-08-04', NULL),
(1, 'Create GitHub access', 3, 4, 'Pending', 'Medium', '2026-08-05', NULL);

-- =============================================
-- Insert Sample Demo Request
-- =============================================
INSERT INTO DemoRequests (FullName, Email, CompanyName, Message)
VALUES
('Daniella Jaber', 'daniella@example.com', 'OnboardFlow', 'I would like to request a demo for the onboarding system.');