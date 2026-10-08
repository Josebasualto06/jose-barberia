import { describe, expect, it } from "vitest";

import { goalProgress, openDaysBetween, pareto } from "@/lib/business-metrics";

// Martes a sábado.
const OPEN = new Set([2, 3, 4, 5, 6]);

describe("pareto", () => {
  it("con pocos clientes no calcula (no tendría sentido)", () => {
    expect(pareto([100, 50, 10])).toBeNull();
  });

  it("parte de los ingresos que aporta el 20% que más gasta", () => {
    // 10 clientes: los 2 mayores aportan 500 de 1000.
    const result = pareto([300, 200, 100, 100, 100, 50, 50, 50, 25, 25]);
    expect(result).toEqual({ clients: 10, topCount: 2, topShare: 0.5 });
  });

  it("ignora clientes sin gasto", () => {
    expect(pareto([...new Array(9).fill(100), 0, 0])).toBeNull();
  });
});

describe("openDaysBetween", () => {
  it("cuenta solo los días con horario", () => {
    // 1 al 11 de octubre de 2026: jueves 1 ... domingo 11. Abiertos: 1,2,3,6,7,8,9,10 = 8.
    expect(openDaysBetween("2026-10-01", "2026-10-11", OPEN)).toBe(8);
  });
});

describe("goalProgress", () => {
  const base = { goal: 2_000_000, today: "2026-10-15", openWeekdays: OPEN };

  it("a buen ritmo cuando lo que falta por día está bajo el promedio real", () => {
    // Del 1 al 15 de octubre hay 11 días abiertos; del 16 al 31, 12.
    const result = goalProgress({ ...base, realized: 1_100_000, booked: 200_000 });
    expect(result.remainingOpenDays).toBe(12);
    expect(result.gapAfterBooked).toBe(700_000);
    expect(Math.round(result.neededPerOpenDay)).toBe(58_333);
    expect(result.averagePerOpenDay).toBe(100_000);
    expect(result.status).toBe("a-buen-ritmo");
  });

  it("bajo el ritmo cuando habría que ganar más por día que el promedio", () => {
    expect(goalProgress({ ...base, realized: 440_000, booked: 0 }).status).toBe("bajo-el-ritmo");
  });

  it("cubierta cuando lo ya agendado alcanza; lograda cuando lo ganado alcanza", () => {
    expect(goalProgress({ ...base, realized: 1_500_000, booked: 600_000 }).status).toBe("cubierta");
    expect(goalProgress({ ...base, realized: 2_100_000, booked: 0 }).status).toBe("lograda");
  });

  it("último día del mes sin días de atención restantes", () => {
    expect(goalProgress({ ...base, today: "2026-10-31", realized: 100_000, booked: 0 }).status).toBe("sin-dias");
  });
});
