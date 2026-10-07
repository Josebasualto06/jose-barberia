"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { handleActionResult } from "@/lib/forms";
import { type RescheduleInput, rescheduleSchema } from "@/lib/validation/appointment";

import { rescheduleAppointmentAction } from "../actions";
import { SlotPicker } from "../slot-picker";

type Props = {
  id: string;
  defaultValues: RescheduleInput;
  services: { id: string; name: string }[];
  today: string;
};

export function RescheduleForm({ id, defaultValues, services, today }: Props) {
  const [refreshKey, setRefreshKey] = useState(0);
  const form = useForm<RescheduleInput>({
    resolver: zodResolver(rescheduleSchema),
    defaultValues: { ...defaultValues, time: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const [serviceId, date] = useWatch({ control: form.control, name: ["serviceId", "date"] });

  const onSubmit = form.handleSubmit(async (values) => {
    const ok = handleActionResult(await rescheduleAppointmentAction(id, values), form.setError);
    form.setValue("time", "");
    setRefreshKey((key) => key + 1);
    if (ok) form.reset({ ...values, time: "" });
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="reschedule-service">Servicio</FieldLabel>
            <NativeSelect
              id="reschedule-service"
              {...form.register("serviceId", { onChange: () => form.setValue("time", "") })}
            >
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field data-invalid={Boolean(errors.date)}>
            <FieldLabel htmlFor="reschedule-date">Nueva fecha</FieldLabel>
            <Input
              id="reschedule-date"
              type="date"
              min={today}
              className="h-10"
              {...form.register("date", { onChange: () => form.setValue("time", "") })}
            />
            <FieldError errors={[errors.date]} />
          </Field>
          <Field data-invalid={Boolean(errors.time)}>
            <FieldLabel>Nueva hora</FieldLabel>
            <Controller
              control={form.control}
              name="time"
              render={({ field }) => (
                <SlotPicker
                  serviceId={serviceId}
                  date={date}
                  value={field.value}
                  onChange={field.onChange}
                  excludeId={id}
                  refreshKey={refreshKey}
                />
              )}
            />
            <FieldError errors={[errors.time]} />
          </Field>
          <Button type="submit" variant="outline" className="h-10" disabled={isSubmitting}>
            {isSubmitting ? "Moviendo..." : "Mover cita"}
          </Button>
        </FieldGroup>
      </FormFieldset>
    </form>
  );
}
