import { describe, expect, it } from "vitest";

import { DEMO_HOURS, DEMO_SERVICES, generateDemoData } from "../../scripts/demo-data";
import { normalizePhone } from "@/lib/phone";

const TODAY = "2026-10-07";
const data = generateDemoData({ seed: 7, today: TODAY });
const duration = new Map(DEMO_SERVICES.map((service) => [service.key, service.durationMinutes]));
const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

describe("generateDemoData", () => {
  it("es determinista: misma semilla, mismos datos", () => {
    expect(generateDemoData({ seed: 7, today: TODAY })).toEqual(data);
    expect(generateDemoData({ seed: 8, today: TODAY })).not.toEqual(data);
  });

  it("genera un volumen realista (cientos de citas)", () => {
    expect(data.appointments.length).toBeGreaterThan(400);
    expect(data.clients.length).toBe(180);
  });

  it("nunca produce citas traslapadas", () => {
    const byDate = new Map<string, { from: number; to: number }[]>();
    for (const appointment of data.appointments) {
      const from = minutes(appointment.time);
      const list = byDate.get(appointment.date) ?? [];
      list.push({ from, to: from + duration.get(appointment.serviceKey)! });
      byDate.set(appointment.date, list);
    }
    for (const list of byDate.values()) {
      list.sort((a, b) => a.from - b.from);
      for (let index = 1; index < list.length; index++) expect(list[index]!.from).toBeGreaterThanOrEqual(list[index - 1]!.to);
    }
  });

  it("todas las citas caen dentro del horario de atención", () => {
    for (const appointment of data.appointments) {
      const weekday = new Date(`${appointment.date}T12:00:00Z`).getUTCDay();
      const from = minutes(appointment.time);
      const to = from + duration.get(appointment.serviceKey)!;
      const fits = DEMO_HOURS.some((block) => block.weekday === weekday && from >= minutes(block.opens) && to <= minutes(block.closes));
      expect(fits, `${appointment.date} ${appointment.time}`).toBe(true);
    }
  });

  it("estados coherentes con el tiempo y tasa de inasistencias realista", () => {
    const past = data.appointments.filter((a) => a.date <= TODAY);
    const future = data.appointments.filter((a) => a.date > TODAY);
    expect(future.every((a) => a.status === "pendiente" || a.status === "confirmada")).toBe(true);
    expect(past.some((a) => a.status === "pendiente" || a.status === "confirmada")).toBe(false);
    const noShowRate = past.filter((a) => a.status === "no_show").length / past.length;
    expect(noShowRate).toBeGreaterThan(0.03);
    expect(noShowRate).toBeLessThan(0.15);
  });

  it("viernes y sábado tienen más citas que martes", () => {
    const count = (weekday: number) => data.appointments.filter((a) => new Date(`${a.date}T12:00:00Z`).getUTCDay() === weekday).length;
    expect(count(6)).toBeGreaterThan(count(2));
    expect(count(5)).toBeGreaterThan(count(2));
  });

  it("respeta las vacaciones y usa teléfonos válidos y únicos", () => {
    const vacation = data.blocks.find((block) => block.reason === "Vacaciones")!;
    expect(data.appointments.some((a) => a.date >= vacation.startDate && a.date < vacation.endDate)).toBe(false);
    const phones = data.clients.map((client) => client.phone);
    expect(new Set(phones).size).toBe(phones.length);
    expect(phones.every((phone) => normalizePhone(phone) === phone)).toBe(true);
  });
});
