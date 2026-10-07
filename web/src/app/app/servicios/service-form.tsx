"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { Trash2Icon } from "lucide-react";
import { useTransition } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { handleActionResult } from "@/lib/forms";
import { type ServiceInput, serviceSchema } from "@/lib/validation/business";

import { createService, deleteService, updateService } from "./actions";

const EMPTY: ServiceInput = { name: "", price: "", durationMinutes: 30, active: true };

export function ServiceForm({ id, defaultValues }: { id?: string; defaultValues?: ServiceInput }) {
  const isNew = !id;
  const form = useForm<ServiceInput, unknown, z.output<typeof serviceSchema>>({
    resolver: zodResolver(serviceSchema),
    defaultValues: defaultValues ?? EMPTY,
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const [isDeleting, startDelete] = useTransition();
  const fieldId = (name: string) => `${id ?? "new"}-${name}`;

  const onSubmit = form.handleSubmit(async () => {
    const values = form.getValues();
    const result = isNew ? await createService(values) : await updateService(id, values);
    if (handleActionResult(result, form.setError)) form.reset(isNew ? EMPTY : values);
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset className="flex flex-col gap-3">
        <Field data-invalid={Boolean(errors.name)}>
          <FieldLabel htmlFor={fieldId("name")}>Nombre</FieldLabel>
          <Input id={fieldId("name")} placeholder="Corte + barba" className="h-10" {...form.register("name")} />
          <FieldError errors={[errors.name]} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field data-invalid={Boolean(errors.price)}>
            <FieldLabel htmlFor={fieldId("price")}>Precio (CLP)</FieldLabel>
            <Input
              id={fieldId("price")}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="12.000"
              className="h-10"
              {...form.register("price")}
            />
            <FieldError errors={[errors.price]} />
          </Field>
          <Field data-invalid={Boolean(errors.durationMinutes)}>
            <FieldLabel htmlFor={fieldId("durationMinutes")}>Duración (min)</FieldLabel>
            <Input
              id={fieldId("durationMinutes")}
              type="number"
              inputMode="numeric"
              min={5}
              step={5}
              className="h-10"
              {...form.register("durationMinutes", { valueAsNumber: true })}
            />
            <FieldError errors={[errors.durationMinutes]} />
          </Field>
        </div>
        <Field orientation="horizontal">
          <Controller
            control={form.control}
            name="active"
            render={({ field }) => (
              <Switch id={fieldId("active")} checked={field.value} onCheckedChange={field.onChange} />
            )}
          />
          <FieldLabel htmlFor={fieldId("active")}>Disponible para reservar</FieldLabel>
        </Field>
        <div className="flex gap-2">
          <Button type="submit" className="h-10 flex-1" disabled={isSubmitting || (!isNew && !isDirty)}>
            {isSubmitting ? "Guardando..." : isNew ? "Crear servicio" : "Guardar"}
          </Button>
          {!isNew && (
            <Button
              type="button"
              variant="destructive"
              className="h-10"
              aria-label="Eliminar servicio"
              disabled={isDeleting}
              onClick={() => {
                if (!confirm("¿Eliminar este servicio? Si tiene citas en su historial, se desactivará.")) return;
                startDelete(async () => {
                  handleActionResult(await deleteService(id));
                });
              }}
            >
              <Trash2Icon />
            </Button>
          )}
        </div>
      </FormFieldset>
    </form>
  );
}
