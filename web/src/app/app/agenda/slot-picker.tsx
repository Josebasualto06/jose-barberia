"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { getFreeSlotsAction } from "./actions";

type Props = {
  serviceId: string;
  date: string;
  value: string;
  onChange: (time: string) => void;
  /** Al reagendar, la cita actual no cuenta como ocupada. */
  excludeId?: string;
  /** Cambia para forzar recarga (p. ej. tras "esa hora ya fue tomada"). */
  refreshKey?: number;
};

type Loaded = { key: string; ok: boolean; slots: string[] };

export function SlotPicker({ serviceId, date, value, onChange, excludeId, refreshKey = 0 }: Props) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [custom, setCustom] = useState(false);
  const key = `${serviceId}|${date}|${excludeId ?? ""}|${refreshKey}`;

  useEffect(() => {
    if (!serviceId || !date) return;
    let stale = false;
    getFreeSlotsAction(date, serviceId, excludeId).then((result) => {
      // Si cambió la fecha o el servicio mientras tanto, esta respuesta ya no sirve.
      if (!stale) setLoaded({ key, ok: result.ok, slots: result.ok ? result.slots.map((slot) => slot.time) : [] });
    });
    return () => {
      stale = true;
    };
  }, [key, serviceId, date, excludeId]);

  if (!serviceId || !date) return <p className="text-sm text-muted-foreground">Elige servicio y fecha para ver las horas libres.</p>;

  // "Cargando" se deriva: la última respuesta no corresponde a lo pedido ahora.
  const loading = loaded?.key !== key;
  const state = {
    status: loading ? "loading" : loaded.ok ? "ready" : "error",
    slots: loaded?.slots ?? [],
  };

  return (
    <div className="flex flex-col gap-3">
      {state.status === "loading" && <p className="text-sm text-muted-foreground">Buscando horas libres…</p>}
      {state.status === "error" && <p className="text-sm text-destructive">No se pudieron cargar las horas.</p>}
      {state.status === "ready" && state.slots.length === 0 && (
        <p className="text-sm text-muted-foreground">No quedan horas libres ese día con este servicio.</p>
      )}
      {!custom && state.slots.length > 0 && (
        <div className={cn("grid grid-cols-4 gap-2 sm:grid-cols-6", state.status === "loading" && "opacity-50")} role="listbox" aria-label="Horas libres">
          {state.slots.map((time) => (
            <Button
              key={time}
              type="button"
              role="option"
              aria-selected={value === time}
              variant={value === time ? "default" : "outline"}
              className="h-10 tabular-nums"
              onClick={() => onChange(time)}
            >
              {time}
            </Button>
          ))}
        </div>
      )}
      {custom ? (
        <div className="flex items-center gap-2">
          <Input type="time" step={300} value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-36" aria-label="Hora" />
          <Button type="button" variant="ghost" size="sm" onClick={() => setCustom(false)}>
            Ver horas libres
          </Button>
        </div>
      ) : (
        <Button type="button" variant="link" size="sm" className="self-start px-0" onClick={() => setCustom(true)}>
          Otra hora (fuera de la grilla)
        </Button>
      )}
    </div>
  );
}
