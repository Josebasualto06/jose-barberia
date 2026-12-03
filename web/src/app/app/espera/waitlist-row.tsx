"use client";

import { MessageCircleIcon } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { handleActionResult } from "@/lib/forms";

import { deleteWaitlistEntryAction, markWaitlistNotifiedAction } from "./actions";

type Props = {
  id: string;
  clientId: string | null;
  clientName: string;
  detail: string;
  status: string;
  whatsappHref: string | null;
};

export function WaitlistRow({ id, clientId, clientName, detail, status, whatsappHref }: Props) {
  const [isPending, startTransition] = useTransition();
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="min-w-0">
        {clientId ? (
          <Link href={`/app/clientes/${clientId}`} className="font-medium underline-offset-4 hover:underline">
            {clientName}
          </Link>
        ) : (
          <p className="font-medium">{clientName}</p>
        )}
        <p className="text-sm text-muted-foreground">{detail}</p>
        <p className="text-xs text-muted-foreground">{status}</p>
      </div>
      <div className="flex gap-2">
        {whatsappHref && (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={isPending}
            onClick={() => startTransition(async () => void handleActionResult(await markWaitlistNotifiedAction(id)))}
            className={buttonVariants({ variant: "outline", className: "h-10 flex-1 sm:flex-none" })}
          >
            <MessageCircleIcon /> Avisar
          </a>
        )}
        <Button
          type="button"
          variant="ghost"
          className="h-10 text-destructive"
          disabled={isPending}
          onClick={() => {
            if (!confirm(`¿Quitar a ${clientName} de la lista de espera?`)) return;
            startTransition(async () => void handleActionResult(await deleteWaitlistEntryAction(id)));
          }}
        >
          Quitar
        </Button>
      </div>
    </li>
  );
}
