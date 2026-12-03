import { describe, expect, it } from "vitest";

import { dueReminders, type MessageCandidate, reviewCandidates } from "../../src/lib/reminders";
import { zonedToUtc } from "../../src/lib/time";
import { businessSettingsSchema } from "../../src/lib/validation/business";
import { reminderMessage, reviewMessage, waitlistMessage, whatsappLink } from "../../src/lib/whatsapp";

const TZ = "America/Santiago";
const at = (date: string, time: string) => zonedToUtc(date, time, TZ).toISOString();
// Miércoles 2 de diciembre de 2026, 10:00 en Santiago.
const NOW = new Date(at("2026-12-02", "10:00"));

let seq = 0;
function appt(overrides: Partial<MessageCandidate> & { client?: Partial<NonNullable<MessageCandidate["clients"]>> } = {}): MessageCandidate {
  seq++;
  const { client, ...rest } = overrides;
  return {
    id: `appt-${seq}`,
    starts_at: at("2026-12-03", "11:00"),
    created_at: at("2026-11-25", "09:00"),
    status: "confirmada",
    public_token: `token-${seq}`,
    services: { name: "Corte" },
    reminder_log: [],
    clients: {
      id: `client-${seq}`,
      full_name: "Matías Rojas",
      phone_e164: "+56911111111",
      anonymized_at: null,
      blocked_at: null,
      marketing_consent: false,
      ...client,
    },
    ...rest,
  };
}

const remind = (appointments: MessageCandidate[], options: Partial<{ dayBefore: boolean; sameDay: boolean; now: Date }> = {}) =>
  dueReminders(appointments, { now: NOW, timeZone: TZ, dayBefore: true, sameDay: true, ...options }).map((r) => [r.kind, r.appointment.id]);

describe("dueReminders", () => {
  it("día anterior: citas de mañana reservadas antes de hoy", () => {
    const tomorrow = appt();
    const dayAfter = appt({ starts_at: at("2026-12-04", "11:00") });
    const bookedToday = appt({ created_at: at("2026-12-02", "08:00") });
    expect(remind([tomorrow, dayAfter, bookedToday])).toEqual([["24h", tomorrow.id]]);
  });

  it("2 h antes: citas de las próximas 3 h reservadas antes de ese día", () => {
    const soon = appt({ starts_at: at("2026-12-02", "12:30") });
    const later = appt({ starts_at: at("2026-12-02", "13:30") });
    const bookedThisMorning = appt({ starts_at: at("2026-12-02", "12:00"), created_at: at("2026-12-02", "07:00") });
    const past = appt({ starts_at: at("2026-12-02", "09:30") });
    expect(remind([later, soon, bookedThisMorning, past])).toEqual([["2h", soon.id]]);
  });

  it("solo citas activas y clientes contactables", () => {
    const list = [
      appt({ status: "cancelada" }),
      appt({ status: "completada" }),
      appt({ client: { phone_e164: null, anonymized_at: at("2026-11-01", "10:00"), full_name: "Cliente anonimizado" } }),
      appt({ client: { blocked_at: at("2026-11-30", "10:00") } }),
      appt({ clients: null }),
    ];
    expect(remind(list)).toEqual([]);
    const pending = appt({ status: "pendiente" });
    expect(remind([pending])).toEqual([["24h", pending.id]]);
  });

  it("no repite lo ya enviado u omitido, y respeta los ajustes del barbero", () => {
    const tomorrow = appt({ reminder_log: [{ kind: "24h" }] });
    const soon = appt({ starts_at: at("2026-12-02", "11:00"), reminder_log: [{ kind: "24h" }] });
    expect(remind([tomorrow, soon])).toEqual([["2h", soon.id]]);
    expect(remind([appt(), soon], { dayBefore: false, sameDay: false })).toEqual([]);
  });

  it("ordena por hora de la cita", () => {
    const late = appt({ starts_at: at("2026-12-03", "18:00") });
    const soon = appt({ starts_at: at("2026-12-02", "11:00") });
    const early = appt({ starts_at: at("2026-12-03", "09:00") });
    expect(remind([late, soon, early]).map(([, id]) => id)).toEqual([soon.id, early.id, late.id]);
  });

  it("usa el día local del barbero, no el de UTC (23:30 en Santiago ya es mañana en UTC)", () => {
    const night = new Date(at("2026-12-02", "23:30"));
    const tomorrowMorning = appt({ starts_at: at("2026-12-03", "10:00") });
    expect(remind([tomorrowMorning], { now: night })).toEqual([["24h", tomorrowMorning.id]]);
  });
});

