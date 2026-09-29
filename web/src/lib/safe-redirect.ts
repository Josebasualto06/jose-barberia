const PLACEHOLDER_ORIGIN = "http://placeholder.invalid";

/**
 * Devuelve `value` solo si es una ruta interna de la app; si no, `fallback`.
 * Evita open redirects del tipo `?next=//sitio-falso.com` o `?next=https://...`.
 */
export function safeNextPath(value: string | null | undefined, fallback = "/app"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  if ([...value].some((char) => char === "\\" || char.charCodeAt(0) < 0x20)) return fallback;

  const url = new URL(value, PLACEHOLDER_ORIGIN);
  if (url.origin !== PLACEHOLDER_ORIGIN) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
