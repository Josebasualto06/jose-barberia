import type { Metadata } from "next";

import { Alert, AlertDescription } from "@/components/ui/alert";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar · JB.Barber" };

const ERROR_MESSAGES: Record<string, string> = {
  confirmacion: "El enlace de confirmación no es válido o ya expiró. Intenta ingresar de nuevo.",
};

export default async function LoginPage(props: PageProps<"/login">) {
  const { next, error } = await props.searchParams;
  const nextPath = typeof next === "string" ? next : undefined;
  const errorMessage = typeof error === "string" ? ERROR_MESSAGES[error] : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <h1 className="sr-only">Ingresar</h1>
        <p className="text-[15px] text-arena">Accede a la agenda de tu barbería.</p>
      </div>
      {errorMessage && (
        <Alert variant="destructive">
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
      <LoginForm next={nextPath} />
    </div>
  );
}
