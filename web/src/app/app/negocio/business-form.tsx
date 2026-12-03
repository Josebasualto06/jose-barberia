"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, type FieldPath, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { handleActionResult } from "@/lib/forms";
import { slugify } from "@/lib/slug";
import { type BusinessSettingsInput, businessSettingsSchema, SLOT_STEPS } from "@/lib/validation/business";

import { updateBusinessSettings } from "./actions";

type Output = z.output<typeof businessSettingsSchema>;

export function BusinessForm({ defaultValues, siteUrl }: { defaultValues: BusinessSettingsInput; siteUrl: string }) {
  const form = useForm<BusinessSettingsInput, unknown, Output>({
    resolver: zodResolver(businessSettingsSchema),
    defaultValues,
  });
  const { errors, isSubmitting, isDirty } = form.formState;
  const slug = useWatch({ control: form.control, name: "slug" });

  const onSubmit = form.handleSubmit(async () => {
    const values = form.getValues();
    const ok = handleActionResult(await updateBusinessSettings(values), form.setError);
    if (ok) form.reset(values);
  });

  const text = (
    name: FieldPath<BusinessSettingsInput>,
    label: string,
    props: React.ComponentProps<"input"> = {},
    hint?: string,
  ) => (
    <Field data-invalid={Boolean(errors[name])}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input id={name} className="h-10" aria-invalid={Boolean(errors[name])} {...props} {...form.register(name)} />
      {hint && !errors[name] && <FieldDescription>{hint}</FieldDescription>}
      <FieldError errors={[errors[name]]} />
    </Field>
  );

  const number = (name: FieldPath<BusinessSettingsInput>, label: string, hint: string, max: number) => (
    <Field data-invalid={Boolean(errors[name])}>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input
        id={name}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        className="h-10"
        aria-invalid={Boolean(errors[name])}
        {...form.register(name, { valueAsNumber: true })}
      />
      {!errors[name] && <FieldDescription>{hint}</FieldDescription>}
      <FieldError errors={[errors[name]]} />
    </Field>
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Datos del negocio</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text("fullName", "Tu nombre", { autoComplete: "name" })}
              {text("businessName", "Nombre de la barbería", { autoComplete: "organization" })}
              {text("city", "Ciudad", { autoComplete: "address-level2" })}
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Link de reservas</CardTitle>
            <CardDescription>
              Lo compartirás en Instagram y WhatsApp. Si lo cambias, el link anterior deja de funcionar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text("slug", "Tu link", { autoCapitalize: "none", autoCorrect: "off", spellCheck: false })}
              <p className="-mt-2 break-all text-sm text-muted-foreground">
                {siteUrl}/reservar/<span className="font-medium text-foreground">{slug || "…"}</span>
              </p>
              <Button
                type="button"
                variant="outline"
                className="self-start"
                onClick={() =>
                  form.setValue("slug", slugify(form.getValues("businessName")), {
                    shouldDirty: true,
                    shouldValidate: true,
                  })
                }
              >
                Sugerir desde el nombre
              </Button>
              {/* El link guardado, no lo que se está escribiendo: un slug sin guardar daría 404. */}
              <a
                href={`/reservar/${defaultValues.slug}`}
                target="_blank"
                rel="noreferrer"
                className="self-start text-sm underline underline-offset-2"
              >
                Ver mi página de reservas
              </a>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contacto</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {text(
                "whatsappPhone",
                "WhatsApp",
                { type: "tel", inputMode: "tel", autoComplete: "tel" },
                "Ej: 9 1234 5678. Se guarda como +56912345678.",
              )}
              {text(
                "instagram",
                "Instagram (opcional)",
                { autoCapitalize: "none", autoCorrect: "off" },
                "Tu usuario, con o sin @.",
              )}
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Reglas de la agenda</CardTitle>
            <CardDescription>Controlan qué horas puede reservar un cliente.</CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={Boolean(errors.slotStepMinutes)}>
                <FieldLabel htmlFor="slotStepMinutes">Las citas pueden empezar cada</FieldLabel>
                <NativeSelect id="slotStepMinutes" {...form.register("slotStepMinutes", { valueAsNumber: true })}>
                  {SLOT_STEPS.map((step) => (
                    <option key={step} value={step}>
                      {step} minutos
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.slotStepMinutes]} />
              </Field>
              {number(
                "bufferMinutes",
                "Descanso entre citas (minutos)",
                "Tiempo libre después de cada cita para limpiar o descansar.",
                120,
              )}
              {number(
                "minNoticeHours",
                "Anticipación mínima para reservar (horas)",
                "Ej: 2 = nadie puede reservar para dentro de menos de 2 horas.",
                168,
              )}
              {number(
                "maxAdvanceDays",
                "Reservar con hasta (días) de anticipación",
                "Hasta cuántos días hacia adelante se muestra la agenda.",
                365,
              )}
              {number(
                "cancellationNoticeHours",
                "Anticipación mínima para cancelar (horas)",
                "El cliente no podrá cancelar con su link si falta menos que esto.",
                168,
              )}
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Mensajes a clientes</CardTitle>
            <CardDescription>
              Aparecen en Hoy, listos para enviar desde tu WhatsApp. Los recordatorios no necesitan permiso del cliente; las
              reseñas solo se piden a quien aceptó promociones.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              {([
                ["remindDayBefore", "Recordar el día anterior", "Para las citas de mañana, reservadas antes de hoy."],
                ["remindSameDay", "Recordar 2 horas antes", "Para las citas de las próximas 3 horas, reservadas antes de ese día."],
              ] as const).map(([name, label, hint]) => (
                <Field key={name} orientation="horizontal">
                  <Controller
                    control={form.control}
                    name={name}
                    render={({ field }) => <Switch id={name} checked={field.value} onCheckedChange={field.onChange} />}
                  />
                  <div>
                    <FieldLabel htmlFor={name}>{label}</FieldLabel>
                    <FieldDescription>{hint}</FieldDescription>
                  </div>
                </Field>
              ))}
              {text(
                "reviewUrl",
                "Link para dejar una reseña (opcional)",
                { type: "url", inputMode: "url", autoCapitalize: "none", autoCorrect: "off", placeholder: "https://g.page/r/..." },
                "En Google: tu Perfil de Negocio > Pedir reseñas > copiar link. Sin link no se piden reseñas.",
              )}
            </FieldGroup>
          </CardContent>
        </Card>

        <div className="sticky bottom-20 z-10 md:bottom-4">
          <Button type="submit" size="lg" className="h-11 w-full shadow-md" disabled={isSubmitting || !isDirty}>
            {isSubmitting ? "Guardando..." : isDirty ? "Guardar cambios" : "Sin cambios"}
          </Button>
        </div>
      </FormFieldset>
    </form>
  );
}
