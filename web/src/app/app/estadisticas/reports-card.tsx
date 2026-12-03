import { FileSpreadsheetIcon, FileTextIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { ALL_HISTORY, monthLabel } from "@/lib/reports";

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Formulario GET normal: cada botón apunta a su ruta y el navegador descarga el archivo. */
export function ReportsCard({ months }: { months: string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Descargar reportes</CardTitle>
        <CardDescription>
          PDF con el resumen del mes (solo totales, sin datos de clientes) o Excel con las citas del mes y tus clientes.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form method="get" action="/app/reportes/pdf" className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1">
            <label htmlFor="report-month" className="text-sm font-medium">
              Mes
            </label>
            <NativeSelect id="report-month" name="mes" defaultValue={months[0]}>
              {months.map((month) => (
                <option key={month} value={month}>
                  {capitalize(monthLabel(month))}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="outline" className="h-10 flex-1">
              <FileTextIcon /> PDF del mes
            </Button>
            <Button type="submit" variant="outline" className="h-10 flex-1" formAction="/app/reportes/excel">
              <FileSpreadsheetIcon /> Excel del mes
            </Button>
          </div>
        </form>
        <a href={`/app/reportes/excel?mes=${ALL_HISTORY}`} className="text-sm text-muted-foreground underline underline-offset-2">
          Excel con todo el historial
        </a>
      </CardContent>
    </Card>
  );
}
