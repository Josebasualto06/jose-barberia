"use client";

import { CameraIcon, Trash2Icon } from "lucide-react";
import { useRef, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { compressImage } from "@/lib/compress-image";
import { handleActionResult } from "@/lib/forms";

import { removeClientPhotoAction, uploadClientPhotoAction } from "../actions";
import { ClientAvatar } from "../client-avatar";

export function PhotoUploader({ clientId, name, url }: { clientId: string; name: string; url?: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isPending, startTransition] = useTransition();

  const onFile = (file: File | undefined) => {
    if (!file) return;
    startTransition(async () => {
      try {
        const compressed = await compressImage(file);
        const formData = new FormData();
        formData.append("photo", compressed, "foto");
        handleActionResult(await uploadClientPhotoAction(clientId, formData));
      } catch {
        toast.error("No se pudo leer esa imagen. Prueba con otra foto (JPG o PNG).");
      } finally {
        if (inputRef.current) inputRef.current.value = "";
      }
    });
  };

  return (
    <div className="flex items-center gap-4">
      <ClientAvatar name={name} url={url} size={72} />
      <div className="flex flex-wrap gap-2">
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => onFile(event.target.files?.[0])}
        />
        <Button type="button" variant="outline" disabled={isPending} onClick={() => inputRef.current?.click()}>
          <CameraIcon /> {isPending ? "Subiendo..." : url ? "Cambiar foto" : "Agregar foto"}
        </Button>
        {url && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Quitar foto"
            disabled={isPending}
            onClick={() =>
              startTransition(async () => {
                handleActionResult(await removeClientPhotoAction(clientId));
              })
            }
          >
            <Trash2Icon />
          </Button>
        )}
      </div>
    </div>
  );
}
