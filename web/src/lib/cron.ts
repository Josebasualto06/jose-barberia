import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Vercel Cron llama a las rutas con `Authorization: Bearer <CRON_SECRET>`. Sin
 * CRON_SECRET configurado se rechaza todo: estas rutas usan service_role.
 */
export function isAuthorizedCron(authorization: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !authorization) return false;
  // Se comparan hashes de largo fijo: timingSafeEqual exige el mismo largo y así no se filtra el del secreto.
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}

export function unauthorized(): Response {
  return Response.json({ ok: false }, { status: 401 });
}
