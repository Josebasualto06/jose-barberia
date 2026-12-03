import { describe, expect, it } from "vitest";

import { formatCLP, parseClpInput } from "@/lib/money";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { isValidSlug, slugify } from "@/lib/slug";
import { addDaysToDate, utcToZonedParts, zonedToUtc } from "@/lib/time";
import { businessHoursSchema, businessSettingsSchema, serviceSchema, timeBlockSchema } from "@/lib/validation/business";

const SCL = "America/Santiago";

describe("normalizePhone", () => {
  it.each(["9 1234 5678", "+56 9 1234 5678", "56912345678", "912345678", "+56912345678"])(
    "normaliza el mismo celular chileno escrito como %s",
    (raw) => expect(normalizePhone(raw)).toBe("+56912345678"),
  );

  it("acepta números extranjeros con prefijo", () => {
    expect(normalizePhone("+1 415 555 2671")).toBe("+14155552671");
  });

  it.each(["12345", "", "hola", "+56 9 1234"])("rechaza %s", (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });
});

describe("slug", () => {
  it("convierte nombres con tildes y espacios", () => {
    expect(slugify("Barbería Don José  ")).toBe("barberia-don-jose");
    expect(slugify("JB  Barber & Co.")).toBe("jb-barber-co");
  });

  it.each(["jb-barberia", "barberia-dd4587420f52", "abc"])("acepta %s", (slug) => {
    expect(isValidSlug(slug)).toBe(true);
  });

  it.each(["ab", "-jb", "jb-", "jb--barberia", "JB", "barbería", "app", "reservar", "a".repeat(51)])(
    "rechaza %s",
    (slug) => expect(isValidSlug(slug)).toBe(false),
  );
});

