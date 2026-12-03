import { ArrowDownRightIcon, ArrowUpRightIcon, LightbulbIcon, MessageCircleIcon, TriangleAlertIcon, TrophyIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBarber, requireBarber } from "@/lib/auth/require-barber";
import { type Insight, sampleLabel } from "@/lib/insights";
import { formatCLP } from "@/lib/money";
import { delta, type Kpi, parsePeriod, PERIOD_OPTIONS, PERIODS, type Period } from "@/lib/periods";
import { loadMlOverview } from "@/lib/ml";
import { recentMonths } from "@/lib/reports";
import { loadStats } from "@/lib/stats";
import { formatLocalDate, utcToZonedParts } from "@/lib/time";
import { cn } from "@/lib/utils";
import { whatsappLink } from "@/lib/whatsapp";

import { PageHeader } from "../page-header";
import { ColumnChart, HorizontalBars, StackedColumns } from "./charts";
import { GoalCard } from "./goal-card";
import { MlCard } from "./ml-card";
import { ReportsCard } from "./reports-card";
import { OccupancyHeatmap } from "./occupancy-heatmap";

export const metadata: Metadata = { title: "Estadísticas · JB Barbería" };

const pct = (value: number) => `${Math.round(value * 100)}%`;

function DeltaLabel({ kpi, upIsGood = true, short = false }: { kpi: Kpi; upIsGood?: boolean; short?: boolean }) {
  const change = delta(kpi);
  if (change === null) return <p className="text-xs text-muted-foreground">{short ? "Sin comparación" : "Sin período anterior para comparar"}</p>;
  const up = change >= 0;
  const good = up === upIsGood;
  const Icon = up ? ArrowUpRightIcon : ArrowDownRightIcon;
  return (
    <p className={cn("flex items-center gap-0.5 text-xs font-medium", good ? "text-[#006300]" : "text-[#d03b3b]")}>
      <Icon className="size-3.5" aria-hidden />
      {up ? "+" : "−"}
      {pct(Math.abs(change))} <span className="font-normal text-muted-foreground">{short ? "vs anterior" : "vs período anterior"}</span>
    </p>
  );
}

