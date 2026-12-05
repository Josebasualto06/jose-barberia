import { cn } from "@/lib/utils";

/**
 * Logos de JB.Barber. Las fuentes van por clase (font-display, font-sans, font-monogram) y no
 * por nombre: next/font las publica con un nombre con hash, así que "Montserrat" a secas no existe.
 */

/** "JB | BARBER" con "EST. 06 — CASABLANCA" debajo. `compact` lo omite (encabezados chicos). */
export function Wordmark({ compact = false, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 leading-none select-none", className)}>
      <span className="sr-only">JB.Barber</span>
      <span aria-hidden className="font-display text-[34px] font-extrabold tracking-[-0.01em] text-dorado [font-variation-settings:'opsz'_72]">
        JB
      </span>
      <span aria-hidden className="h-8 w-px bg-dorado" />
      <span aria-hidden className="flex flex-col gap-1">
        <span className="font-display text-[22px] font-bold tracking-[0.12em] text-marfil [font-variation-settings:'opsz'_72]">BARBER</span>
        {!compact && <span className="text-[8.5px] font-semibold tracking-[0.25em] whitespace-nowrap text-dorado">EST. 06 — CASABLANCA</span>}
      </span>
    </span>
  );
}

/** Sello circular "PROFESIONAL · TRADICIÓN · ESTILO · CASABLANCA · CHILE" con la corona y el monograma. */
export function Seal({ className, ringId = "jb-seal-ring" }: { className?: string; ringId?: string }) {
  return (
    <svg viewBox="0 0 440 440" role="img" aria-label="JB.Barber, est. 06" className={className}>
      <defs>
        <path id={ringId} d="M220,220 m-172,0 a172,172 0 1,1 344,0 a172,172 0 1,1 -344,0" />
      </defs>
      <circle cx="220" cy="220" r="212" fill="none" className="stroke-dorado" strokeWidth="2.5" />
      <circle cx="220" cy="220" r="202" fill="none" className="stroke-dorado" strokeWidth="0.8" />
      <circle cx="220" cy="220" r="140" fill="none" className="stroke-dorado" strokeWidth="1.5" />
      <text className="fill-dorado font-sans" fontWeight="600" fontSize="19">
        <textPath href={`#${ringId}`} textLength="1060" lengthAdjust="spacing">
          PROFESIONAL · TRADICIÓN · ESTILO · CASABLANCA · CHILE ·
        </textPath>
      </text>
      <path
        d="M194 162 L194 140 L206 150 L220 132 L234 150 L246 140 L246 162 Z"
        fill="none"
        className="stroke-dorado"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <text x="220" y="262" textAnchor="middle" className="fill-dorado font-monogram" fontWeight="600" fontSize="112" letterSpacing="-3">
        JB
      </text>
      <line x1="170" y1="284" x2="270" y2="284" className="stroke-dorado" strokeWidth="1" />
      <text x="222" y="308" textAnchor="middle" className="fill-marfil font-sans" fontWeight="500" fontSize="13" letterSpacing="5">
        EST. 06
      </text>
    </svg>
  );
}
