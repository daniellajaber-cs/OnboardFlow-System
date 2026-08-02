(function () {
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
    const errorMessage = document.getElementById("loginError");
    const successMessage = document.getElementById("loginSuccess");
    const submitButton = loginForm ? loginForm.querySelector('button[type="submit"]') : null;

    function showError(message) {
        errorMessage.textContent = message;
        successMessage.textContent = "";
    }

    function showSuccess(message) {
        successMessage.textContent = message;
        errorMessage.textContent = "";
    }

    function setSubmitting(isSubmitting) {
        if (!submitButton) return;

        submitButton.disabled = isSubmitting;
        submitButton.setAttribute("aria-busy", String(isSubmitting));
        submitButton.querySelector("span").textContent = isSubmitting ? "Signing In..." : "Sign In";
    }

    function normalizeRole(role) {
        const value = String(role || "").trim().toLowerCase();

        if (value === "admin" || value === "hr admin") return "Admin";
        if (value === "hr" || value === "human resources") return "HR";
        if (value === "manager" || value === "department manager") return "Manager";
        if (value === "employee") return "Employee";

        return "";
    }

    async function handleLogin(event) {
        event.preventDefault();

        const email = emailInput.value.trim();
        const password = passwordInput.value;

        errorMessage.textContent = "";
        successMessage.textContent = "";

        if (!email || !password) {
            showError("Please enter both your email address and password.");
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

            let data;

            try {
                data = await response.json();
            } catch (parseError) {
                throw new Error("INVALID_SERVER_RESPONSE");
            }

            console.log("Login response:", data);

            if (!response.ok) {
                showError(data.error || data.message || "Login failed. Please check your credentials and try again.");
                return;
            }

            if (!data.user || !data.user.role) {
                showError("Login succeeded, but the server did not return a valid user role.");
                return;
            }

            console.log("User role:", data.user.role);

            const normalizedRole = normalizeRole(data.user.role);
            const dashboardPage = DASHBOARD_PAGES[normalizedRole];

            if (!dashboardPage) {
                showError("Your account role is not supported. Please contact an administrator.");
                return;
            }

            const userToStore = Object.assign({}, data.user, {
                role: normalizedRole
            });

            localStorage.setItem(STORAGE_KEY, JSON.stringify(userToStore));
            showSuccess(data.message || "Login successful. Redirecting...");

            console.log("Redirecting to:", dashboardPage);
            window.location.href = dashboardPage;
        } catch (error) {
            console.error("Login request error:", error);

            if (error.message === "INVALID_SERVER_RESPONSE") {
                showError("The server returned an invalid response. Please try again.");
            } else {
                showError("Unable to connect to the OnboardFlow server. Make sure the backend is running on http://localhost:5000.");
            }
        } finally {
            setSubmitting(false);
        }
    }

    if (!loginForm || !emailInput || !passwordInput || !errorMessage || !successMessage) {
        console.error("Login page setup error: one or more required elements are missing.");
        return;
    }

    loginForm.addEventListener("submit", handleLogin);
}());
