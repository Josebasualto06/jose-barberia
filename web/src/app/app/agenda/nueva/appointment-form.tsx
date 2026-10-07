"use client";

import { FormFieldset } from "@/components/form-fieldset";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import type { z } from "zod";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { handleActionResult } from "@/lib/forms";
import { formatCLP } from "@/lib/money";
import { type AppointmentInput, appointmentSchema } from "@/lib/validation/appointment";

import { type ClientOption, createAppointmentAction } from "../actions";
import { ClientPicker } from "../client-picker";
import { SlotPicker } from "../slot-picker";

type ServiceOption = { id: string; name: string; price: number; durationMinutes: number };

type Props = { services: ServiceOption[]; date: string; today: string; initialClient: ClientOption | null };

export function AppointmentForm({ services, date, today, initialClient }: Props) {
  const [client, setClient] = useState<ClientOption | null>(initialClient);
  const [newClient, setNewClient] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const form = useForm<AppointmentInput, unknown, z.output<typeof appointmentSchema>>({
    resolver: zodResolver(appointmentSchema),
    defaultValues: {
      clientId: initialClient?.id ?? "",
      newClientName: "",
      newClientPhone: "",
      serviceId: services.length === 1 ? (services[0]?.id ?? "") : "",
      date,
      time: "",
      notes: "",
      price: "",
    },
  });
  const { errors, isSubmitting } = form.formState;
  const [serviceId, selectedDate] = useWatch({ control: form.control, name: ["serviceId", "date"] });
  const service = services.find((option) => option.id === serviceId);

  const selectClient = (option: ClientOption | null) => {
    setClient(option);
    setNewClient(false);
    form.setValue("clientId", option?.id ?? "", { shouldValidate: Boolean(option) });
  };

  const onSubmit = form.handleSubmit(async () => {
    const result = await createAppointmentAction(form.getValues());
    if (result && !handleActionResult(result, form.setError)) {
      form.setValue("time", "");
      setRefreshKey((key) => key + 1);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FormFieldset className="flex flex-col gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Cliente</CardTitle>
          </CardHeader>
          <CardContent>
            {newClient ? (
              <FieldGroup>
                <Field data-invalid={Boolean(errors.newClientName)}>
                  <FieldLabel htmlFor="newClientName">Nombre</FieldLabel>
                  <Input id="newClientName" className="h-10" autoComplete="off" {...form.register("newClientName")} />
                  <FieldError errors={[errors.newClientName]} />
                </Field>
                <Field data-invalid={Boolean(errors.newClientPhone)}>
                  <FieldLabel htmlFor="newClientPhone">Teléfono (WhatsApp)</FieldLabel>
                  <Input
                    id="newClientPhone"
                    type="tel"
                    inputMode="tel"
                    placeholder="9 1234 5678"
                    className="h-10"
                    {...form.register("newClientPhone")}
                  />
                  {!errors.newClientPhone && (
                    <FieldDescription>Si el teléfono ya existe, se usa esa ficha.</FieldDescription>
                  )}
                  <FieldError errors={[errors.newClientPhone]} />
                </Field>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="self-start px-0"
                  onClick={() => setNewClient(false)}
                >
                  Buscar un cliente existente
                </Button>
              </FieldGroup>
            ) : (
              <>
                <ClientPicker
                  selected={client}
                  onSelect={selectClient}
                  onCreateNew={(name) => {
                    setNewClient(true);
                    form.setValue("clientId", "");
                    form.setValue("newClientName", name);
                  }}
                />
                <FieldError className="mt-2" errors={[errors.clientId]} />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Servicio y hora</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={Boolean(errors.serviceId)}>
                <FieldLabel htmlFor="serviceId">Servicio</FieldLabel>
                <NativeSelect
                  id="serviceId"
                  {...form.register("serviceId", { onChange: () => form.setValue("time", "") })}
                >
                  <option value="">Elige un servicio</option>
                  {services.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.name} · {formatCLP(option.price)} · {option.durationMinutes} min
                    </option>
                  ))}
                </NativeSelect>
                <FieldError errors={[errors.serviceId]} />
              </Field>
              <Field data-invalid={Boolean(errors.date)}>
                <FieldLabel htmlFor="date">Fecha</FieldLabel>
                <Input
                  id="date"
                  type="date"
                  min={today}
                  className="h-10"
                  {...form.register("date", { onChange: () => form.setValue("time", "") })}
                />
                <FieldError errors={[errors.date]} />
              </Field>
              <Field data-invalid={Boolean(errors.time)}>
                <FieldLabel>Hora</FieldLabel>
                <Controller
                  control={form.control}
                  name="time"
                  render={({ field }) => (
                    <SlotPicker
                      serviceId={serviceId}
                      date={selectedDate}
                      value={field.value}
                      onChange={field.onChange}
                      refreshKey={refreshKey}
                    />
                  )}
                />
                <FieldError errors={[errors.time]} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Detalles (opcional)</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={Boolean(errors.price)}>
                <FieldLabel htmlFor="price">Precio a cobrar</FieldLabel>
                <Input
                  id="price"
                  inputMode="numeric"
                  autoComplete="off"
                  className="h-10"
                  placeholder={service ? formatCLP(service.price) : "Precio del servicio"}
                  {...form.register("price")}
                />
                {!errors.price && <FieldDescription>Déjalo vacío para usar el precio del servicio.</FieldDescription>}
                <FieldError errors={[errors.price]} />
              </Field>
              <Field data-invalid={Boolean(errors.notes)}>
                <FieldLabel htmlFor="notes">Notas</FieldLabel>
                <Textarea id="notes" rows={2} {...form.register("notes")} />
                <FieldError errors={[errors.notes]} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <div className="sticky bottom-20 z-10 md:bottom-4">
          <Button type="submit" size="lg" className="h-11 w-full shadow-md" disabled={isSubmitting}>
            {isSubmitting ? "Agendando..." : "Agendar cita"}
          </Button>
        </div>
      </FormFieldset>
    </form>
  );
}
