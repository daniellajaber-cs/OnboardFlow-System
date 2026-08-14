(function () {
    "use strict";
    var icon = '<span class="app-search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"></circle><line x1="16.65" y1="16.65" x2="21" y2="21"></line></svg></span>';

    document.querySelectorAll('input[type="search"]').forEach(function (input) {
        if (input.classList.contains("app-search-input")) return;
        var container = input.parentElement;
        if (!container) return;

        container.classList.add("app-search");
        container.classList.add(container.closest("header, .topbar, .support-topbar") ? "app-search-topbar" : "app-search-filter");
        input.classList.add("app-search-input");
        if (!input.getAttribute("aria-label")) input.setAttribute("aria-label", input.placeholder || "Search");

        Array.prototype.slice.call(container.children).forEach(function (child) {
            if (child !== input && !child.classList.contains("app-search-clear")) child.remove();
        });
        input.insertAdjacentHTML("beforebegin", icon);

        var ancestor = container.parentElement;
        while (ancestor && ancestor !== document.body && !ancestor.matches("header, main, section, form, .filters, .filter-card")) {
            if (/search/i.test(ancestor.className || "")) ancestor.classList.add("app-search-host");
            ancestor = ancestor.parentElement;
        }
    });
}());
