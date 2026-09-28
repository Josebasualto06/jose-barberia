(function () {
    function chartKeyFor(wrap) {
        return wrap.querySelector("canvas")?.id || null;
    }

    function restoreChartHeights() {
        document.querySelectorAll(".chart-wrap").forEach((wrap) => {
            const key = chartKeyFor(wrap);
            if (!key) return;
            const saved = localStorage.getItem(`jb-chart-height:${key}`);
            if (saved) wrap.style.height = saved;
        });
    }

    function observeChartResize() {
        if (!window.ResizeObserver) return;
        const observer = new ResizeObserver((entries) => {
            entries.forEach((entry) => {
                const key = chartKeyFor(entry.target);
                if (!key) return;
                localStorage.setItem(`jb-chart-height:${key}`, `${Math.round(entry.contentRect.height)}px`);
            });
        });
        document.querySelectorAll(".chart-wrap").forEach((wrap) => observer.observe(wrap));
    }

    function layoutKeyFor(container) {
        const index = [...document.querySelectorAll(".layout-grid")].indexOf(container);
        return `jb-layout:${window.location.pathname}:${index}`;
    }

    function restoreOrder(container) {
        const saved = JSON.parse(localStorage.getItem(layoutKeyFor(container)) || "null");
        if (!saved) return;
        const byId = new Map([...container.children].map((panel) => [panel.dataset.panelId, panel]));
        saved.forEach((id) => {
            const panel = byId.get(id);
            if (panel) container.appendChild(panel);
        });
    }

    function persistOrder(container) {
        const order = [...container.children].map((panel) => panel.dataset.panelId);
        localStorage.setItem(layoutKeyFor(container), JSON.stringify(order));
    }

    function enableDragReorder(container) {
        let dragged = null;

        container.querySelectorAll(".panel-drag-handle").forEach((handle) => {
            handle.addEventListener("dragstart", (event) => {
                dragged = handle.closest(".panel");
                dragged.classList.add("dragging");
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setDragImage(dragged, 20, 20);
            });
            handle.addEventListener("dragend", () => {
                dragged?.classList.remove("dragging");
                dragged = null;
                container.querySelectorAll(".panel").forEach((panel) => panel.classList.remove("drag-over"));
                persistOrder(container);
            });
        });

        container.querySelectorAll(".panel[data-panel-id]").forEach((panel) => {
            panel.addEventListener("dragover", (event) => {
                if (!dragged || dragged === panel) return;
                event.preventDefault();
                panel.classList.add("drag-over");
            });
            panel.addEventListener("dragleave", () => panel.classList.remove("drag-over"));
            panel.addEventListener("drop", (event) => {
                if (!dragged || dragged === panel) return;
                event.preventDefault();
                panel.classList.remove("drag-over");
                const panels = [...container.children];
                if (panels.indexOf(dragged) < panels.indexOf(panel)) {
                    panel.after(dragged);
                } else {
                    panel.before(dragged);
                }
            });
        });
    }

    function resetLayout() {
        document.querySelectorAll(".chart-wrap canvas").forEach((canvas) => {
            localStorage.removeItem(`jb-chart-height:${canvas.id}`);
        });
        document.querySelectorAll(".layout-grid").forEach((container, index) => {
            localStorage.removeItem(`jb-layout:${window.location.pathname}:${index}`);
        });
        window.location.reload();
    }

    document.addEventListener("DOMContentLoaded", () => {
        restoreChartHeights();
        document.querySelectorAll(".layout-grid").forEach((container) => {
            restoreOrder(container);
            enableDragReorder(container);
        });
        observeChartResize();
        document.querySelectorAll("[data-reset-layout]").forEach((button) => {
            button.addEventListener("click", resetLayout);
        });
    });
})();
