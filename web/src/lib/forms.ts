import type { FieldPath, FieldValues, UseFormSetError } from "react-hook-form";
import { toast } from "sonner";

import type { ActionResult } from "@/lib/action-result";

/** Muestra el resultado de un Server Action: toast y errores por campo. */
export function handleActionResult<T extends FieldValues>(result: ActionResult, setError?: UseFormSetError<T>): boolean {
  if (result.ok) {
    if (result.warning) toast.warning(result.warning, { duration: 10_000 });
    else toast.success(result.message ?? "Guardado.");
    return true;
  }
  toast.error(result.error);
  if (setError) {
    for (const [name, messages] of Object.entries(result.fieldErrors ?? {})) {
      const message = messages?.[0];
      if (message) setError(name as FieldPath<T>, { message });
    }
  }
  return false;
}
