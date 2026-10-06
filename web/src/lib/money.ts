const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });

/** 12000 -> "$12.000" */
export function formatCLP(amount: number): string {
  return clp.format(amount);
}
