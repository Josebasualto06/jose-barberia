import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PublicShell } from "@/components/public-shell";
import { formatPhone } from "@/lib/phone";
import { displayName, loadPublicBarber } from "@/lib/public-booking";

export const metadata: Metadata = { title: "Aviso de privacidad" };

export default async function PrivacyPage({ params }: PageProps<"/reservar/[slug]/privacidad">) {
  const { slug } = await params;
  const barber = await loadPublicBarber(slug);
  if (!barber) notFound();

  const name = displayName(barber);
  const contact = [barber.whatsapp_phone && `WhatsApp ${formatPhone(barber.whatsapp_phone)}`, barber.instagram && `Instagram @${barber.instagram}`]
    .filter(Boolean)
    .join(" o ");

  return (
    <PublicShell>
      <article className="flex flex-col gap-4 text-sm leading-relaxed [&_h2]:font-semibold">
        <h1 className="text-xl font-semibold">Aviso de privacidad</h1>
        <p>
          Este aviso explica cómo <strong>{name}</strong>
          {barber.full_name && barber.full_name !== name && ` (${barber.full_name})`} trata tus datos cuando reservas una hora por
          esta página, conforme a la Ley N° 19.628 sobre protección de la vida privada.
        </p>

        <h2>Qué datos guardamos</h2>
        <p>Tu nombre, tu número de celular y el historial de tus horas (servicio, fecha, estado y precio).</p>

        <h2>Para qué los usamos</h2>
        <ul className="list-disc pl-5">
          <li>Agendar, confirmar, recordarte y, si hace falta, reprogramar tus horas.</li>
          <li>Llevar el historial de atención y las estadísticas internas del negocio.</li>
          <li>Solo si lo aceptas aparte: enviarte promociones por WhatsApp. Puedes retirar ese permiso cuando quieras.</li>
        </ul>

        <h2>Con quién se comparten</h2>
        <p>
          Con nadie para fines comerciales. Se almacenan en proveedores de infraestructura que solo los procesan por encargo
          (base de datos y alojamiento web), y la verificación anti-robots de Cloudflare revisa tu conexión al reservar. Para
          evitar abusos, registramos por 24 horas una huella codificada (no reversible) de tu dirección IP.
        </p>

        <h2>Tus derechos</h2>
        <p>
          Puedes pedir acceso a tus datos, corregirlos, que se eliminen o que dejen de usarse para promociones
          {contact ? `, escribiendo a ${contact}` : ", escribiéndole directamente al negocio"}.
        </p>

        <h2>Cuánto tiempo</h2>
        <p>Mientras seas cliente del negocio o hasta que pidas su eliminación.</p>
      </article>
      <Link href={`/reservar/${slug}`} className="text-sm text-muted-foreground underline underline-offset-2">
        Volver a reservar
      </Link>
    </PublicShell>
  );
}
