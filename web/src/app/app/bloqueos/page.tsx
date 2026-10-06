import type { Metadata } from "next";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { formatDateTime, utcToZonedParts } from "@/lib/time";

import { PageHeader } from "../page-header";
import { DeleteBlockButton } from "./delete-block-button";
import { TimeBlockForm } from "./time-block-form";

export const metadata: Metadata = { title: "Bloqueos · JB Barbería" };

function describeRange(startsAt: string, endsAt: string, timeZone: string): string {
  const start = utcToZonedParts(startsAt, timeZone);
  const end = utcToZonedParts(endsAt, timeZone);
  if (start.time === "00:00" && end.time === "00:00") {
    const fmt = new Intl.DateTimeFormat("es-CL", { timeZone, weekday: "short", day: "numeric", month: "short" });
    const lastDay = new Date(new Date(endsAt).getTime() - 1);
    const from = fmt.format(new Date(startsAt));
    const to = fmt.format(lastDay);
    return from === to ? `${from} · todo el día` : `${from} → ${to} · días completos`;
  }
  return `${formatDateTime(startsAt, timeZone)} → ${formatDateTime(endsAt, timeZone)}`;
}

export default async function TimeBlocksPage() {
  const { supabase } = await requireBarber();
  const { timezone } = await getBarber();
  const { data: blocks, error } = await supabase
    .from("time_blocks")
    .select("id, starts_at, ends_at, reason")
    .gte("ends_at", new Date().toISOString())
    .order("starts_at");
  if (error) throw new Error("No se pudieron cargar los bloqueos.");

  return (
    <>
      <PageHeader
        back={{ href: "/app/ajustes", label: "Ajustes" }}
        title="Bloqueos"
        description="Vacaciones, trámites o días libres: en esos rangos no se podrá reservar."
      />
      <div className="flex flex-col gap-6">
        <TimeBlockForm today={utcToZonedParts(new Date(), timezone).date} />

        <Card>
          <CardHeader>
            <CardTitle>Próximos bloqueos</CardTitle>
          </CardHeader>
          <CardContent>
            {blocks.length === 0 ? (
              <p className="text-sm text-muted-foreground">No tienes bloqueos próximos.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {blocks.map((block) => (
                  <li key={block.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{describeRange(block.starts_at, block.ends_at, timezone)}</p>
                      {block.reason && <p className="truncate text-sm text-muted-foreground">{block.reason}</p>}
                    </div>
                    <DeleteBlockButton id={block.id} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
