import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { displayName } from "@/lib/public-booking";
import { loadMonthlyReport } from "@/lib/report-data";
import { renderMonthlyReportPdf } from "@/lib/report-pdf";
import { monthlyReport, parseReportMonth, reportFileName } from "@/lib/reports";
import { utcToZonedParts } from "@/lib/time";

/** Resumen del mes en PDF (?mes=2026-11). Solo totales: sin datos personales de clientes. */
export async function GET(request: Request) {
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const today = utcToZonedParts(new Date(), barber.timezone).date;
  const range = parseReportMonth(new URL(request.url).searchParams.get("mes"), today);
  if (!range) return new Response("Mes no válido", { status: 400 });

  try {
    const data = await loadMonthlyReport(supabase, range);
    const pdf = await renderMonthlyReportPdf(
      monthlyReport({ businessName: displayName(barber), range, generatedOn: today, ...data }),
    );
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${reportFileName("pdf", range.month)}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error(`[reportes:pdf] ${error instanceof Error ? error.message : error}`);
    return new Response("No se pudo generar el PDF", { status: 500 });
  }
}
