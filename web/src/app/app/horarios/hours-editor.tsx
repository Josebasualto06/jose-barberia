"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { handleActionResult } from "@/lib/forms";
import { WEEKDAY_DISPLAY_ORDER, WEEKDAYS } from "@/lib/time";
import { businessHoursSchema } from "@/lib/validation/business";

import { saveBusinessHours } from "./actions";

type Block = { weekday: number; opens: string; closes: string };
type Draft = Record<number, { opens: string; closes: string }[]>;

const DEFAULT_BLOCK = { opens: "10:00", closes: "19:00" };
const WEEKDAYS_MON_FRI = [1, 2, 3, 4, 5];

/** "14:00" + 180 -> "17:00", sin pasar de 23:55. */
function addMinutes(time: string, minutes: number): string {
  const [hours, mins] = time.split(":").map(Number);
  const total = Math.min(hours * 60 + mins + minutes, 23 * 60 + 55);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function nextBlock(last: { closes: string } | undefined) {
  if (!last) return { ...DEFAULT_BLOCK };
  const opens = addMinutes(last.closes, 60);
  return { opens, closes: addMinutes(opens, 180) };
}

function toDraft(blocks: Block[]): Draft {
  const draft: Draft = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const { weekday, opens, closes } of blocks) draft[weekday]?.push({ opens, closes });
  return draft;
}

function toBlocks(draft: Draft): Block[] {
  return Object.entries(draft).flatMap(([weekday, blocks]) =>
    blocks.map((block) => ({ weekday: Number(weekday), ...block })),
  );
}

export function HoursEditor({ initialBlocks }: { initialBlocks: Block[] }) {
  const [draft, setDraft] = useState<Draft>(() => toDraft(initialBlocks));
  const [saved, setSaved] = useState(() => JSON.stringify(toDraft(initialBlocks)));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();
  const isDirty = JSON.stringify(draft) !== saved;

  const update = (weekday: number, blocks: { opens: string; closes: string }[]) =>
    setDraft((current) => ({ ...current, [weekday]: blocks }));

  const save = () => {
    const blocks = toBlocks(draft);
    const parsed = businessHoursSchema.safeParse({ blocks });
    if (!parsed.success) {
      // Mapear errores de vuelta a "día-índice" para mostrarlos junto al bloque.
      const byKey: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const index = issue.path[1];
        if (typeof index === "number") {
          const block = blocks[index];
          if (block) {
            const position = blocks.slice(0, index).filter((b) => b.weekday === block.weekday).length;
            byKey[`${block.weekday}-${position}`] = issue.message;
          }
        }
      }
      setErrors(byKey);
      return;
    }
    setErrors({});
    startTransition(async () => {
      if (handleActionResult(await saveBusinessHours({ blocks }))) setSaved(JSON.stringify(draft));
    });
  };

  return (
    <FormFieldset className="flex flex-col gap-4">
      {WEEKDAY_DISPLAY_ORDER.map((weekday) => {
        const blocks = draft[weekday] ?? [];
        const open = blocks.length > 0;
        return (
          <Card key={weekday} size="sm">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>{WEEKDAYS[weekday]}</CardTitle>
              <label className="flex items-center gap-2 text-sm text-muted-foreground">
                {open ? "Abierto" : "Cerrado"}
                <Switch
                  checked={open}
                  onCheckedChange={(checked) => update(weekday, checked ? [{ ...DEFAULT_BLOCK }] : [])}
                  aria-label={`${WEEKDAYS[weekday]} abierto`}
                />
              </label>
            </CardHeader>
            {open && (
              <CardContent className="flex flex-col gap-3">
                {blocks.map((block, index) => {
                  const error = errors[`${weekday}-${index}`];
                  return (
                    <div key={index} className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <Input
                          type="time"
                          step={300}
                          value={block.opens}
                          aria-label="Apertura"
                          aria-invalid={Boolean(error)}
                          className="h-10"
                          onChange={(event) =>
                            update(
                              weekday,
                              blocks.map((b, i) => (i === index ? { ...b, opens: event.target.value } : b)),
                            )
                          }
                        />
                        <span className="text-muted-foreground">a</span>
                        <Input
                          type="time"
                          step={300}
                          value={block.closes}
                          aria-label="Cierre"
                          aria-invalid={Boolean(error)}
                          className="h-10"
                          onChange={(event) =>
                            update(
                              weekday,
                              blocks.map((b, i) => (i === index ? { ...b, closes: event.target.value } : b)),
                            )
                          }
                        />
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Quitar bloque"
                          onClick={() =>
                            update(
                              weekday,
                              blocks.filter((_, i) => i !== index),
                            )
                          }
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                      {error && (
                        <p role="alert" className="text-sm text-destructive">
                          {error}
                        </p>
                      )}
                    </div>
                  );
                })}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => update(weekday, [...blocks, nextBlock(blocks.at(-1))])}
                  >
                    <PlusIcon /> Agregar bloque
                  </Button>
                  {weekday === 1 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDraft((current) => {
                          const next = { ...current };
                          for (const day of WEEKDAYS_MON_FRI) next[day] = blocks.map((b) => ({ ...b }));
                          return next;
                        })
                      }
                    >
                      Copiar a martes–viernes
                    </Button>
                  )}
                </div>
              </CardContent>
            )}
          </Card>
        );
      })}

      <div className="sticky bottom-20 z-10 md:bottom-4">
        <Button
          type="button"
          size="lg"
          className="h-11 w-full shadow-md"
          disabled={isPending || !isDirty}
          onClick={save}
        >
          {isPending ? "Guardando..." : isDirty ? "Guardar horario" : "Sin cambios"}
        </Button>
      </div>
    </FormFieldset>
  );
}
