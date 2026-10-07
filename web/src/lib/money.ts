const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const thousands = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 0 });

/** 12000 -> "$12.000" */
export function formatCLP(amount: number): string {
  return clp.format(amount);
}

/** 12000 -> "12.000" (para rellenar inputs de precio). */
export function formatThousands(amount: number): string {
  return thousands.format(amount);
}

/**
 * Precio escrito por una persona -> pesos enteros, o NaN si es ambiguo.
 * Acepta "12000", "12.000", "12,000", "$ 1.200.000". Rechaza lo que parece
 * decimal ("12.5", "9.990,5", "12.00"): en CLP no hay decimales y adivinar
 * podría multiplicar el precio por 10 o por 1000 sin que nadie lo note.
 */
export function parseClpInput(raw: string): number {
  const value = raw.replace(/[\s$]/g, "");
  if (/^\d+$/.test(value)) return Number(value);
  if (/^\d{1,3}(\.\d{3})+$/.test(value) || /^\d{1,3}(,\d{3})+$/.test(value)) {
    return Number(value.replace(/[.,]/g, ""));
  }
  return Number.NaN;
}
