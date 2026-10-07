"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import type { z } from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { handleActionResult } from "@/lib/forms";
import { type ClientInput, clientSchema } from "@/lib/validation/client";

import { createClientAction, updateClientAction } from "./actions";

const EMPTY: ClientInput = { fullName: "", phone: "", notes: "", isFavorite: false, marketingConsent: false };

export function ClientForm({ id, defaultValues }: { id?: string; defaultValues?: ClientInput }) {
  const isNew = !id;
  const form = useForm<ClientInput, unknown, z.output<typeof clientSchema>>({
    resolver: zodResolver(clientSchema),
    defaultValues: defaultValues ?? EMPTY,
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const [existingClientId, setExistingClientId] = useState<string | null>(null);

  const onSubmit = form.handleSubmit(async () => {
    setExistingClientId(null);
    const values = form.getValues();
    const result = isNew ? await createClientAction(values) : await updateClientAction(id, values);
    if ("existingClientId" in result) setExistingClientId(result.existingClientId);
    if (handleActionResult(result, form.setError) && !isNew) form.reset(values);
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset>
        <FieldGroup>
          {existingClientId && existingClientId !== id && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                Ese teléfono ya pertenece a otro cliente.
                <Link
                  href={`/app/clientes/${existingClientId}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Abrir su ficha
                </Link>
              </AlertDescription>
            </Alert>
          )}

          <Field data-invalid={Boolean(errors.fullName)}>
            <FieldLabel htmlFor="fullName">Nombre</FieldLabel>
            <Input id="fullName" autoComplete="off" className="h-10" {...form.register("fullName")} />
            <FieldError errors={[errors.fullName]} />
          </Field>

          <Field data-invalid={Boolean(errors.phone)}>
            <FieldLabel htmlFor="phone">Teléfono (WhatsApp)</FieldLabel>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="9 1234 5678"
              className="h-10"
              {...form.register("phone")}
            />
            {!errors.phone && <FieldDescription>Se guarda como +569… para evitar duplicados.</FieldDescription>}
            <FieldError errors={[errors.phone]} />
          </Field>

          <Field data-invalid={Boolean(errors.notes)}>
            <FieldLabel htmlFor="notes">Notas</FieldLabel>
            <Textarea
              id="notes"
              rows={3}
              placeholder="Degradado medio, prefiere los viernes…"
              {...form.register("notes")}
            />
            <FieldError errors={[errors.notes]} />
          </Field>

          <Field orientation="horizontal">
            <Controller
              control={form.control}
              name="isFavorite"
              render={({ field }) => <Switch id="isFavorite" checked={field.value} onCheckedChange={field.onChange} />}
            />
            <FieldLabel htmlFor="isFavorite">Favorito</FieldLabel>
          </Field>

          <Field orientation="horizontal">
            <Controller
              control={form.control}
              name="marketingConsent"
              render={({ field }) => (
                <Switch id="marketingConsent" checked={field.value} onCheckedChange={field.onChange} />
              )}
            />
            <div>
              <FieldLabel htmlFor="marketingConsent">Acepta recibir promociones</FieldLabel>
              <FieldDescription>
                Solo si el cliente lo autorizó. Los recordatorios de citas no lo requieren.
              </FieldDescription>
            </div>
          </Field>

          <Button type="submit" size="lg" className="h-11" disabled={isSubmitting || (!isNew && !isDirty)}>
            {isSubmitting ? "Guardando..." : isNew ? "Crear cliente" : isDirty ? "Guardar cambios" : "Sin cambios"}
          </Button>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
