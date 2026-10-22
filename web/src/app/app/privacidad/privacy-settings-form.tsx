"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import type { z } from "zod";

import { FormFieldset } from "@/components/form-fieldset";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { handleActionResult } from "@/lib/forms";
import { RETENTION_OPTIONS } from "@/lib/privacy";
import { type PrivacySettingsInput, privacySettingsSchema } from "@/lib/validation/privacy";

import { updatePrivacySettingsAction } from "./actions";

export function PrivacySettingsForm({ defaultValues }: { defaultValues: PrivacySettingsInput }) {
  const form = useForm<PrivacySettingsInput, unknown, z.output<typeof privacySettingsSchema>>({
    resolver: zodResolver(privacySettingsSchema),
    defaultValues,
  });
  const { errors, isSubmitting, isDirty } = form.formState;

  const onSubmit = form.handleSubmit(async () => {
    const values = form.getValues();
    if (handleActionResult(await updatePrivacySettingsAction(values), form.setError)) form.reset(values);
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset>
        <FieldGroup>
          <Field data-invalid={Boolean(errors.privacyEmail)}>
            <FieldLabel htmlFor="privacyEmail">Correo para solicitudes de privacidad</FieldLabel>
            <Input
              id="privacyEmail"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="privacidad.tubarberia@gmail.com"
              className="h-10"
              aria-invalid={Boolean(errors.privacyEmail)}
              {...form.register("privacyEmail")}
            />
            {!errors.privacyEmail && (
              <FieldDescription>Aparece en tu aviso de privacidad. Ahí te escribirán tus clientes para pedir sus datos.</FieldDescription>
            )}
            <FieldError errors={[errors.privacyEmail]} />
          </Field>
          <Field data-invalid={Boolean(errors.retentionYears)}>
            <FieldLabel htmlFor="retentionYears">Plazo de conservación</FieldLabel>
            <NativeSelect id="retentionYears" {...form.register("retentionYears")}>
              {RETENTION_OPTIONS.map((years) => (
                <option key={years} value={years}>
                  {years} año{years === 1 ? "" : "s"} sin venir
                </option>
              ))}
            </NativeSelect>
            {!errors.retentionYears && (
              <FieldDescription>Pasado ese plazo sin contacto, el cliente se anonimiza. Sale en tu aviso de privacidad.</FieldDescription>
            )}
            <FieldError errors={[errors.retentionYears]} />
          </Field>
          <Button type="submit" className="h-10 self-start" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? "Guardando..." : "Guardar"}
          </Button>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
