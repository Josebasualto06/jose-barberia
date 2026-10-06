/**
 * Limpia el texto de búsqueda antes de usarlo en un filtro `.or()` de PostgREST,
 * donde `,` `(` `)` `*` `%` `\` `:` tienen significado y permitirían alterar la consulta.
 * Conserva letras (con tildes), números, espacios y `+ - . '`.
 */
export function sanitizeSearch(raw: string): string {
  return raw
    .replace(/[^\p{L}\p{N}\s+\-.']/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Solo los dígitos, para buscar teléfonos escritos con espacios o guiones. */
export function searchDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}
