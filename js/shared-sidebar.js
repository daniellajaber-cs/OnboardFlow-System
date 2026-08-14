(function () {
    "use strict";

    var fileName = window.location.pathname.split("/").pop().toLowerCase();
    var storedUser = null;
    try { storedUser = JSON.parse(localStorage.getItem("onboardflowUser") || "null"); } catch (error) { storedUser = null; }
    var role = (fileName === "support.html" || fileName === "settings.html") && storedUser ? storedUser.role : fileName.indexOf("hr-") === 0 ? "HR" :
        fileName.indexOf("manager-") === 0 ? "Manager" :
        fileName.indexOf("employee-") === 0 ? "Employee" : "Admin";

    // The project stores its verified login identity in localStorage. Attach it
    // to every API request made by authenticated pages so the backend can scope
    // Employee and Manager data to the actual signed-in account.
    function logoutFromOnboardFlow() {
        localStorage.removeItem("onboardflowUser");
        window.location.href = "login.html";
    }
    window.logoutFromOnboardFlow = logoutFromOnboardFlow;

    if (storedUser && storedUser.email && storedUser.role && !window.__onboardFlowAuthenticatedFetch) {
        var nativeFetch = window.fetch.bind(window);
        window.fetch = function (resource, options) {
            var url = typeof resource === "string" ? resource : resource && resource.url;
            var parsedUrl = null;
            try { parsedUrl = new URL(url, window.location.href); } catch (error) { parsedUrl = null; }
            var isOnboardFlowApi = parsedUrl && parsedUrl.pathname.indexOf("/api/") === 0 &&
                ((parsedUrl.hostname === "localhost" || parsedUrl.hostname === "127.0.0.1") &&
                    (!parsedUrl.port || parsedUrl.port === "5000"));
            if (!isOnboardFlowApi) return nativeFetch(resource, options);
            var requestOptions = Object.assign({}, options || {});
            requestOptions.headers = new Headers(requestOptions.headers || {});
            if (!requestOptions.headers.has("X-OnboardFlow-User-Email")) {
                requestOptions.headers.set("X-OnboardFlow-User-Email", storedUser.email);
            }
            if (!requestOptions.headers.has("X-OnboardFlow-User-Role")) {
                requestOptions.headers.set("X-OnboardFlow-User-Role", storedUser.role);
            }
            return nativeFetch(resource, requestOptions);
        };
        window.__onboardFlowAuthenticatedFetch = true;
    }

    var navigationByRole = {
        Admin: [
            ["admin-dashboard.html", "Dashboard", "home"], ["employees.html", "Team", "users"], ["workflows.html", "Workflows", "refresh"], ["tasks.html", "Tasks", "check"], ["analytics.html", "Analytics", "chart"], ["templates.html", "Templates", "file"]
        ],
        HR: [
            ["hr-dashboard.html", "Dashboard", "home"], ["hr-team.html", "Team", "users"], ["hr-workflows.html", "Workflows", "refresh"], ["hr-tasks.html", "Tasks", "check"], ["hr-documents.html", "Documents", "file"], ["hr-analytics.html", "Analytics", "chart"], ["hr-templates.html", "Templates", "file"]
        ],
        Manager: [
            ["manager-dashboard.html", "Dashboard", "home"], ["manager-team.html", "My Team", "users"], ["manager-workflows.html", "Workflows", "refresh"], ["manager-tasks.html", "Tasks", "check"], ["manager-analytics.html", "Team Analytics", "chart"],
            ["support.html", "Contact Support", "?"]
        ],
        Employee: [
            ["employee-dashboard.html", "Dashboard", "home"], ["employee-onboarding.html", "My Onboarding", "check"], ["employee-tasks.html", "My Tasks", "check"], ["employee-documents.html", "Documents", "file"],
            ["support.html", "Contact Support", "?"]
        ]
    };
    var homeByRole = { Admin: "admin-dashboard.html", HR: "hr-dashboard.html", Manager: "manager-dashboard.html", Employee: "employee-dashboard.html" };

    function linkMarkup(item) {
        var active = fileName !== "support.html" && fileName !== "settings.html" && item[0].toLowerCase() === fileName;
        return '<a class="sidebar-nav-link' + (active ? ' active' : '') + '" href="' + item[0] + '"' +
            (active ? ' aria-current="page"' : '') + '><span class="sidebar-nav-icon" aria-hidden="true">' + navIcon(item[2]) +
            '</span><span class="sidebar-nav-text">' + item[1] + '</span></a>';
    }

    function navIcon(name) {
        var shapes = { home: '<path d="M3 11l9-8 9 8"></path><path d="M5 10v10h14V10"></path>', users: '<circle cx="9" cy="8" r="4"></circle><path d="M2 21a7 7 0 0 1 14 0"></path><path d="M16 4a4 4 0 0 1 0 8"></path>', refresh: '<path d="M20 11a8 8 0 1 0-2.34 5.66"></path><polyline points="20 4 20 11 13 11"></polyline>', check: '<polyline points="20 6 9 17 4 12"></polyline>', chart: '<line x1="5" y1="20" x2="5" y2="12"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="19" y1="20" x2="19" y2="8"></line>', file: '<path d="M6 2h8l4 4v16H6z"></path><polyline points="14 2 14 6 18 6"></polyline>' };
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (shapes[name] || '') + '</svg>';
    }

    function footerLink(label, icon, href, active) {
        if (!href) return '<span class="sidebar-footer-link disabled" aria-disabled="true"><span class="sidebar-footer-icon">' + icon + '</span><span>' + label + '</span></span>';
        return '<a class="sidebar-footer-link' + (active ? ' active' : '') + '" href="' + href + '"' + (active ? ' aria-current="page"' : '') + '><span class="sidebar-footer-icon">' + icon + '</span><span>' + label + '</span></a>';
    }

    var sidebar = document.getElementById("sidebar");
    if (!sidebar) return;
    sidebar.className = "app-sidebar";
    sidebar.setAttribute("aria-label", role + " navigation");

    var logoutAttributes = role === "Admin" ? 'id="sidebarLogoutBtn" data-logout' :
        role === "HR" ? 'id="sidebarLogout"' : role === "Manager" ? 'id="logoutBtn"' : 'id="sidebarLogoutBtn"';
    sidebar.innerHTML =
        '<div class="sidebar-brand"><a class="sidebar-brand-name" href="' + homeByRole[role] + '">OnboardFlow</a></div>' +
        '<nav class="sidebar-navigation" aria-label="' + role + ' pages"><div class="sidebar-nav-list">' +
            navigationByRole[role].map(linkMarkup).join("") +
        '</div></nav>' +
        '<div class="sidebar-footer">' +
            footerLink("Support", "?", "support.html", fileName === "support.html") +
            footerLink("Settings", '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M4 12a8 8 0 0 1 .2-1.8L2.5 8.9l2-3.4 2 .8A8 8 0 0 1 9.6 4L10 2h4l.4 2a8 8 0 0 1 3.1 2.3l2-.8 2 3.4-1.7 1.3a8 8 0 0 1 0 3.6l1.7 1.3-2 3.4-2-.8a8 8 0 0 1-3.1 2.3L14 22h-4l-.4-2a8 8 0 0 1-3.1-2.3l-2 .8-2-3.4 1.7-1.3A8 8 0 0 1 4 12z"></path></svg>', "settings.html", fileName === "settings.html") +
            '<button type="button" class="sidebar-footer-link sidebar-logout" ' + logoutAttributes + '><span class="sidebar-footer-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg></span><span>Logout</span></button>' +
        '</div>';

    var shellChildren = Array.prototype.slice.call(sidebar.parentElement.children);
    var page = shellChildren.find(function (element) {
        return element !== sidebar && element.tagName === "DIV" && (element.classList.contains("page") || element.classList.contains("dashboard-page"));
    });
    if (page) page.classList.add("app-main");

    var backdrop = document.getElementById("sidebarBackdrop");
    if (backdrop) backdrop.classList.add("sidebar-overlay");

    // Render first, then bind the generated control. Event delegation also
    // covers any page-specific logout button without requiring role-specific IDs.
    var sidebarLogout = sidebar.querySelector(".sidebar-logout");
    if (sidebarLogout) sidebarLogout.addEventListener("click", logoutFromOnboardFlow);
    document.addEventListener("click", function (event) {
        var button = event.target.closest("[data-logout]");
        if (button && !button.classList.contains("sidebar-logout")) logoutFromOnboardFlow();
    });
}());
