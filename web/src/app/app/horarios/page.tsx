import type { Metadata } from "next";

import { requireBarber } from "@/lib/auth/require-barber";

import { PageHeader } from "../page-header";
import { HoursEditor } from "./hours-editor";

export const metadata: Metadata = { title: "Horarios · JB Barbería" };

export default async function HoursPage() {
  const { supabase } = await requireBarber();
  const { data, error } = await supabase
    .from("business_hours")
    .select("weekday, opens, closes")
    .order("weekday")
    .order("opens");
  if (error) throw new Error("No se pudo cargar el horario.");

  const blocks = data.map((block) => ({
    weekday: block.weekday,
    opens: block.opens.slice(0, 5),
    closes: block.closes.slice(0, 5),
  }));

  return (
    <>
      <PageHeader
        back={{ href: "/app/ajustes", label: "Ajustes" }}
        title="Horarios de atención"
        description="Puedes tener varios bloques por día, por ejemplo una pausa para almorzar."
      />
      <HoursEditor initialBlocks={blocks} />
    </>
  );
}