describe("zonas horarias de Chile", () => {
  it("invierno es UTC-4 y verano UTC-3", () => {
    expect(zonedToUtc("2026-07-15", "10:00", SCL).toISOString()).toBe("2026-07-15T14:00:00.000Z");
    expect(zonedToUtc("2026-01-15", "10:00", SCL).toISOString()).toBe("2026-01-15T13:00:00.000Z");
  });

  it("una hora que no existe (inicio del horario de verano) avanza a la siguiente válida", () => {
    // 6-sep-2026: el reloj salta de 00:00 a 01:00.
    expect(zonedToUtc("2026-09-06", "00:30", SCL).toISOString()).toBe("2026-09-06T04:30:00.000Z");
    expect(zonedToUtc("2026-09-06", "01:30", SCL).toISOString()).toBe("2026-09-06T04:30:00.000Z");
  });

  it("una hora repetida (fin del horario de verano) toma la primera ocurrencia", () => {
    // 4-abr-2026: a las 24:00 el reloj vuelve a 23:00; 23:30 ocurre dos veces.
    expect(zonedToUtc("2026-04-04", "23:30", SCL).toISOString()).toBe("2026-04-05T02:30:00.000Z");
  });

  it("ida y vuelta UTC <-> hora local", () => {
    const instant = zonedToUtc("2026-10-20", "14:00", SCL);
    expect(utcToZonedParts(instant, SCL)).toEqual({ date: "2026-10-20", time: "14:00" });
  });

  it("Punta Arenas no tiene cambio de horario (siempre UTC-3)", () => {
    expect(zonedToUtc("2026-07-15", "10:00", "America/Punta_Arenas").toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });

  it("suma días cruzando meses y años", () => {
    expect(addDaysToDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToDate("2026-03-01", -1)).toBe("2026-02-28");
  });
});

describe("formatCLP", () => {
  it("usa punto de miles y sin decimales", () => {
    expect(formatCLP(12000).replace(/\s/g, "")).toBe("$12.000");
  });
});

describe("businessSettingsSchema", () => {
  const base = {
    fullName: "José",
    businessName: "JB Barbería",
    city: "Casablanca",
    slug: "jb-barberia",
    whatsappPhone: "9 1234 5678",
    instagram: "@jb.barberia",
    slotStepMinutes: 15,
    bufferMinutes: 0,
    minNoticeHours: 2,
    maxAdvanceDays: 30,
    cancellationNoticeHours: 2,
    reviewUrl: "",
    remindDayBefore: true,
    remindSameDay: true,
  };

  it("normaliza WhatsApp e Instagram", () => {
    const parsed = businessSettingsSchema.parse(base);
    expect(parsed.whatsappPhone).toBe("+56912345678");
    expect(parsed.instagram).toBe("jb.barberia");
  });

  it("acepta un link de Instagram completo y campos opcionales vacíos", () => {
    expect(businessSettingsSchema.parse({ ...base, instagram: "https://instagram.com/jb.barberia/" }).instagram).toBe(
      "jb.barberia",
    );
    const parsed = businessSettingsSchema.parse({ ...base, whatsappPhone: "", instagram: "" });
    expect(parsed.whatsappPhone).toBeNull();
    expect(parsed.instagram).toBeNull();
  });

  it("rechaza slug reservado, WhatsApp inválido e intervalo fuera de la lista", () => {
    const result = businessSettingsSchema.safeParse({ ...base, slug: "admin", whatsappPhone: "123", slotStepMinutes: 7 });
    expect(result.success).toBe(false);
    const paths = result.error?.issues.map((issue) => issue.path[0]);
    expect(paths).toEqual(expect.arrayContaining(["slug", "whatsappPhone", "slotStepMinutes"]));
  });
});

describe("businessHoursSchema", () => {
  it("acepta pausa de almuerzo y rechaza bloques cruzados el mismo día", () => {
    expect(
      businessHoursSchema.safeParse({
        blocks: [
          { weekday: 1, opens: "10:00", closes: "14:00" },
          { weekday: 1, opens: "15:00", closes: "19:00" },
          { weekday: 2, opens: "13:00", closes: "16:00" },
        ],
      }).success,
    ).toBe(true);

    expect(
      businessHoursSchema.safeParse({
        blocks: [
          { weekday: 1, opens: "10:00", closes: "14:00" },
          { weekday: 1, opens: "13:00", closes: "16:00" },
        ],
      }).success,
    ).toBe(false);
  });

  it("bloques pegados (14:00-15:00 y 15:00-16:00) no se cruzan", () => {
    expect(
      businessHoursSchema.safeParse({
        blocks: [
          { weekday: 3, opens: "14:00", closes: "15:00" },
          { weekday: 3, opens: "15:00", closes: "16:00" },
        ],
      }).success,
    ).toBe(true);
  });

  it("rechaza cierre antes de la apertura", () => {
    expect(businessHoursSchema.safeParse({ blocks: [{ weekday: 1, opens: "18:00", closes: "10:00" }] }).success).toBe(
      false,
    );
  });
});

describe("timeBlockSchema", () => {
  const base = { allDay: false, startDate: "2026-10-20", startTime: "14:00", endDate: "2026-10-20", endTime: "16:00", reason: "" };

  it("acepta un bloqueo por horas y uno de día completo de un solo día", () => {
    expect(timeBlockSchema.safeParse(base).success).toBe(true);
    expect(timeBlockSchema.safeParse({ ...base, allDay: true, startTime: "", endTime: "" }).success).toBe(true);
  });

  it("rechaza término antes del inicio", () => {
    expect(timeBlockSchema.safeParse({ ...base, endTime: "13:00" }).success).toBe(false);
    expect(timeBlockSchema.safeParse({ ...base, allDay: true, endDate: "2026-10-19" }).success).toBe(false);
  });
});

describe("parseClpInput (precio escrito por una persona)", () => {
  it.each([
    ["12000", 12000],
    ["12.000", 12000],
    ["12,000", 12000],
    ["$ 12.000", 12000],
    ["1.200.000", 1200000],
    ["0", 0],
  ])("%s -> %d", (raw, expected) => expect(parseClpInput(raw)).toBe(expected));

  it.each(["12.5", "9.990,5", "12.00", "12.0000", "1.2.3", "", "abc", "-500"])(
    "%s es ambiguo o inválido -> NaN",
    (raw) => expect(parseClpInput(raw)).toBeNaN(),
  );
});

describe("serviceSchema", () => {
  const base = { name: "Corte", price: "12.000", durationMinutes: 30, active: true };

  it("convierte el precio chileno a pesos enteros", () => {
    expect(serviceSchema.parse(base).price).toBe(12000);
  });

  it("rechaza precio ambiguo, vacío o fuera de rango y duración inválida", () => {
    expect(serviceSchema.safeParse({ ...base, price: "9.990,5" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, price: "" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, price: "2.000.000" }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...base, name: " ", durationMinutes: 2 }).success).toBe(false);
  });
});

describe("formatPhone", () => {
  it("agrupa celulares chilenos y deja el resto con formato internacional", () => {
    expect(formatPhone("+56912345678")).toBe("+56 9 1234 5678");
    expect(formatPhone("+14155552671")).toBe("+1 415 555 2671");
  });
});
