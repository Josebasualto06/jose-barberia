"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { type FieldPath, useForm } from "react-hook-form";

import { FormFieldset } from "@/components/form-fieldset";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { type PublicBookingInput, type PublicBookingOutput, publicBookingSchema } from "@/lib/validation/public-booking";

import { bookPublicAction } from "./actions";
import { Turnstile } from "./turnstile";

type Props = {
  slug: string;
  serviceId: string;
  startsAt: string;
  siteKey: string;
  businessName: string;
  /** "Vie 11 dic, 16:30": va en el botón fijo de abajo. */
  summary: string;
};

export function BookingForm({ slug, serviceId, startsAt, siteKey, businessName, summary }: Props) {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const form = useForm<PublicBookingInput, unknown, PublicBookingOutput>({
    resolver: zodResolver(publicBookingSchema),
    defaultValues: { slug, serviceId, startsAt, fullName: "", phone: "", privacy: false, marketing: false, turnstileToken: "" },
  });
  const { errors } = form.formState;

  const onToken = useCallback(
    (token: string) => form.setValue("turnstileToken", token, { shouldValidate: Boolean(token) }),
    [form],
  );

  const onSubmit = form.handleSubmit(() => {
    setServerError(null);
    startTransition(async () => {
      // Valores crudos: el servidor vuelve a validar y normalizar (teléfono).
      const result = await bookPublicAction(form.getValues());
      if (result.ok) return;
      setServerError(result.error);
      for (const [name, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(name as FieldPath<PublicBookingInput>, { message: messages[0] });
      }
      // El token de Turnstile ya se usó y la hora pudo ocuparse: pedir uno nuevo y refrescar horas.
      form.setValue("turnstileToken", "");
      setWidgetKey((key) => key + 1);
      router.refresh();
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset disabled={isPending}>
        <FieldGroup>
          {serverError && (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}
          <Field data-invalid={Boolean(errors.fullName)}>
            <FieldLabel htmlFor="fullName">Nombre y apellido</FieldLabel>
            <Input id="fullName" autoComplete="name" className="h-12" aria-invalid={Boolean(errors.fullName)} {...form.register("fullName")} />
            <FieldError errors={[errors.fullName]} />
          </Field>
          <Field data-invalid={Boolean(errors.phone)}>
            <FieldLabel htmlFor="phone">Celular</FieldLabel>
            <Input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="9 1234 5678"
              className="h-12"
              aria-invalid={Boolean(errors.phone)}
              {...form.register("phone")}
            />
            <FieldError errors={[errors.phone]} />
          </Field>

          <Field data-invalid={Boolean(errors.privacy)}>
            <label className="flex items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" {...form.register("privacy")} />
              <span>
                Acepto el{" "}
                <Link href={`/reservar/${slug}/privacidad`} target="_blank" className="text-dorado underline underline-offset-4">
                  aviso de privacidad
                </Link>
                : {businessName} usará mi nombre y celular para gestionar mis horas.
              </span>
            </label>
            <FieldError errors={[errors.privacy]} />
          </Field>
          <label className="flex items-start gap-3 text-sm text-arena">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-primary" {...form.register("marketing")} />
            <span>Quiero recibir promociones por WhatsApp (opcional, puedo pedir que paren cuando quiera).</span>
          </label>

          <Field data-invalid={Boolean(errors.turnstileToken)}>
            <Turnstile key={widgetKey} siteKey={siteKey} onToken={onToken} />
            <FieldError errors={[errors.turnstileToken]} />
          </Field>

          {/* Barra fija como en la app: el resumen de la hora elegida siempre a mano. */}
          <div className="fixed inset-x-0 bottom-0 z-40 border-t border-linea bg-barra px-5 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <Button type="submit" size="cta" className="mx-auto flex w-full max-w-md" disabled={isPending}>
              {isPending ? "Reservando..." : `Confirmar · ${summary}`}
            </Button>
          </div>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
