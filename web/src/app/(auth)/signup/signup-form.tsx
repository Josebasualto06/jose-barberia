"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { type SignupInput, signupSchema } from "@/lib/validation/auth";

import { signup } from "../actions";

type FieldName = keyof SignupInput;

const FIELDS: { name: FieldName; label: string; type: string; autoComplete: string; hint?: string }[] = [
  { name: "fullName", label: "Tu nombre", type: "text", autoComplete: "name" },
  { name: "businessName", label: "Nombre de la barbería", type: "text", autoComplete: "organization" },
  { name: "email", label: "Correo", type: "email", autoComplete: "email" },
  {
    name: "password",
    label: "Contraseña",
    type: "password",
    autoComplete: "new-password",
    hint: "Mínimo 8 caracteres, con letras y números.",
  },
  { name: "confirmPassword", label: "Repite la contraseña", type: "password", autoComplete: "new-password" },
];

export function SignupForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentMessage, setSentMessage] = useState<string | null>(null);
  const form = useForm({
    resolver: zodResolver(signupSchema),
    defaultValues: { fullName: "", businessName: "", email: "", password: "", confirmPassword: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null);
    const result = await signup(values);
    if (result.ok) {
      setSentMessage(result.message ?? "Revisa tu correo.");
      form.reset();
      return;
    }
    setServerError(result.error);
    Object.entries(result.fieldErrors ?? {}).forEach(([name, messages]) => {
      const message = messages?.[0];
      if (message) form.setError(name as FieldName, { message });
    });
  });

  if (sentMessage) {
    return (
      <Alert>
        <AlertTitle>Revisa tu correo</AlertTitle>
        <AlertDescription>{sentMessage}</AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        {serverError && (
          <Alert variant="destructive">
            <AlertDescription>{serverError}</AlertDescription>
          </Alert>
        )}
        {FIELDS.map((field) => (
          <Field key={field.name} data-invalid={Boolean(errors[field.name])}>
            <FieldLabel htmlFor={field.name}>{field.label}</FieldLabel>
            <Input
              id={field.name}
              type={field.type}
              autoComplete={field.autoComplete}
              aria-invalid={Boolean(errors[field.name])}
              {...form.register(field.name)}
            />
            {field.hint && !errors[field.name] && <FieldDescription>{field.hint}</FieldDescription>}
            <FieldError errors={[errors[field.name]]} />
          </Field>
        ))}
        <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? "Creando cuenta..." : "Crear cuenta"}
        </Button>
      </FieldGroup>
    </form>
  );
}
