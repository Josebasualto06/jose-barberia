/**
 * Generador de datos ficticios realistas para la cuenta demo y para probar el
 * pipeline de estadísticas/ML sin datos reales. Determinista: misma semilla,
 * mismos datos. Simula comportamiento, no ruido: cada cliente tiene su ritmo,
 * día y hora preferidos; algunos dejan de venir; viernes y sábado más cargados.
 * Nunca produce citas traslapadas (mapa de ocupación en bloques de 15 minutos).
 */
import { addDaysToDate } from "../src/lib/time.ts";

export type DemoService = { key: string; name: string; price: number; durationMinutes: number };
export type DemoHours = { weekday: number; opens: string; closes: string };
export type DemoClient = { key: string; fullName: string; phone: string; marketingConsent: boolean; firstDay: string };
export type DemoStatus = "pendiente" | "confirmada" | "completada" | "cancelada" | "no_show";
export type DemoAppointment = {
  clientKey: string;
  serviceKey: string;
  date: string;
  time: string;
  status: DemoStatus;
  price: number;
  /** Cuántos días antes se reservó (para métricas de anticipación). */
  leadDays: number;
};
export type DemoBlock = { startDate: string; startTime: string; endDate: string; endTime: string; reason: string };
export type DemoData = {
  services: DemoService[];
  hours: DemoHours[];
  clients: DemoClient[];
  appointments: DemoAppointment[];
  blocks: DemoBlock[];
};

type Options = { seed?: number; today: string; historyDays?: number; futureDays?: number; clients?: number };

const SLOT = 15;

/** PRNG determinista (mulberry32). */
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rand: () => number, items: readonly T[], weights?: readonly number[]): T {
  const w = weights ?? items.map(() => 1);
  const total = w.reduce((sum, value) => sum + value, 0);
  let target = rand() * total;
  for (let index = 0; index < items.length; index++) {
    target -= w[index] ?? 0;
    if (target <= 0) return items[index]!;
  }
  return items[items.length - 1]!;
}

const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const toTime = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const FIRST_NAMES = ["Matías", "Vicente", "Benjamín", "Joaquín", "Tomás", "Diego", "Nicolás", "Sebastián", "Ignacio", "Felipe", "Cristóbal", "Álvaro", "Gabriel", "Martín", "Pablo", "Agustín", "Lucas", "Maximiliano", "Bastián", "Javier", "Francisco", "Camilo", "Rodrigo", "Andrés", "Gonzalo", "Esteban", "Renato", "Simón", "Emilio", "Fernando"];
const LAST_NAMES = ["Rojas", "Morales", "Silva", "Herrera", "Araya", "Contreras", "Fuentes", "Pizarro", "Castro", "Valdés", "Vega", "Muñoz", "Soto", "Núñez", "Medina", "González", "Díaz", "Tapia", "Reyes", "Carrasco", "Sepúlveda", "Espinoza", "Torres", "Flores", "Gutiérrez"];

export const DEMO_SERVICES: DemoService[] = [
  { key: "corte", name: "Corte clásico", price: 10000, durationMinutes: 30 },
  { key: "degradado", name: "Corte + degradado", price: 12000, durationMinutes: 45 },
  { key: "barba", name: "Arreglo de barba", price: 7000, durationMinutes: 30 },
  { key: "combo", name: "Corte + barba", price: 15000, durationMinutes: 60 },
];

// Martes a sábado, con pausa de almuerzo. Domingo y lunes cerrado.
export const DEMO_HOURS: DemoHours[] = [2, 3, 4, 5, 6].flatMap((weekday) => [
  { weekday, opens: "10:00", closes: "14:00" },
  { weekday, opens: "15:00", closes: "20:00" },
]);

// Viernes y sábado más cargados; más demanda después del trabajo.
const WEEKDAY_WEIGHTS: Record<number, number> = { 2: 0.12, 3: 0.15, 4: 0.2, 5: 0.25, 6: 0.28 };
const HOUR_WEIGHTS = (hour: number) => (hour >= 17 ? 3 : hour >= 15 ? 1.6 : hour >= 12 ? 1 : 0.7);

