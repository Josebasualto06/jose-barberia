import type { Instrumentation } from "next";

// Sin estas variables la app arranca igual, pero algo queda apagado en silencio.
const PRODUCTION_ENV = {
  NEXT_PUBLIC_SITE_URL: "los links de las citas en los mensajes de WhatsApp y los correos",
  TURNSTILE_SITE_KEY: "la reserva online (queda desactivada)",
  TURNSTILE_SECRET_KEY: "la reserva online (queda desactivada)",
  CRON_SECRET: "las tareas programadas (borrado diario y plazo de conservación)",
  RESEND_API_KEY: "el correo de aviso de reservas nuevas",
  EMAIL_FROM: "el correo de aviso de reservas nuevas",
} as const;

/** Se ejecuta una vez al arrancar el servidor: deja en el log lo que falta configurar. */
export function register() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_RUNTIME !== "nodejs") return;
  for (const [name, feature] of Object.entries(PRODUCTION_ENV)) {
    if (!process.env[name]) console.warn(`[config] Falta ${name}. Queda sin funcionar: ${feature}.`);
  }
}

// El link de una cita (/cita/<uuid>) es una credencial: se tapa antes de registrarlo.
const redactIds = (path: string) => path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ":id").split("?")[0];

// El navegador cortó la conexión a mitad de la respuesta (cerró la pestaña, navegó a otra
// página): no es una falla del servidor y llenaría el log de falsas alarmas.
const CLIENT_ABORTED = "The destination stream closed early.";

/** Una línea por error del servidor, fácil de buscar en los logs de Vercel ("[error]"). */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const digest = typeof error === "object" && error !== null && "digest" in error ? String(error.digest) : "-";
  const message = error instanceof Error ? error.message : String(error);
  if (message === CLIENT_ABORTED) return;
  console.error(
    `[error] ${request.method} ${redactIds(request.path)} ruta=${context.routePath} tipo=${context.routeType} digest=${digest} ${message}`,
  );
};
