(function () {
    "use strict";

    var bell = '<span class="ui-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg></span>';
    var menu = '<span class="ui-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="6" x2="20" y2="6"></line><line x1="4" y1="12" x2="20" y2="12"></line><line x1="4" y1="18" x2="20" y2="18"></line></svg></span>';
    var actionClass = /(btn|button|action|control|clear|refresh|submit|save|cancel|upload|download|approve|reject|edit|view|assign|archive|restore|start|complete)/i;

    function isExempt(control) {
        return control.matches(
            ".notification, .notification-button, .manager-notification, " +
            ".icon-button[aria-label*='Notification'], .menu-button, .menu-toggle, " +
            ".modal-close, .close-button, [data-close-modal], .sidebar-logout, .app-sidebar a"
        );
    }

    function isAction(control) {
        return control.tagName === "BUTTON" ||
            (control.tagName === "A" && (actionClass.test(control.className || "") || control.getAttribute("role") === "button"));
    }

    function cleanTextNode(node) {
        var cleaned = node.nodeValue
            .replace(/^\s*[+✓✔→←↻↺▶▸►]+\s*/u, "")
            .replace(/\s*[→←↻↺▶▸►]+\s*$/u, "")
            .replace(/\s+/g, " ");
        if (cleaned !== node.nodeValue) node.nodeValue = cleaned;
    }

    function cleanControl(control) {
        if (!isAction(control) || isExempt(control)) return;
        control.querySelectorAll("svg, .button-icon, .btn-icon, .action-icon, .ui-icon").forEach(function (icon) { icon.remove(); });
        var walker = document.createTreeWalker(control, NodeFilter.SHOW_TEXT);
        var nodes = [], node;
        while ((node = walker.nextNode())) nodes.push(node);
        nodes.forEach(cleanTextNode);
        control.classList.remove("button-with-icon");
    }

    function initializeFixedIcons() {
        document.querySelectorAll(".notification, .notification-button, .manager-notification, .icon-button[aria-label*='Notification']").forEach(function (button) {
            var indicator = button.querySelector("i");
            button.innerHTML = bell + (indicator ? indicator.outerHTML : "");
        });
        document.querySelectorAll(".menu-button, .menu-toggle").forEach(function (button) { button.innerHTML = menu; });
    }

    function cleanTree(root) {
        if (root.nodeType !== 1) return;
        if (root.matches("button, a")) cleanControl(root);
        root.querySelectorAll("button, a").forEach(cleanControl);
    }

    initializeFixedIcons();
    cleanTree(document.body);
    new MutationObserver(function (mutations) {
        mutations.forEach(function (mutation) {
            mutation.addedNodes.forEach(cleanTree);
            if (mutation.type === "characterData" && mutation.target.parentElement) cleanControl(mutation.target.parentElement.closest("button, a") || mutation.target.parentElement);
        });
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
}());
