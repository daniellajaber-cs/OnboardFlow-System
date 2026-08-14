document.addEventListener("DOMContentLoaded", function () {
    "use strict";

    const LOGIN_API_URL = "http://localhost:5000/api/auth/login";
    const STORAGE_KEY = "onboardflowUser";
    const DASHBOARD_PAGES = {
        Admin: "admin-dashboard.html",
        HR: "hr-dashboard.html",
        Manager: "manager-dashboard.html",
        Employee: "employee-dashboard.html"
    };

    const loginForm = document.getElementById("loginForm");
    const emailInput = document.getElementById("loginEmail");
    const passwordInput = document.getElementById("loginPassword");
    const errorBox = document.getElementById("loginError");
    const successBox = document.getElementById("loginSuccess");
    const submitButton = loginForm ? loginForm.querySelector('button[type="submit"]') : null;

    function clearMessages() {
        if (errorBox) {
            errorBox.textContent = "";
        }

        if (successBox) {
            successBox.textContent = "";
        }
    }

    function showError(message) {
        if (errorBox) {
            errorBox.textContent = message;
        }

        if (successBox) {
            successBox.textContent = "";
        }
    }

    function showSuccess(message) {
        if (successBox) {
            successBox.textContent = message;
        }

        if (errorBox) {
            errorBox.textContent = "";
        }
    }

    function setSubmitting(isSubmitting) {
        if (!submitButton) {
            return;
        }

        submitButton.disabled = isSubmitting;
        submitButton.setAttribute("aria-busy", String(isSubmitting));
        submitButton.textContent = isSubmitting ? "Signing In..." : "Sign In";
    }

    function redirectByRole(role) {
        const dashboardPage = DASHBOARD_PAGES[role];

        if (!dashboardPage) {
            console.error("Unknown role:", role);
            localStorage.removeItem(STORAGE_KEY);

            if (errorBox) {
                errorBox.textContent = "Your account role is not supported.";
            }
            return;
        }

        window.location.href = dashboardPage;
    }

    function isValidStoredUser(value) {
        if (!value || typeof value !== "object") {
            return false;
        }

        return Boolean(value.role);
    }

    try {
        const storedUser = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");

        if (storedUser && !isValidStoredUser(storedUser)) {
            localStorage.removeItem(STORAGE_KEY);
        }
    } catch (error) {
        localStorage.removeItem(STORAGE_KEY);
    }

    if (!loginForm || !emailInput || !passwordInput) {
        console.error("Login form elements were not found.");
        return;
    }

    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();
        clearMessages();

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        if (!email || !password) {
            showError("Please enter your email and password.");
            return;
        }

        setSubmitting(true);

        try {
            const response = await fetch(LOGIN_API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    email: email,
                    password: password
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || data.error || "Invalid email or password.");
            }

            if (!data.user || !data.user.role) {
                throw new Error("Login response did not contain valid user information.");
            }

            const incomingRole = data.user.role;
            const exactRole = ["Admin", "HR", "Manager", "Employee"].includes(incomingRole)
                ? incomingRole
                : "";

            if (!exactRole) {
                throw new Error("Your account role is not supported.");
            }

            localStorage.setItem(STORAGE_KEY, JSON.stringify(data.user));
            showSuccess("Login successful.");
            redirectByRole(exactRole);
        } catch (error) {
            console.error("Login error:", error);
            showError(error.message || "Unable to sign in. Please try again.");
        } finally {
            setSubmitting(false);
        }
    });
});
