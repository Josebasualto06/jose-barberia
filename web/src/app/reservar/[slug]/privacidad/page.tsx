import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PublicShell } from "@/components/public-shell";
import { formatPhone } from "@/lib/phone";
import { PRIVACY_NOTICE_UPDATED } from "@/lib/privacy";
import { displayName, loadPublicBarber } from "@/lib/public-booking";
import { formatLocalDate } from "@/lib/time";

export const metadata: Metadata = { title: "Aviso de privacidad" };

// Contenido según el deber de información de la Ley 21.719 (art. 14 ter). Si cambia,
// actualizar PRIVACY_NOTICE_UPDATED.
export default async function PrivacyPage({ params }: PageProps<"/reservar/[slug]/privacidad">) {
  const { slug } = await params;
  const barber = await loadPublicBarber(slug);
  if (!barber) notFound();

  const name = displayName(barber);
  const channels = [
    barber.privacy_email && `al correo ${barber.privacy_email}`,
    barber.whatsapp_phone && `por WhatsApp al ${formatPhone(barber.whatsapp_phone)}`,
    barber.instagram && `por Instagram a @${barber.instagram}`,
  ].filter(Boolean);
  const contact = channels.length > 0 ? channels.join(", ") : "directamente al negocio";
  const years = barber.retention_years;

  return (
    <PublicShell homeHref={`/reservar/${barber.slug}`}>
      <article className="flex flex-col gap-4 text-sm leading-relaxed text-marfil/90 [&_a]:text-dorado [&_a]:underline [&_a]:underline-offset-4 [&_h2]:pt-2 [&_h2]:font-semibold [&_h2]:text-dorado [&_ul]:list-disc [&_ul]:pl-5">
        <div className="flex flex-col gap-2">
          <h1 className="title-display text-[44px] text-marfil">Aviso de privacidad</h1>
          <p className="text-arena">Actualizado el {formatLocalDate(PRIVACY_NOTICE_UPDATED, { day: "numeric", month: "long", year: "numeric" })}</p>
        </div>
        <p>
          Este aviso explica cómo <strong>{name}</strong>
          {barber.full_name && barber.full_name !== name && ` (${barber.full_name})`} trata tus datos personales, conforme a la
          Ley N° 19.628 sobre protección de datos personales, modificada por la Ley N° 21.719.
        </p>

        <h2>Quién es responsable de tus datos</h2>
        <p>
          {name} decide para qué y cómo se usan tus datos. Para cualquier consulta o solicitud, escríbele {contact}.
        </p>

        <h2>Qué datos tratamos</h2>
        <ul>
          <li>Tu nombre y tu número de celular.</li>
          <li>Tus horas: servicio, fecha, estado (por ejemplo, si asististe) y precio.</li>
          <li>Si te anotas en la lista de espera: el día y el servicio que quieres, y tu preferencia de horario.</li>
          <li>Notas de atención que el barbero anote para atenderte mejor (por ejemplo, el corte que prefieres).</li>
          <li>Fotos de tu corte, si el barbero las toma con tu permiso para recordar el estilo.</li>
          <li>Una huella codificada (no reversible) de tu conexión a internet al reservar, que se borra a las 24 horas.</li>
        </ul>

        <h2>Para qué los usamos y por qué podemos hacerlo</h2>
        <ul>
          <li>
            <strong>Agendar, confirmar, recordarte y, si hace falta, reprogramar tus horas</strong>, y avisarte si se libera
            una hora cuando te anotas en la lista de espera. Es necesario para prestarte el servicio que pides.
          </li>
          <li>
            <strong>Llevar el historial de atención y estadísticas internas del negocio</strong> (por ejemplo, qué días hay más
            demanda), como parte de la gestión del servicio.
          </li>
          {barber.ml_enabled && (
            <li>
              <strong>Estimar la demanda de horas y la probabilidad de que una hora no se use</strong>, con el historial de horas
              (fechas, servicios y asistencia; sin tu nombre ni tu teléfono). Es solo una referencia interna para organizar la
              agenda: no se toman decisiones automáticas sobre ti ni se te niega una hora por esto. Puedes oponerte escribiendo al
              negocio.
            </li>
          )}
          <li>
            <strong>Enviarte promociones por WhatsApp, solo si lo aceptaste aparte.</strong> Puedes retirar ese permiso cuando
            quieras, gratis: con el botón “No quiero recibir promociones” del link de tu hora, o escribiendo al negocio.
          </li>
          <li>
            <strong>Evitar abusos en la reserva online</strong> (verificación anti-robots y límite de intentos).
          </li>
        </ul>

        <h2>Con quién se comparten</h2>
        <p>
          Tus datos no se venden ni se ceden a nadie para fines comerciales. Los procesan, por encargo del negocio y solo para
          prestar este servicio, estos proveedores:
        </p>
        <ul>
          <li>Supabase: base de datos (servidores en Brasil).</li>
          <li>Vercel: alojamiento de esta página (Estados Unidos).</li>
          <li>Cloudflare: verificación anti-robots al reservar (Estados Unidos).</li>
          <li>WhatsApp (Meta), cuando el negocio te escribe por ese medio.</li>
        </ul>
        <p>
          Como algunos están fuera de Chile, sus contratos incluyen cláusulas de protección para transferencias internacionales
          de datos.
        </p>

        <h2>Cómo los protegemos</h2>
        <p>
          Solo el negocio accede a tus datos, con su cuenta protegida por contraseña. Cada negocio está separado de los demás en
          la base de datos, las fotos se guardan en privado y se muestran con enlaces que expiran, y toda la comunicación viaja
          cifrada.
        </p>

        <h2>Cuánto tiempo los guardamos</h2>
        <p>
          Mientras seas cliente. Si pasan {years} año{years === 1 ? "" : "s"} sin que tengas contacto con el negocio (ninguna
          hora agendada), tus datos se anonimizan: se borran tu nombre, teléfono, notas y fotos, y solo queda el registro
          anónimo de las horas para las estadísticas. Las anotaciones en la lista de espera se borran solas cuando pasa el día
          que pediste.
        </p>

        <h2>Tus derechos</h2>
        <p>Puedes pedir, gratis:</p>
        <ul>
          <li>
            <strong>Acceso</strong>: saber qué datos tuyos tenemos y recibir una copia.
          </li>
          <li>
            <strong>Rectificación</strong>: corregir datos inexactos o incompletos.
          </li>
          <li>
            <strong>Supresión</strong>: que se eliminen tus datos.
          </li>
          <li>
            <strong>Oposición</strong>: que no se usen para un fin determinado, como las promociones.
          </li>
          <li>
            <strong>Portabilidad</strong>: recibir tus datos en un archivo para llevarlos a otro servicio.
          </li>
          <li>
            <strong>Bloqueo</strong>: que se suspenda el uso de tus datos mientras se resuelve una de las solicitudes
            anteriores.
          </li>
        </ul>
        <p>
          Para ejercerlos, escribe {contact}, indicando tu nombre y qué necesitas. Te responderemos dentro del plazo que fija la
          ley. Si no recibes respuesta o no estás de acuerdo con ella, puedes reclamar ante la Agencia de Protección de Datos
          Personales.
        </p>
      </article>
      <Link href={`/reservar/${slug}`} className="text-sm text-muted-foreground underline underline-offset-2">
        Volver a reservar
      </Link>
    </PublicShell>
  );
}
