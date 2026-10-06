import { type CountryCode, parsePhoneNumberFromString } from "libphonenumber-js/min";

/** Normaliza un teléfono a E.164 (+56912345678). Sin prefijo se asume Chile. */
export function normalizePhone(raw: string, defaultCountry: CountryCode = "CL"): string | null {
  const phone = parsePhoneNumberFromString(raw.trim(), defaultCountry);
  return phone?.isValid() ? phone.number : null;
}

/** "+56912345678" -> "+56 9 1234 5678" para mostrar. */
export function formatPhone(e164: string): string {
  return parsePhoneNumberFromString(e164)?.formatInternational() ?? e164;
}
