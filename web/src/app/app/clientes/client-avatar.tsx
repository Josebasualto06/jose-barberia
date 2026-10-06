import Image from "next/image";

import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")).toUpperCase() || "?";
}

export function ClientAvatar({ name, url, size = 40 }: { name: string; url?: string; size?: number }) {
  return (
    <span
      className={cn("relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted font-medium text-muted-foreground")}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
    >
      {url ? (
        // unoptimized: la URL firmada es privada y expira; no debe pasar por la caché de imágenes de Next.
        <Image src={url} alt={name} width={size} height={size} unoptimized className="size-full object-cover" />
      ) : (
        initials(name)
      )}
    </span>
  );
}
