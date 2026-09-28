(function () {
    const blue = "#3b82f6";
    const green = "#10b981";
    const amber = "#f59e0b";
    const red = "#ef4444";
    const slate = "#64748b";

    function ctx(id) {
        const element = document.getElementById(id);
        return element ? element.getContext("2d") : null;
    }

    function money(value) {
        return new Intl.NumberFormat("es-CL", {
            style: "currency",
            currency: "CLP",
            maximumFractionDigits: 0,
        }).format(value || 0);
    }

    function baseOptions(extra = {}) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { labels: { color: getComputedStyle(document.documentElement).getPropertyValue("--text") } },
                tooltip: { mode: "index", intersect: false },
            },
            scales: {
                x: { ticks: { color: slate }, grid: { color: "rgba(148, 163, 184, .12)" } },
                y: { ticks: { color: slate }, grid: { color: "rgba(148, 163, 184, .12)" } },
            },
            ...extra,
        };
    }

    function renderHeatmap() {
        const data = window.heatmapData;
        const target = document.getElementById("occupancyHeatmap");
        if (!data || !target) return;

        target.innerHTML = "";
        target.style.gridTemplateColumns = `76px repeat(${data.days.length}, minmax(84px, 1fr))`;
        target.appendChild(Object.assign(document.createElement("div"), { className: "heatmap-label" }));
        data.days.forEach((day) => {
            const header = document.createElement("div");
            header.className = "heatmap-label";
            header.textContent = day.slice(0, 3);
            target.appendChild(header);
        });

        data.hours.forEach((hour) => {
            const hourLabel = document.createElement("div");
            hourLabel.className = "heatmap-label";
            hourLabel.textContent = hour;
            target.appendChild(hourLabel);

            data.days.forEach((_, dayIndex) => {
                const cellData = data.cells.find((cell) => cell.day === dayIndex && cell.hour === hour);
                const cell = document.createElement("div");
                cell.className = "heatmap-cell";
                cell.style.setProperty("--intensity", cellData ? cellData.intensity : 0);
                cell.textContent = cellData?.value ?? 0;
                cell.title = `${hour} · ${cellData?.value ?? 0} citas`;
                target.appendChild(cell);
            });
        });
    }

    function renderDashboard() {
        const data = window.dashboardData;
        if (!data || !window.Chart) return;

        if (ctx("dailyIncomeChart")) {
            new Chart(ctx("dailyIncomeChart"), {
                type: "line",
                data: { labels: data.dailyIncome.labels, datasets: [{ label: "Ingresos", data: data.dailyIncome.values, borderColor: blue, backgroundColor: "rgba(59,130,246,.16)", fill: true, tension: 0.35 }] },
                options: baseOptions({ scales: { y: { ticks: { callback: money, color: slate } }, x: { ticks: { color: slate } } } }),
            });
        }
        if (ctx("cutsWeekdayChart")) {
            new Chart(ctx("cutsWeekdayChart"), {
                type: "bar",
                data: { labels: data.cutsWeekday.labels, datasets: [{ label: "Cortes", data: data.cutsWeekday.values, backgroundColor: green }] },
                options: baseOptions(),
            });
        }
        if (ctx("serviceDistributionChart")) {
            new Chart(ctx("serviceDistributionChart"), {
                type: "doughnut",
                data: { labels: data.serviceDistribution.labels, datasets: [{ data: data.serviceDistribution.values, backgroundColor: [blue, green, amber, red, "#8b5cf6"] }] },
                options: baseOptions({ scales: {} }),
            });
        }
        if (ctx("topClientsChart")) {
            new Chart(ctx("topClientsChart"), {
                type: "bar",
                data: { labels: data.topClients.labels, datasets: [{ label: "Visitas", data: data.topClients.values, backgroundColor: blue }] },
                options: baseOptions({ indexAxis: "y" }),
            });
        }
        if (ctx("monthlyIncomeChart")) {
            new Chart(ctx("monthlyIncomeChart"), {
                type: "line",
                data: { labels: data.monthlyIncome.labels, datasets: [{ label: "Ingresos", data: data.monthlyIncome.values, borderColor: green, backgroundColor: "rgba(16,185,129,.15)", fill: true, tension: 0.35 }] },
                options: baseOptions({ scales: { y: { ticks: { callback: money, color: slate } }, x: { ticks: { color: slate } } } }),
            });
        }
        if (ctx("newClientsChart")) {
            new Chart(ctx("newClientsChart"), {
                type: "bar",
                data: { labels: data.newClients.labels, datasets: [{ label: "Clientes nuevos", data: data.newClients.values, backgroundColor: amber }] },
                options: baseOptions(),
            });
        }
        if (ctx("retentionChart")) {
            new Chart(ctx("retentionChart"), {
                type: "line",
                data: { labels: data.retention.labels, datasets: [{ label: "Retención %", data: data.retention.values, borderColor: blue, tension: 0.35 }] },
                options: baseOptions(),
            });
        }
        if (ctx("weeklyIncomeChart")) {
            new Chart(ctx("weeklyIncomeChart"), {
                type: "bar",
                data: { labels: data.weeklyIncome.labels, datasets: [{ label: "Ingresos", data: data.weeklyIncome.values, backgroundColor: green }] },
                options: baseOptions({ scales: { y: { ticks: { callback: money, color: slate } }, x: { ticks: { color: slate } } } }),
            });
        }
        renderHeatmap();
    }

    function segmentColor(segment) {
        if (segment === "Cliente VIP") return green;
        if (segment === "Cliente en Riesgo") return red;
        return blue;
    }

    function renderML() {
        const data = window.mlData;
        if (!data || !window.Chart) return;

        if (ctx("demandForecastChart")) {
            new Chart(ctx("demandForecastChart"), {
                type: "line",
                data: {
                    labels: data.demand.daily.map((item) => item.label),
                    datasets: [
                        { label: "Predicción", data: data.demand.daily.map((item) => item.value), borderColor: blue, backgroundColor: "rgba(59,130,246,.14)", fill: true, tension: 0.35 },
                        { label: "Límite bajo", data: data.demand.daily.map((item) => item.lower), borderColor: slate, borderDash: [5, 5], pointRadius: 0 },
                        { label: "Límite alto", data: data.demand.daily.map((item) => item.upper), borderColor: slate, borderDash: [5, 5], pointRadius: 0 },
                    ],
                },
                options: baseOptions(),
            });
        }
        if (ctx("demandImportanceChart")) {
            new Chart(ctx("demandImportanceChart"), {
                type: "bar",
                data: { labels: data.demand.feature_importance.labels, datasets: [{ label: "Importancia %", data: data.demand.feature_importance.values, backgroundColor: green }] },
                options: baseOptions({ indexAxis: "y" }),
            });
        }
        if (ctx("clientClusterChart")) {
            const grouped = {};
            data.clusters.points.forEach((point) => {
                grouped[point.segmento] = grouped[point.segmento] || [];
                grouped[point.segmento].push(point);
            });
            new Chart(ctx("clientClusterChart"), {
                type: "scatter",
                data: {
                    datasets: Object.keys(grouped).map((segment) => ({
                        label: segment,
                        data: grouped[segment].map((point) => ({ x: point.x, y: point.y, cliente: point.cliente })),
                        backgroundColor: segmentColor(segment),
                        pointRadius: 6,
                    })),
                },
                options: baseOptions({
                    plugins: {
                        tooltip: {
                            callbacks: {
                                label: (context) => `${context.raw.cliente}: (${context.raw.x}, ${context.raw.y})`,
                            },
                        },
                        legend: { labels: { color: getComputedStyle(document.documentElement).getPropertyValue("--text") } },
                    },
                }),
            });
        }
        if (ctx("noShowImportanceChart")) {
            new Chart(ctx("noShowImportanceChart"), {
                type: "bar",
                data: { labels: data.no_show.feature_importance.labels, datasets: [{ label: "Peso %", data: data.no_show.feature_importance.values, backgroundColor: red }] },
                options: baseOptions({ indexAxis: "y" }),
            });
        }
    }

    window.JBCharts = { renderDashboard, renderML };
})();

