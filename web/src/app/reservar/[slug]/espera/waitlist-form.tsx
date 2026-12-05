"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useCallback, useState, useTransition } from "react";
import { type FieldPath, useForm } from "react-hook-form";

import { FormFieldset } from "@/components/form-fieldset";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { type PublicWaitlistInput, type PublicWaitlistOutput, publicWaitlistSchema } from "@/lib/validation/public-booking";

import { Turnstile } from "../turnstile";
import { joinWaitlistAction } from "./actions";

type Props = {
  slug: string;
  siteKey: string;
  businessName: string;
  services: { id: string; name: string }[];
  defaultServiceId: string;
  defaultDate: string;
  minDate: string;
  maxDate: string;
};

export function WaitlistForm({ slug, siteKey, businessName, services, defaultServiceId, defaultDate, minDate, maxDate }: Props) {
  const [serverError, setServerError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [isPending, startTransition] = useTransition();
  const form = useForm<PublicWaitlistInput, unknown, PublicWaitlistOutput>({
    resolver: zodResolver(publicWaitlistSchema),
    defaultValues: {
      slug,
      serviceId: defaultServiceId,
      desiredDate: defaultDate,
      note: "",
      fullName: "",
      phone: "",
      privacy: false,
      turnstileToken: "",
    },
  });
  const { errors } = form.formState;

  const onToken = useCallback(
    (token: string) => form.setValue("turnstileToken", token, { shouldValidate: Boolean(token) }),
    [form],
  );

  const onSubmit = form.handleSubmit(() => {
    setServerError(null);
    startTransition(async () => {
      const result = await joinWaitlistAction(form.getValues());
      if (result.ok) {
        setDone(result.message ?? "Listo.");
        return;
      }
      setServerError(result.error);
      for (const [name, messages] of Object.entries(result.fieldErrors ?? {})) {
        if (messages?.[0]) form.setError(name as FieldPath<PublicWaitlistInput>, { message: messages[0] });
      }
      form.setValue("turnstileToken", "");
      setWidgetKey((key) => key + 1);
    });
  });

  if (done) {
    return (
      <Alert>
        <AlertDescription>{done}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset disabled={isPending}>
        <FieldGroup>
          {serverError && (
            <Alert variant="destructive">
              <AlertDescription>{serverError}</AlertDescription>
            </Alert>
          )}
          <Field data-invalid={Boolean(errors.serviceId)}>
            <FieldLabel htmlFor="serviceId">Servicio</FieldLabel>
            <NativeSelect id="serviceId" className="h-12" {...form.register("serviceId")}>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </NativeSelect>
            <FieldError errors={[errors.serviceId]} />
          </Field>
          <Field data-invalid={Boolean(errors.desiredDate)}>
            <FieldLabel htmlFor="desiredDate">Día que quieres</FieldLabel>
            <Input id="desiredDate" type="date" min={minDate} max={maxDate} className="h-12" {...form.register("desiredDate")} />
            <FieldError errors={[errors.desiredDate]} />
          </Field>
          <Field data-invalid={Boolean(errors.note)}>
            <FieldLabel htmlFor="note">Preferencia (opcional)</FieldLabel>
            <Input id="note" placeholder="Ej: después de las 17:00" className="h-12" maxLength={150} {...form.register("note")} />
            <FieldError errors={[errors.note]} />
          </Field>
          <Field data-invalid={Boolean(errors.fullName)}>
            <FieldLabel htmlFor="fullName">Nombre y apellido</FieldLabel>
            <Input id="fullName" autoComplete="name" className="h-12" aria-invalid={Boolean(errors.fullName)} {...form.register("fullName")} />
            <FieldError errors={[errors.fullName]} />
          </Field>
          <Field data-invalid={Boolean(errors.phone)}>
            <FieldLabel htmlFor="phone">Celular (te avisaremos por WhatsApp)</FieldLabel>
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
                : {businessName} usará mi nombre y celular para avisarme si se libera una hora.
              </span>
            </label>
            <FieldError errors={[errors.privacy]} />
          </Field>
          <Field data-invalid={Boolean(errors.turnstileToken)}>
            <Turnstile key={widgetKey} siteKey={siteKey} onToken={onToken} />
            <FieldError errors={[errors.turnstileToken]} />
          </Field>
          <Button type="submit" size="cta" className="w-full" disabled={isPending}>
            {isPending ? "Anotando..." : "Anotarme en la lista de espera"}
          </Button>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