export function generateDemoData(options: Options): DemoData {
  const rand = random(options.seed ?? 2026);
  const historyDays = options.historyDays ?? 180;
  const futureDays = options.futureDays ?? 14;
  const clientCount = options.clients ?? 180;
  const start = addDaysToDate(options.today, -historyDays);
  const end = addDaysToDate(options.today, futureDays);

  // Vacaciones de una semana (~4 meses atrás) y un trámite de una tarde.
  const vacationStart = addDaysToDate(options.today, -120);
  const vacationEnd = addDaysToDate(vacationStart, 6);
  const errandDay = addDaysToDate(options.today, -45);
  const blocks: DemoBlock[] = [
    { startDate: vacationStart, startTime: "00:00", endDate: addDaysToDate(vacationEnd, 1), endTime: "00:00", reason: "Vacaciones" },
    { startDate: errandDay, startTime: "15:00", endDate: errandDay, endTime: "17:00", reason: "Trámite" },
  ];
  const blocked = (date: string, from: number, to: number) =>
    (date >= vacationStart && date <= vacationEnd) || (date === errandDay && from < toMinutes("17:00") && to > toMinutes("15:00"));

  const occupancy = new Map<string, Set<number>>();
  const isFree = (date: string, from: number, duration: number) => {
    const taken = occupancy.get(date);
    for (let minute = from; minute < from + duration; minute += SLOT) if (taken?.has(minute)) return false;
    return true;
  };
  const occupy = (date: string, from: number, duration: number) => {
    const taken = occupancy.get(date) ?? new Set<number>();
    for (let minute = from; minute < from + duration; minute += SLOT) taken.add(minute);
    occupancy.set(date, taken);
  };

  /** Hora libre ese día cerca de la hora preferida, dentro del horario y fuera de bloqueos. */
  function findSlot(date: string, preferredHour: number, duration: number): number | null {
    const blocksOfDay = DEMO_HOURS.filter((block) => block.weekday === weekdayOf(date));
    const candidates: number[] = [];
    for (const block of blocksOfDay) {
      for (let minute = toMinutes(block.opens); minute + duration <= toMinutes(block.closes); minute += SLOT) {
        if (isFree(date, minute, duration) && !blocked(date, minute, minute + duration)) candidates.push(minute);
      }
    }
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => Math.abs(a - preferredHour * 60) - Math.abs(b - preferredHour * 60));
    return candidates[Math.floor(rand() * Math.min(3, candidates.length))] ?? null;
  }

  const usedPhones = new Set<string>();
  const clients: DemoClient[] = [];
  const appointments: DemoAppointment[] = [];
  const openWeekdays = Object.keys(WEEKDAY_WEIGHTS).map(Number);
  const hourOptions = [10, 11, 12, 13, 15, 16, 17, 18, 19];
  const priceIncreaseDay = addDaysToDate(options.today, -90);

  for (let index = 0; index < clientCount; index++) {
    let phone: string;
    do phone = `+569${String(Math.floor(rand() * 1e8)).padStart(8, "0")}`;
    while (usedPhones.has(phone));
    usedPhones.add(phone);

    // Clientes que llegan a lo largo del período (algunos desde antes del inicio).
    const firstDay = addDaysToDate(start, Math.floor(rand() * (historyDays + 10)) - 10);
    const client: DemoClient = {
      key: `c${index}`,
      fullName: `${pick(rand, FIRST_NAMES)} ${pick(rand, LAST_NAMES)}`,
      phone,
      marketingConsent: rand() < 0.4,
      firstDay: firstDay < start ? start : firstDay,
    };
    clients.push(client);

    const interval = Math.round(14 + rand() ** 1.5 * 32); // 14–46 días, sesgado a frecuentes
    const preferredWeekday = pick(rand, openWeekdays, openWeekdays.map((day) => WEEKDAY_WEIGHTS[day]!));
    const preferredHour = pick(rand, hourOptions, hourOptions.map(HOUR_WEIGHTS));
    const favorite = pick(rand, DEMO_SERVICES, [0.35, 0.3, 0.1, 0.25]);
    const churnAfter = rand() < 0.3 ? 1 + Math.floor(rand() * 4) : Infinity; // 30% deja de venir

    let date = client.firstDay;
    for (let visit = 0; visit < churnAfter && date <= end; visit++) {
      // Día preferido más cercano (hasta 3 días antes o después).
      const forward = (preferredWeekday - weekdayOf(date) + 7) % 7;
      const preferred = addDaysToDate(date, forward <= 3 ? forward : forward - 7);
      const service = rand() < 0.8 ? favorite : pick(rand, DEMO_SERVICES);
      // Si ese día está lleno, como haría una persona: el día anterior, el siguiente o la semana siguiente.
      let target = preferred;
      let minute: number | null = null;
      for (const offset of [0, -1, 1, 7]) {
        const candidate = addDaysToDate(preferred, offset);
        if (!WEEKDAY_WEIGHTS[weekdayOf(candidate)]) continue;
        minute = findSlot(candidate, preferredHour, service.durationMinutes);
        if (minute !== null) {
          target = candidate;
          break;
        }
      }
      if (minute !== null && target <= end && target >= start) {
        occupy(target, minute, service.durationMinutes);
        const future = target > options.today;
        const first = visit === 0;
        const roll = rand();
        const noShowRate = (first ? 0.12 : 0.05) + (weekdayOf(target) === 2 ? 0.04 : 0);
        const status: DemoStatus = future
          ? rand() < 0.7
            ? "confirmada"
            : "pendiente"
          : roll < noShowRate
            ? "no_show"
            : roll < noShowRate + 0.04
              ? "cancelada"
              : "completada";
        const basePrice = service.key === "corte" && target < priceIncreaseDay ? 9000 : service.price;
        appointments.push({
          clientKey: client.key,
          serviceKey: service.key,
          date: target,
          time: toTime(minute),
          status,
          price: rand() < 0.08 ? basePrice - 1000 : basePrice, // algún descuento ocasional
          leadDays: Math.floor(rand() ** 2 * 10),
        });
      }
      date = addDaysToDate(target, Math.round(interval * (0.8 + rand() * 0.45)));
    }
  }

  appointments.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return { services: DEMO_SERVICES, hours: DEMO_HOURS, clients, appointments, blocks };
}
