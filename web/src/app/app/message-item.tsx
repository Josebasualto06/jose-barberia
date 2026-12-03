"use client";

import { MessageCircleIcon } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";

import { Button, buttonVariants } from "@/components/ui/button";
import type { ActionResult } from "@/lib/action-result";

type Props = {
  title: string;
  detail: string;
  whatsappHref: string;
  /** Server Action ya enlazada (.bind) a su destino: registra el envío u omisión. */
  onLog: (status: "sent" | "skipped") => Promise<ActionResult>;
  onUndo: () => Promise<ActionResult>;
  sendLabel?: string;
  canSkip?: boolean;
};

/** Un mensaje por enviar: abre WhatsApp con el texto listo y lo marca como enviado. */
export function MessageItem({ title, detail, whatsappHref, onLog, onUndo, sendLabel = "Enviar", canSkip = true }: Props) {
  const [isPending, startTransition] = useTransition();

  const log = (status: "sent" | "skipped") =>
    startTransition(async () => {
      const result = await onLog(status);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(result.message ?? "Listo.", {
        action: {
          label: "Deshacer",
          onClick: async () => {
            const undone = await onUndo();
            if (undone.ok) toast.success(undone.message ?? "Listo.");
            else toast.error(undone.error);
          },
        },
      });
    });

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{title}</p>
        <p className="truncate text-sm text-muted-foreground">{detail}</p>
      </div>
      <div className="flex gap-2">
        {/* El enlace abre WhatsApp en otra pestaña; en esta se registra el envío. */}
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={isPending}
          onClick={() => log("sent")}
          className={buttonVariants({ className: "h-10 flex-1 sm:flex-none" })}
        >
          <MessageCircleIcon /> {sendLabel}
        </a>
        {canSkip && (
          <Button type="button" variant="ghost" className="h-10" disabled={isPending} onClick={() => log("skipped")}>
            Omitir
          </Button>
        )}
      </div>
    </li>
  );
}
