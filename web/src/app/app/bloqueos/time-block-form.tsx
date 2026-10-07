"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { handleActionResult } from "@/lib/forms";
import { type TimeBlockInput, timeBlockSchema } from "@/lib/validation/business";

import { createTimeBlock } from "./actions";

export function TimeBlockForm({ today }: { today: string }) {
  const defaultValues: TimeBlockInput = {
    allDay: true,
    startDate: today,
    startTime: "10:00",
    endDate: today,
    endTime: "14:00",
    reason: "",
  };
  const form = useForm<TimeBlockInput>({ resolver: zodResolver(timeBlockSchema), defaultValues });
  const { errors, isSubmitting } = form.formState;
  const allDay = useWatch({ control: form.control, name: "allDay" });

  const onSubmit = form.handleSubmit(async (values) => {
    if (handleActionResult(await createTimeBlock(values), form.setError)) {
      form.reset({ ...defaultValues, startDate: values.startDate, endDate: values.startDate });
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Nuevo bloqueo</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate>
          <FormFieldset>
            <FieldGroup>
              <Field orientation="horizontal">
                <Controller
                  control={form.control}
                  name="allDay"
                  render={({ field }) => <Switch id="allDay" checked={field.value} onCheckedChange={field.onChange} />}
                />
                <FieldLabel htmlFor="allDay">Día completo</FieldLabel>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field data-invalid={Boolean(errors.startDate)}>
                  <FieldLabel htmlFor="startDate">Desde</FieldLabel>
                  <Input
                    id="startDate"
                    type="date"
                    min={today}
                    className="h-10"
                    {...form.register("startDate", {
                      onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
                        if (form.getValues("endDate") < event.target.value)
                          form.setValue("endDate", event.target.value);
                      },
                    })}
                  />
                  <FieldError errors={[errors.startDate]} />
                </Field>
                {!allDay && (
                  <Field data-invalid={Boolean(errors.startTime)}>
                    <FieldLabel htmlFor="startTime">Hora</FieldLabel>
                    <Input id="startTime" type="time" step={300} className="h-10" {...form.register("startTime")} />
                    <FieldError errors={[errors.startTime]} />
                  </Field>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field data-invalid={Boolean(errors.endDate)}>
                  <FieldLabel htmlFor="endDate">Hasta</FieldLabel>
                  <Input id="endDate" type="date" min={today} className="h-10" {...form.register("endDate")} />
                  <FieldError errors={[errors.endDate]} />
                </Field>
                {!allDay && (
                  <Field data-invalid={Boolean(errors.endTime)}>
                    <FieldLabel htmlFor="endTime">Hora</FieldLabel>
                    <Input id="endTime" type="time" step={300} className="h-10" {...form.register("endTime")} />
                    <FieldError errors={[errors.endTime]} />
                  </Field>
                )}
              </div>

              <Field data-invalid={Boolean(errors.reason)}>
                <FieldLabel htmlFor="reason">Motivo (opcional)</FieldLabel>
                <Input
                  id="reason"
                  placeholder="Vacaciones, trámite, médico…"
                  className="h-10"
                  {...form.register("reason")}
                />
                <FieldError errors={[errors.reason]} />
              </Field>

              <Button type="submit" size="lg" className="h-11" disabled={isSubmitting}>
                {isSubmitting ? "Guardando..." : "Agregar bloqueo"}
              </Button>
            </FieldGroup>
          </FormFieldset>
        </form>
      </CardContent>
    </Card>
  );
}