describe("reviewCandidates", () => {
  const completed = (overrides: Parameters<typeof appt>[0] = {}) =>
    appt({ status: "completada", starts_at: at("2026-12-01", "17:00"), ...overrides, client: { marketing_consent: true, ...overrides.client } });
  const review = (appointments: MessageCandidate[], asked: string[] = []) =>
    reviewCandidates(appointments, { now: NOW, askedClientIds: new Set(asked) }).map((c) => c.appointment.id);

  it("solo completadas de los últimos 7 días de clientes que aceptaron promociones", () => {
    const ok = completed();
    const noConsent = completed({ client: { marketing_consent: false } });
    const old = completed({ starts_at: at("2026-11-24", "17:00") });
    const notDone = completed({ status: "no_show" });
    const blocked = completed({ client: { blocked_at: at("2026-12-01", "18:00") } });
    expect(review([ok, noConsent, old, notDone, blocked])).toEqual([ok.id]);
  });

  it("una sola vez por cliente: ya pedida (en cualquier cita) o registrada en esta", () => {
    const asked = completed();
    const logged = completed({ reminder_log: [{ kind: "review" }] });
    expect(review([asked, logged], [asked.clients!.id])).toEqual([]);
  });

  it("si vino dos veces en la semana, una sola fila con la cita más reciente", () => {
    const first = completed({ starts_at: at("2026-11-27", "17:00"), client: { id: "same" } });
    const second = completed({ starts_at: at("2026-12-01", "17:00"), client: { id: "same" } });
    expect(review([second, first])).toEqual([second.id]);
  });
});

describe("mensajes", () => {
  it("el recordatorio lleva el link de la cita para cancelar", () => {
    const text = reminderMessage({ clientName: "Matías", businessName: "JB", serviceName: "Corte", when: "mañana a las 11:00", appointmentUrl: "https://x.cl/cita/t" });
    expect(text).toContain("mañana a las 11:00");
    expect(text).toContain("https://x.cl/cita/t");
  });

  it("la reseña siempre ofrece dejar de recibir mensajes", () => {
    const withLink = reviewMessage({ clientName: "Ana", businessName: "JB", reviewUrl: "https://g.page/r/x", optOutUrl: "https://x.cl/cita/t" });
    const withoutLink = reviewMessage({ clientName: "Ana", businessName: "JB", reviewUrl: "https://g.page/r/x", optOutUrl: null });
    expect(withLink).toMatch(/no quieres recibir más mensajes[^]*https:\/\/x\.cl\/cita\/t/);
    expect(withoutLink).toMatch(/no quieres recibir más mensajes/);
  });

  it("lista de espera: hasta 4 horas, el link para reservar y que es de quien la tome primero", () => {
    const text = waitlistMessage({
      clientName: "Ana",
      businessName: "JB",
      serviceName: "Corte",
      day: "martes 8 de diciembre",
      times: ["10:00", "10:30", "11:00", "11:30", "12:00"],
      bookingUrl: "https://x.cl/reservar/jb?fecha=2026-12-08",
    });
    expect(text).toContain("10:00, 10:30, 11:00, 11:30 y otras");
    expect(text).toContain("https://x.cl/reservar/jb?fecha=2026-12-08");
    expect(text).toContain("de quien la tome primero");
  });

  it("wa.me con número sin '+' y texto codificado", () => {
    expect(whatsappLink("+56911111111", "Hola & chao")).toBe("https://wa.me/56911111111?text=Hola%20%26%20chao");
  });
});

describe("link de reseñas en Negocio", () => {
  const base = {
    fullName: "José",
    businessName: "JB",
    city: "",
    slug: "jb-barberia",
    whatsappPhone: "",
    instagram: "",
    slotStepMinutes: 15,
    bufferMinutes: 0,
    minNoticeHours: 2,
    maxAdvanceDays: 30,
    cancellationNoticeHours: 2,
    remindDayBefore: true,
    remindSameDay: true,
  };
  const parse = (reviewUrl: string) => businessSettingsSchema.safeParse({ ...base, reviewUrl });

  it("acepta https y vacío (= sin link)", () => {
    expect(parse("https://g.page/r/abc/review").data?.reviewUrl).toBe("https://g.page/r/abc/review");
    expect(parse("  ").data?.reviewUrl).toBeNull();
  });

  it.each(["http://g.page/r/abc", "g.page/r/abc", "javascript:alert(1)"])("rechaza %s", (url) => {
    expect(parse(url).success).toBe(false);
  });
});
