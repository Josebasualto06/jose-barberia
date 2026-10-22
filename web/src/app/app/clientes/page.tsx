import { PlusIcon, SearchIcon, StarIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { requireBarber } from "@/lib/auth/require-barber";
import { signedPhotoUrls } from "@/lib/client-photos";
import { formatPhone } from "@/lib/phone";
import { sanitizeSearch, searchDigits } from "@/lib/search";

import { PageHeader } from "../page-header";
import { ClientAvatar } from "./client-avatar";

export const metadata: Metadata = { title: "Clientes · JB Barbería" };

const PAGE_SIZE = 100;

export default async function ClientsPage(props: PageProps<"/app/clientes">) {
  const { q } = await props.searchParams;
  const search = sanitizeSearch(typeof q === "string" ? q : "");
  const { supabase } = await requireBarber();

  let query = supabase
    .from("clients")
    .select("id, full_name, phone_e164, is_favorite, photo_path, blocked_at")
    // Los anonimizados solo existen como historial de citas: no son un contacto.
    .is("anonymized_at", null)
    .order("is_favorite", { ascending: false })
    .order("full_name")
    .limit(PAGE_SIZE);

  if (search) {
    // sanitizeSearch quita , ( ) * % \ : para que el texto no altere el filtro.
    const digits = searchDigits(search);
    const filters = [`full_name.ilike.*${search}*`];
    if (digits.length >= 3) filters.push(`phone_e164.ilike.*${digits}*`);
    query = query.or(filters.join(","));
  }

  const { data: clients, error } = await query;
  if (error) throw new Error("No se pudieron cargar los clientes.");
  const photos = await signedPhotoUrls(supabase, clients.map((client) => client.photo_path));

  return (
    <>
      <PageHeader
        title="Clientes"
        action={
          <Link href="/app/clientes/nuevo" className={buttonVariants({ className: "h-10" })}>
            <PlusIcon /> Nuevo
          </Link>
        }
      />

      <form className="relative mb-4" role="search">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          name="q"
          type="search"
          defaultValue={search}
          placeholder="Buscar por nombre o teléfono"
          aria-label="Buscar clientes"
          className="h-10 pl-9"
        />
      </form>

      {clients.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          {search ? `No hay clientes que coincidan con "${search}".` : "Aún no tienes clientes. Crea el primero."}
        </p>
      ) : (
        <Card className="py-0">
          <ul className="divide-y">
            {clients.map((client) => (
              <li key={client.id}>
                <Link href={`/app/clientes/${client.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/50">
                  <ClientAvatar name={client.full_name} url={client.photo_path ? photos.get(client.photo_path) : undefined} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{client.full_name}</p>
                    <p className="text-sm text-muted-foreground">
                      {formatPhone(client.phone_e164)}
                      {client.blocked_at && " · bloqueado"}
                    </p>
                  </div>
                  {client.is_favorite && <StarIcon className="size-4 fill-amber-400 text-amber-400" aria-label="Favorito" />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {clients.length === PAGE_SIZE && (
        <p className="mt-3 text-center text-sm text-muted-foreground">
          Mostrando los primeros {PAGE_SIZE}. Usa el buscador para encontrar a alguien en particular.
        </p>
      )}
    </>
  );
}
