(function () {
    const root = document.documentElement;
    const savedTheme = localStorage.getItem("jb-theme") || "dark";
    root.dataset.theme = savedTheme;

    function updateThemeIcons() {
        const icon = root.dataset.theme === "dark" ? "bi-moon-stars" : "bi-sun";
        document.querySelectorAll("#themeToggle i, #themeToggleMobile i").forEach((item) => {
            item.className = `bi ${icon}`;
        });
    }

    function toggleTheme() {
        root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
        localStorage.setItem("jb-theme", root.dataset.theme);
        updateThemeIcons();
    }

    document.addEventListener("DOMContentLoaded", () => {
        updateThemeIcons();
        document.querySelectorAll("#themeToggle, #themeToggleMobile").forEach((button) => {
            button.addEventListener("click", toggleTheme);
        });

        document.querySelectorAll(".service-select").forEach((select) => {
            select.addEventListener("change", () => {
                const form = select.closest("form");
                const priceInput = form?.querySelector(".price-input");
                const option = select.options[select.selectedIndex];
                if (priceInput && option?.dataset.price) {
                    priceInput.value = option.dataset.price;
                }
            });
        });

        const createModal = document.getElementById("createAppointmentModal");
        if (createModal) {
            createModal.addEventListener("show.bs.modal", (event) => {
                const trigger = event.relatedTarget;
                const date = trigger?.getAttribute("data-date");
                const hour = trigger?.getAttribute("data-hour");
                const dateInput = createModal.querySelector("#appointmentDateInput");
                const hourInput = createModal.querySelector("#appointmentHourSelect");
                if (date && dateInput) dateInput.value = date;
                if (hour && hourInput) hourInput.value = hour;
            });
        }

        document.querySelectorAll("[data-confirm]").forEach((button) => {
            button.addEventListener("click", (event) => {
                if (!confirm(button.dataset.confirm)) {
                    event.preventDefault();
                    event.stopPropagation();
                }
            });
        });
    });
})();

