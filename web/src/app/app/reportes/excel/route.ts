import writeXlsxFile from "write-excel-file/node";

import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { loadExcelReport } from "@/lib/report-data";
import { ALL_HISTORY, buildReportSheets, parseReportMonth, reportFileName } from "@/lib/reports";
import { utcToZonedParts } from "@/lib/time";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Excel con las citas del mes (o de todo el historial: ?mes=todo) y los clientes activos. */
export async function GET(request: Request) {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const today = utcToZonedParts(new Date(), barber.timezone).date;
  const value = new URL(request.url).searchParams.get("mes");
  const month = value === ALL_HISTORY ? null : parseReportMonth(value, today);
  if (value !== ALL_HISTORY && !month) return new Response("Mes no válido", { status: 400 });

  try {
    // El mes completo: también las horas ya agendadas para lo que queda del mes.
    const data = await loadExcelReport(supabase, barber.timezone, month && { from: month.from, to: month.end });
    const file = await writeXlsxFile(buildReportSheets({ ...data, timeZone: barber.timezone })).toBuffer();
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": XLSX,
        "Content-Disposition": `attachment; filename="${reportFileName("excel", month?.month ?? `completo-${today}`)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(`[reportes:excel] ${error instanceof Error ? error.message : error}`);
    return new Response("No se pudo generar el Excel", { status: 500 });
  }
}
