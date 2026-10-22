"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { FormFieldset } from "@/components/form-fieldset";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { handleActionResult } from "@/lib/forms";
import { REQUEST_CHANNELS, REQUEST_KINDS } from "@/lib/privacy";
import { type PrivacyRequestInput, privacyRequestSchema } from "@/lib/validation/privacy";

import { createPrivacyRequestAction } from "./actions";

type Props = { today: string; clientId?: string };

/** Registro de una solicitud de un titular. Desde la ficha del cliente va ligada a él. */
export function RequestForm({ today, clientId = "" }: Props) {
  const defaultValues: PrivacyRequestInput = { clientId, kind: "acceso", channel: "correo", receivedOn: today, notes: "" };
  const form = useForm<PrivacyRequestInput, unknown, z.output<typeof privacyRequestSchema>>({
    resolver: zodResolver(privacyRequestSchema),
    defaultValues,
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async () => {
    if (handleActionResult(await createPrivacyRequestAction(form.getValues()), form.setError)) form.reset(defaultValues);
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.kind)}>
            <FieldLabel htmlFor="kind">Qué pidió</FieldLabel>
            <NativeSelect id="kind" {...form.register("kind")}>
              {Object.entries(REQUEST_KINDS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.kind]} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field data-invalid={Boolean(errors.channel)}>
              <FieldLabel htmlFor="channel">Por dónde</FieldLabel>
              <NativeSelect id="channel" {...form.register("channel")}>
                {Object.entries(REQUEST_CHANNELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field data-invalid={Boolean(errors.receivedOn)}>
              <FieldLabel htmlFor="receivedOn">Cuándo llegó</FieldLabel>
              <Input id="receivedOn" type="date" max={today} className="h-10" {...form.register("receivedOn")} />
              <FieldError errors={[errors.receivedOn]} />
            </Field>
          </div>
          <Field data-invalid={Boolean(errors.notes)}>
            <FieldLabel htmlFor="requestNotes">Nota (opcional)</FieldLabel>
            <Textarea id="requestNotes" rows={2} placeholder="Qué hiciste o vas a hacer. Sin datos del cliente." {...form.register("notes")} />
            <FieldError errors={[errors.notes]} />
          </Field>
          <Button type="submit" className="h-10 self-start" disabled={isSubmitting}>
            {isSubmitting ? "Registrando..." : "Registrar solicitud"}
          </Button>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
