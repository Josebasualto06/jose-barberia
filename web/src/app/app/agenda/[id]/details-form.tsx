"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { handleActionResult } from "@/lib/forms";
import { type AppointmentDetailsInput, appointmentDetailsSchema } from "@/lib/validation/appointment";

import { deleteAppointmentAction, updateAppointmentDetailsAction } from "../actions";

type Props = { id: string; date: string; defaultValues: AppointmentDetailsInput };

export function DetailsForm({ id, date, defaultValues }: Props) {
  const form = useForm<AppointmentDetailsInput, unknown, z.output<typeof appointmentDetailsSchema>>({
    resolver: zodResolver(appointmentDetailsSchema),
    defaultValues,
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const [isDeleting, startDelete] = useTransition();

  const onSubmit = form.handleSubmit(async () => {
    const values = form.getValues();
    if (handleActionResult(await updateAppointmentDetailsAction(id, values), form.setError)) form.reset(values);
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.price)}>
            <FieldLabel htmlFor="details-price">Precio cobrado</FieldLabel>
            <Input
              id="details-price"
              inputMode="numeric"
              autoComplete="off"
              className="h-10"
              {...form.register("price")}
            />
            {!errors.price && <FieldDescription>Úsalo para descuentos o propinas incluidas.</FieldDescription>}
            <FieldError errors={[errors.price]} />
          </Field>
          <Field data-invalid={Boolean(errors.notes)}>
            <FieldLabel htmlFor="details-notes">Notas</FieldLabel>
            <Textarea id="details-notes" rows={3} {...form.register("notes")} />
            <FieldError errors={[errors.notes]} />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" className="h-10 flex-1" disabled={isSubmitting || !isDirty}>
              {isSubmitting ? "Guardando..." : isDirty ? "Guardar" : "Sin cambios"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-10"
              disabled={isDeleting}
              onClick={() => {
                if (
                  !confirm(
                    "¿Eliminar la cita? Solo para errores: para lo demás usa Cancelar (queda en tus estadísticas).",
                  )
                )
                  return;
                startDelete(async () => {
                  const result = await deleteAppointmentAction(id, date);
                  if (result) handleActionResult(result);
                });
              }}
            >
              Eliminar
            </Button>
          </div>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
