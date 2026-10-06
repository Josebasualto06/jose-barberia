import type { Metadata } from "next";

import { Card, CardContent } from "@/components/ui/card";

import { PageHeader } from "../../page-header";
import { ClientForm } from "../client-form";

export const metadata: Metadata = { title: "Nuevo cliente · JB Barbería" };

export default function NewClientPage() {
  return (
    <>
      <PageHeader back={{ href: "/app/clientes", label: "Clientes" }} title="Nuevo cliente" />
      <Card>
        <CardContent>
          <ClientForm />
        </CardContent>
      </Card>
    </>
  );
}
