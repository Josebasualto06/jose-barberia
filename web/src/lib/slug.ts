// Mismo patrón que el check de barbers.slug en la BD.
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{1,48}[a-z0-9]$/;

// Palabras que confundirían si aparecieran como link público.
const RESERVED_SLUGS = new Set([
  "admin",
  "api",
  "app",
  "auth",
  "ayuda",
  "cita",
  "citas",
  "configuracion",
  "login",
  "reservar",
  "signup",
  "soporte",
  "www",
]);

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && !slug.includes("--") && !RESERVED_SLUGS.has(slug);
}

/** "Barbería Don José" -> "barberia-don-jose" */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}