function StatTile({ label, value, kpi, upIsGood, hint }: { label: string; value: string; kpi?: Kpi; upIsGood?: boolean; hint?: string }) {
  return (
    <Card size="sm">
      <CardContent className="flex flex-col gap-1">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-xl font-semibold">{value}</p>
        {kpi && <DeltaLabel kpi={kpi} upIsGood={upIsGood} short />}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const MONTH_SHORT = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthLabel = (month: string) => `${MONTH_SHORT[Number(month.slice(5, 7)) - 1]} ${month.slice(2, 4)}`;

const INSIGHT_ICON = { oportunidad: LightbulbIcon, alerta: TriangleAlertIcon, logro: TrophyIcon };
const INSIGHT_LABEL = { oportunidad: "Oportunidad", alerta: "Atención", logro: "Bien" };

function InsightCard({ insight }: { insight: Insight }) {
  const Icon = INSIGHT_ICON[insight.tone];
  return (
    <Card size="sm">
      <CardContent className="flex gap-3">
        <Icon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{INSIGHT_LABEL[insight.tone]}</p>
          <p className="font-medium">{insight.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{insight.detail}</p>
          <p className="mt-2 text-xs text-muted-foreground">
            Confianza {insight.confidence} · basado en {sampleLabel(insight.sampleSize, insight.sampleUnit)}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function DataTable({ caption, columns, rows }: { caption: string; columns: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-muted-foreground">Ver datos</summary>
      <table className="mt-2 w-full tabular-nums">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column, index) => (
              <th key={column} scope="col" className={cn("border-b py-1 font-medium", index > 0 && "text-right")}>
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} className={cn("border-b py-1", index > 0 && "text-right")}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export default async function StatsPage(props: PageProps<"/app/estadisticas">) {
  const { periodo } = await props.searchParams;
  const period: Period = parsePeriod(periodo);
  const { supabase } = await requireBarber();
  const barber = await getBarber();
  const [stats, ml] = await Promise.all([loadStats(supabase, barber, period), loadMlOverview(supabase, barber, new Date())]);
  const { kpis } = stats;
  const businessName = barber.business_name || "la barbería";

  return (
    <>
      <PageHeader title="Estadísticas" description={`Desde el ${formatLocalDate(stats.from, { day: "numeric", month: "long", year: "numeric" })}`} />

      <nav className="mb-6 inline-flex rounded-lg border p-0.5" aria-label="Período">
        {PERIOD_OPTIONS.map((key) => (
          <Link
            key={key}
            href={`/app/estadisticas?periodo=${key}`}
            aria-current={key === period ? "page" : undefined}
            className={cn("rounded-md px-3 py-1.5 text-sm", key === period ? "bg-muted font-medium" : "text-muted-foreground")}
          >
            {PERIODS[key]}
          </Link>
        ))}
      </nav>

      <div className="flex flex-col gap-6">
        <section aria-label="Resumen">
          <p className="text-sm text-muted-foreground">Ingresos del período</p>
          <p className="text-5xl font-semibold tracking-tight">{formatCLP(kpis.revenue.value)}</p>
          <div className="mt-1">
            <DeltaLabel kpi={kpis.revenue} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            Este mes: {formatCLP(stats.month.revenue)}
            {stats.month.projection !== null
              ? ` · si mantienes el ritmo, cerrarías en ≈ ${formatCLP(stats.month.projection)}`
              : " · la proyección aparece desde el día 7"}
          </p>
        </section>

        <GoalCard goal={stats.month.goal} monthRevenue={stats.month.revenue} />

        <div className="grid grid-cols-2 gap-3">
          <StatTile label="Cortes completados" value={String(kpis.completed.value)} kpi={kpis.completed} />
          <StatTile label="Ticket promedio" value={formatCLP(Math.round(kpis.avgTicket.value))} kpi={kpis.avgTicket} />
          <StatTile label="Ocupación" value={kpis.occupancy === null ? "—" : pct(kpis.occupancy)} />
          <StatTile label="Inasistencias" value={pct(kpis.noShowRate.value)} kpi={kpis.noShowRate} upIsGood={false} />
          <StatTile
            label="Ingreso por hora abierta"
            value={kpis.revenuePerOpenHour === null ? "—" : formatCLP(Math.round(kpis.revenuePerOpenHour / 100) * 100)}
            hint="Ingresos ÷ horas de atención (horario menos bloqueos)"
          />
          <StatTile
            label="Perdido por inasistencias"
            value={formatCLP(kpis.lostToNoShows.amount)}
            hint={`${kpis.lostToNoShows.count} cita${kpis.lostToNoShows.count === 1 ? "" : "s"} sin asistir en el período`}
          />
        </div>

        <section aria-labelledby="ideas">
          <h2 id="ideas" className="mb-2 font-semibold">
            Ideas para tu negocio
          </h2>
          {stats.insights.length === 0 ? (
            <Card size="sm">
              <CardContent className="text-sm text-muted-foreground">
                Aún no hay datos suficientes para sacar conclusiones confiables ({stats.sample.completed} cortes completados en el período).
                Las ideas aparecen solas a medida que usas la agenda: necesitan unas 4 semanas de historia.
              </CardContent>
            </Card>
          ) : (
            <div className="flex flex-col gap-2">
              {stats.insights.map((insight) => (
                <InsightCard key={insight.id} insight={insight} />
              ))}
            </div>
          )}
        </section>

        <Card>
          <CardHeader>
            <CardTitle>Ingresos</CardTitle>
            <CardDescription>
              Por {period === 30 ? "día" : period === 90 ? "semana (desde el lunes)" : "mes"} · solo citas completadas
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ColumnChart data={stats.revenueSeries} format="clp" ariaLabel="Gráfico de ingresos del período" />
            <p className="mt-2 text-xs text-muted-foreground">
              La barra más clara es {period === 30 ? "hoy" : period === 90 ? "la semana en curso" : "el mes en curso"}: aún no está completa.
            </p>
            <DataTable caption="Ingresos" columns={["Período", "Ingresos"]} rows={stats.revenueSeries.map((row) => [row.label, formatCLP(row.value)])} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cortes por día de la semana</CardTitle>
            <CardDescription>Qué días trabajas más</CardDescription>
          </CardHeader>
          <CardContent>
            <ColumnChart
              data={stats.weekday.map((day) => ({ label: day.label, value: day.completed }))}
              format="count"
              ariaLabel="Cortes completados por día de la semana"
              showValues
            />
            <DataTable
              caption="Cortes e ingresos por día de la semana"
              columns={["Día", "Cortes", "Ingresos"]}
              rows={stats.weekday.map((day) => [day.label, day.completed, formatCLP(day.revenue)])}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Ocupación por hora</CardTitle>
            <CardDescription>% del tiempo abierto que estuvo reservado (horario actual menos bloqueos)</CardDescription>
          </CardHeader>
          <CardContent>
            <OccupancyHeatmap rows={stats.heatmap} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Servicios</CardTitle>
            <CardDescription>Ingresos por servicio en el período</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.services.length === 0 ? (
              <p className="text-sm text-muted-foreground">Sin cortes completados en el período.</p>
            ) : (
              <>
                <HorizontalBars data={stats.services.map((service) => ({ label: service.name, value: service.revenue }))} format="clp" ariaLabel="Ingresos por servicio" />
                <DataTable
                  caption="Servicios"
                  columns={["Servicio", "Cortes", "Ingresos"]}
                  rows={stats.services.map((service) => [service.name, service.completed, formatCLP(service.revenue)])}
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tus mejores clientes</CardTitle>
            <CardDescription>
              {stats.pareto
                ? `El ${pct(stats.pareto.topCount / stats.pareto.clients)} de tus clientes (${stats.pareto.topCount} de ${stats.pareto.clients}) te genera el ${pct(stats.pareto.topShare)} de tus ingresos.`
                : "Con al menos 10 clientes con visitas verás qué parte de tus ingresos viene de tus mejores clientes."}{" "}
              Todo tu historial.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {stats.topClients.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay visitas completadas.</p>
            ) : (
              <ol className="flex flex-col divide-y">
                {stats.topClients.map((client, index) => (
                  <li key={client.clientId} className="flex items-center gap-3 py-2.5">
                    <span className="w-5 shrink-0 text-right text-sm tabular-nums text-muted-foreground">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <Link href={`/app/clientes/${client.clientId}`} className="truncate font-medium hover:underline">
                        {client.fullName}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {client.visits} visita{client.visits === 1 ? "" : "s"}
                        {client.medianInterval !== null && ` · cada ~${Math.round(client.medianInterval)} días`}
                        {client.late && client.daysSince !== null && ` · atrasado (${client.daysSince} días)`}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums">{formatCLP(client.revenue)}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Clientes nuevos y recurrentes</CardTitle>
            <CardDescription>
              Por mes · nuevo = su primera visita fue ese mes
              {stats.clientsMonthly.at(-1)?.partial && " · el último mes va en curso"}
              {stats.rhythm &&
                ` · tu cliente típico vuelve cada ${Math.round(stats.rhythm.median)} días (la mitad, entre ${Math.round(stats.rhythm.p25)} y ${Math.round(stats.rhythm.p75)})`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <StackedColumns
              data={stats.clientsMonthly.map((row) => ({ label: monthLabel(row.month), base: row.returning, top: row.newClients }))}
              baseLabel="Recurrentes"
              topLabel="Nuevos"
              ariaLabel="Clientes nuevos y recurrentes por mes"
            />
            <DataTable
              caption="Clientes por mes"
              columns={["Mes", "Nuevos", "Recurrentes"]}
              rows={stats.clientsMonthly.map((row) => [`${monthLabel(row.month)}${row.partial ? " (en curso)" : ""}`, row.newClients, row.returning])}
            />
          </CardContent>
        </Card>

        <Card id="por-volver">
          <CardHeader>
            <CardTitle>Clientes por volver</CardTitle>
            <CardDescription>
              Pasaron 1,5 veces su frecuencia habitual y no tienen hora agendada. Primero los más fáciles de recuperar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {stats.lostCount > 0 && (
              <p className="mb-3 text-sm text-muted-foreground">
                Además, {stats.lostCount} cliente{stats.lostCount === 1 ? "" : "s"} no vienen hace mucho (más de 4 veces su ritmo o 6 meses).
                Para ellos sirve más una promoción general que un mensaje uno a uno.
              </p>
            )}
            {stats.overdue.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nadie atrasado por ahora.</p>
            ) : (
              <ul className="flex flex-col divide-y">
                {stats.overdue.slice(0, 15).map((client) => (
                  <li key={client.client_id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <Link href={`/app/clientes/${client.client_id}`} className="font-medium hover:underline">
                        {client.full_name}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        Lleva {client.days_since} días · {client.basis === "personal" ? `suele venir cada ${Math.round(client.expected_interval_days)}` : `promedio general ${Math.round(client.expected_interval_days)}`}
                        {!client.marketing_consent && " · sin autorización de promociones"}
                      </p>
                    </div>
                    <a
                      href={whatsappLink(
                        client.phone_e164,
                        `Hola ${client.full_name.split(" ")[0]}! Hace un tiempo que no te vemos en ${businessName}. ¿Te agendo una hora?`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Escribir a ${client.full_name} por WhatsApp`}
                      className={buttonVariants({ variant: "outline", size: "icon", className: "size-10 shrink-0" })}
                    >
                      <MessageCircleIcon />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>¿Vuelven tus clientes nuevos?</CardTitle>
            <CardDescription>Por mes de su primera visita: % que volvió dentro de 30, 60 y 90 días</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.retention.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aún no hay clientes con visitas completadas.</p>
            ) : (
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="text-muted-foreground">
                    <th scope="col" className="border-b py-1 text-left font-medium">Mes</th>
                    <th scope="col" className="border-b py-1 text-right font-medium">Nuevos</th>
                    <th scope="col" className="border-b py-1 text-right font-medium">30 d</th>
                    <th scope="col" className="border-b py-1 text-right font-medium">60 d</th>
                    <th scope="col" className="border-b py-1 text-right font-medium">90 d</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.retention.slice(-6).map((row) => {
                    const rate = (returned: number, eligible: number) => (eligible > 0 ? pct(returned / eligible) : "—");
                    return (
                      <tr key={row.cohort}>
                        <td className="border-b py-1 capitalize">{formatLocalDate(row.cohort, { month: "short", year: "2-digit" })}</td>
                        <td className="border-b py-1 text-right">{row.clients}</td>
                        <td className="border-b py-1 text-right">{rate(row.returned_30, row.eligible_30)}</td>
                        <td className="border-b py-1 text-right">{rate(row.returned_60, row.eligible_60)}</td>
                        <td className="border-b py-1 text-right">{rate(row.returned_90, row.eligible_90)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <p className="mt-2 text-xs text-muted-foreground">“—” = todavía no pasa ese plazo desde su primera visita.</p>
          </CardContent>
        </Card>

        <ReportsCard months={recentMonths(utcToZonedParts(new Date(), barber.timezone).date)} />

        <MlCard overview={ml} timeZone={barber.timezone} />
      </div>
    </>
  );
}
