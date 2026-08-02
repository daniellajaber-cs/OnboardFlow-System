
// OnboardFlow Login Page
// Week 5 - Authentication System


const loginForm = document.getElementById("loginForm");
const loginEmail = document.getElementById("loginEmail");
const loginPassword = document.getElementById("loginPassword");
const loginError = document.getElementById("loginError");
const loginSuccess = document.getElementById("loginSuccess");

const LOGIN_API_URL = "http://localhost:5000/api/auth/login";

function showError(message) {
    if (loginError) {
        loginError.textContent = message;
        loginError.classList.remove("hidden");
    }

    if (loginSuccess) {
        loginSuccess.classList.add("hidden");
    }
}

function showSuccess(message) {
    if (loginSuccess) {
        loginSuccess.textContent = message;
        loginSuccess.classList.remove("hidden");
    }

    if (loginError) {
        loginError.classList.add("hidden");
    }
}

function isValidEmail(email) {
    return email.includes("@") && email.includes(".");
}

function getDashboardByRole(role) {
    if (role === "Admin") {
        return "admin-dashboard.html";
    }

    if (role === "HR") {
        return "hr-dashboard.html";
    }

    if (role === "Manager") {
        return "manager-dashboard.html";
    }

    if (role === "Employee") {
        return "employee-dashboard.html";
    }

    return "dashboard.html";
}

if (loginForm) {
    loginForm.addEventListener("submit", async function (event) {
        event.preventDefault();

        const email = loginEmail.value.trim();
        const password = loginPassword.value.trim();

        if (email === "" || password === "") {
            showError("Email and password are required.");
            return;
        }

        if (!isValidEmail(email)) {
            showError("Please enter a valid email address.");
            return;
        }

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
                showError(data.error || "Login failed.");
                return;
            }

            localStorage.setItem("onboardflowUser", JSON.stringify(data.user));

            showSuccess("Login successful. Redirecting...");

            const dashboardPage = getDashboardByRole(data.user.role);

            setTimeout(function () {
                window.location.href = dashboardPage;
            }, 700);

        } catch (error) {
            console.error("Login error:", error);
            showError("Could not connect to backend. Make sure the server is running.");
        }
    });
}