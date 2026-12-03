import { describe, expect, it } from "vitest";

import { buildClientExport, exportFileName } from "@/lib/client-export";
import { responseDueDate } from "@/lib/privacy";
import { privacyRequestSchema, privacySettingsSchema } from "@/lib/validation/privacy";

const client = {
  full_name: "Matías Rojas",
  phone_e164: "+56911111111",
  notes: "Prefiere degradado",
  is_favorite: true,
  photo_path: "a/b/foto.webp",
  privacy_accepted_at: "2026-10-01T13:00:00Z",
  marketing_consent: false,
  marketing_consent_at: null,
  blocked_at: null,
  created_at: "2026-09-01T12:00:00Z",
};

describe("buildClientExport (acceso y portabilidad)", () => {
  it("entrega datos, consentimientos y citas en hora de Chile, sin rutas internas", () => {
    const data = buildClientExport({
      business: { name: "JB Barbería", contact: "privacidad@jb.cl" },
      client,
      appointments: [
        { starts_at: "2026-10-12T13:00:00Z", status: "completada", price_charged: 12000, source: "public", notes: null, services: { name: "Corte" } },
      ],
      waitlist: [{ desired_date: "2026-10-30", note: "En la tarde", notified_at: "2026-10-25T14:00:00Z", services: { name: "Corte" } }],
      timeZone: "America/Santiago",
      now: new Date("2026-10-22T15:30:00Z"),
    });
    expect(data).toEqual({
      generado_el: "2026-10-22 12:30",
      responsable: { name: "JB Barbería", contact: "privacidad@jb.cl" },
      datos_personales: {
        nombre: "Matías Rojas",
        telefono: "+56911111111",
        notas_del_barbero: "Prefiere degradado",
        favorito: true,
        foto: "Sí (se entrega aparte si la pides)",
        registrado_el: "2026-09-01 08:00", // antes del cambio de hora (UTC-4)
      },
      consentimientos: {
        aviso_de_privacidad_aceptado_el: "2026-10-01 10:00",
        promociones: false,
        promociones_desde: null,
        tratamiento_bloqueado_desde: null,
      },
      citas: [{ fecha_hora: "2026-10-12 10:00", servicio: "Corte", estado: "completada", precio_clp: 12000, reservada_por: "el cliente (web)", notas: null }],
      lista_de_espera: [{ dia: "2026-10-30", servicio: "Corte", preferencia: "En la tarde", avisado_el: "2026-10-25 11:00" }],
    });
    expect(JSON.stringify(data)).not.toContain("foto.webp");
  });

  it("nombre de archivo sin tildes ni espacios", () => {
    expect(exportFileName("Matías Ñúñez Rojas", "2026-10-22")).toBe("datos-matias-nunez-rojas-2026-10-22.json");
    expect(exportFileName("???", "2026-10-22")).toBe("datos-cliente-2026-10-22.json");
  });
});

describe("plazo de respuesta", () => {
  it("30 días corridos desde que llega la solicitud", () => {
    expect(responseDueDate("2026-10-22")).toBe("2026-11-21");
    expect(responseDueDate("2026-12-15")).toBe("2027-01-14");
  });
});

describe("validaciones de privacidad", () => {
  it("correo opcional pero válido; plazo entre 1 y 10 años", () => {
    expect(privacySettingsSchema.parse({ privacyEmail: "", retentionYears: "3" })).toEqual({ privacyEmail: null, retentionYears: 3 });
    expect(privacySettingsSchema.parse({ privacyEmail: " Privacidad@JB.cl ", retentionYears: 5 })).toEqual({
      privacyEmail: "privacidad@jb.cl",
      retentionYears: 5,
    });
    expect(privacySettingsSchema.safeParse({ privacyEmail: "no-es-correo", retentionYears: 3 }).success).toBe(false);
    expect(privacySettingsSchema.safeParse({ privacyEmail: "", retentionYears: 11 }).success).toBe(false);
  });

  it("solicitud: tipo y canal de la lista, fecha real, cliente opcional", () => {
    const base = { clientId: "", kind: "supresion", channel: "correo", receivedOn: "2026-10-22", notes: "" };
    expect(privacyRequestSchema.parse(base)).toMatchObject({ clientId: null, kind: "supresion" });
    expect(privacyRequestSchema.safeParse({ ...base, kind: "borrar-todo" }).success).toBe(false);
    expect(privacyRequestSchema.safeParse({ ...base, receivedOn: "2026-02-30" }).success).toBe(false);
    expect(privacyRequestSchema.safeParse({ ...base, clientId: "no-uuid" }).success).toBe(false);
  });
});
