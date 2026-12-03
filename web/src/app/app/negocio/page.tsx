import type { Metadata } from "next";

import { getBarber } from "@/lib/auth/require-barber";

import { PageHeader } from "../page-header";
import { BusinessForm } from "./business-form";

export const metadata: Metadata = { title: "Negocio · JB Barbería" };

export default async function BusinessPage() {
  const barber = await getBarber();

  return (
    <>
      <PageHeader back={{ href: "/app/ajustes", label: "Ajustes" }} title="Negocio" description="Datos públicos, tu link de reservas, reglas de agenda y mensajes a clientes." />
      <BusinessForm
        siteUrl={process.env.NEXT_PUBLIC_SITE_URL ?? ""}
        defaultValues={{
          fullName: barber.full_name,
          businessName: barber.business_name,
          city: barber.city,
          slug: barber.slug,
          whatsappPhone: barber.whatsapp_phone ?? "",
          instagram: barber.instagram ?? "",
          slotStepMinutes: barber.slot_step_minutes,
          bufferMinutes: barber.buffer_minutes,
          minNoticeHours: barber.min_notice_hours,
          maxAdvanceDays: barber.max_advance_days,
          cancellationNoticeHours: barber.cancellation_notice_hours,
          reviewUrl: barber.review_url ?? "",
          remindDayBefore: barber.remind_day_before,
          remindSameDay: barber.remind_same_day,
        }}
      />
    </>
  );
}
