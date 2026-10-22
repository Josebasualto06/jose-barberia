import { type CountryCode, parsePhoneNumberFromString } from "libphonenumber-js/min";

/** Normaliza un teléfono a E.164 (+56912345678). Sin prefijo se asume Chile. */
export function normalizePhone(raw: string, defaultCountry: CountryCode = "CL"): string | null {
  const phone = parsePhoneNumberFromString(raw.trim(), defaultCountry);
  return phone?.isValid() ? phone.number : null;
}

/** "+56912345678" -> "+56 9 1234 5678" para mostrar. Un cliente anonimizado no tiene teléfono. */
export function formatPhone(e164: string | null): string {
  if (!e164) return "Sin teléfono";
  // La metadata "min" no trae el agrupamiento chileno: celulares con formato propio.
  const chileMobile = /^\+569(\d{4})(\d{4})$/.exec(e164);
  if (chileMobile) return `+56 9 ${chileMobile[1]} ${chileMobile[2]}`;
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
