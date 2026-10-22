"use client";

import { DownloadIcon } from "lucide-react";
import { useTransition } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { handleActionResult } from "@/lib/forms";

import { anonymizeClientAction, setClientBlockedAction } from "../actions";
import { DeleteClientButton } from "./delete-client-button";

type Props = { clientId: string; name: string; blocked: boolean; hasAppointments: boolean };

export function ClientPrivacyActions({ clientId, name, blocked, hasAppointments }: Props) {
  const [isPending, startTransition] = useTransition();

  return (
    <div className="flex flex-wrap gap-2">
      <a href={`/app/clientes/${clientId}/exportar`} download className={buttonVariants({ variant: "outline", className: "h-10" })}>
        <DownloadIcon /> Exportar sus datos
      </a>
      <Button
        type="button"
        variant="outline"
        className="h-10"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            handleActionResult(await setClientBlockedAction(clientId, !blocked));
          })
        }
      >
        {blocked ? "Desbloquear" : "Bloquear"}
      </Button>
      {hasAppointments ? (
        <Button
          type="button"
          variant="destructive"
          className="h-10"
          disabled={isPending}
          onClick={() => {
            if (!confirm(`¿Anonimizar a ${name}? Se borran su nombre, teléfono, notas y foto; sus citas quedan como "Cliente anonimizado" para tus estadísticas. No se puede deshacer.`)) return;
            startTransition(async () => {
              handleActionResult(await anonymizeClientAction(clientId));
            });
          }}
        >
          {isPending ? "Procesando..." : "Anonimizar"}
        </Button>
      ) : (
        <DeleteClientButton clientId={clientId} name={name} />
      )}
    </div>
  );
}

/** En un cliente ya anonimizado: reintenta borrar fotos si Storage falló la primera vez. */
export function RetryPhotoCleanup({ clientId }: { clientId: string }) {
  const [isPending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isPending}
      onClick={() =>
        startTransition(async () => {
          handleActionResult(await anonymizeClientAction(clientId));
        })
      }
    >
      {isPending ? "Revisando..." : "Volver a borrar sus archivos"}
    </Button>
  );
}
