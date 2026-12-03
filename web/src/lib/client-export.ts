import { utcToZonedParts } from "@/lib/time";

type ExportInput = {
  business: { name: string; contact: string | null };
  client: {
    full_name: string;
    phone_e164: string | null;
    notes: string | null;
    is_favorite: boolean;
    photo_path: string | null;
    privacy_accepted_at: string | null;
    marketing_consent: boolean;
    marketing_consent_at: string | null;
    blocked_at: string | null;
    created_at: string;
  };
  appointments: {
    starts_at: string;
    status: string;
    price_charged: number | null;
    source: string;
    notes: string | null;
    services: { name: string } | null;
  }[];
  /** Anotaciones vigentes en la lista de espera (las vencidas se borran a diario). */
  waitlist?: { desired_date: string; note: string | null; notified_at: string | null; services: { name: string } | null }[];
  timeZone: string;
  now: Date;
};

const local = (instant: string, timeZone: string) => {
  const { date, time } = utcToZonedParts(instant, timeZone);
  return `${date} ${time}`;
};

/**
 * Copia de los datos de un cliente (derecho de acceso y portabilidad, arts. 5 y 9):
 * JSON = formato electrónico estructurado y de uso común. Claves en español para
 * que el cliente lo entienda al abrirlo.
 */
export function buildClientExport({ business, client, appointments, waitlist = [], timeZone, now }: ExportInput) {
  const at = (instant: string | null) => (instant ? local(instant, timeZone) : null);
  return {
    generado_el: local(now.toISOString(), timeZone),
    responsable: business,
    datos_personales: {
      nombre: client.full_name,
      telefono: client.phone_e164,
      notas_del_barbero: client.notes,
      favorito: client.is_favorite,
      foto: client.photo_path ? "Sí (se entrega aparte si la pides)" : "No",
      registrado_el: at(client.created_at),
    },
    consentimientos: {
      aviso_de_privacidad_aceptado_el: at(client.privacy_accepted_at),
      promociones: client.marketing_consent,
      promociones_desde: at(client.marketing_consent_at),
      tratamiento_bloqueado_desde: at(client.blocked_at),
    },
    citas: appointments.map((appointment) => ({
      fecha_hora: local(appointment.starts_at, timeZone),
      servicio: appointment.services?.name ?? null,
      estado: appointment.status,
      precio_clp: appointment.price_charged,
      reservada_por: appointment.source === "public" ? "el cliente (web)" : "el barbero",
      notas: appointment.notes,
    })),
    lista_de_espera: waitlist.map((entry) => ({
      dia: entry.desired_date,
      servicio: entry.services?.name ?? null,
      preferencia: entry.note,
      avisado_el: at(entry.notified_at),
    })),
  };
}

/** "Matías Rojas" -> "datos-matias-rojas-2026-10-22.json" */
export function exportFileName(fullName: string, today: string): string {
  const slug = fullName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `datos-${slug || "cliente"}-${today}.json`;
}
