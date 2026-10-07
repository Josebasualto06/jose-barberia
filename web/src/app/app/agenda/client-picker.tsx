"use client";

import { UserPlusIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { type ClientOption, searchClientsAction } from "./actions";

type Props = {
  selected: ClientOption | null;
  onSelect: (client: ClientOption | null) => void;
  onCreateNew: (name: string) => void;
};

/** Busca clientes mientras se escribe (con espera de 250 ms para no saturar el servidor). */
export function ClientPicker({ selected, onSelect, onCreateNew }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<ClientOption[]>([]);
  const latestRequest = useRef(0);

  useEffect(() => {
    const trimmed = query.trim();
    const requestId = ++latestRequest.current;
    if (trimmed.length < 2) return;
    const timer = setTimeout(() => {
      searchClientsAction(trimmed).then((found) => {
        if (requestId === latestRequest.current) setResults(found);
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{selected.fullName}</p>
          <p className="text-sm text-muted-foreground">{selected.phone}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Cambiar cliente" onClick={() => onSelect(null)}>
          <XIcon />
        </Button>
      </div>
    );
  }

  const visible = query.trim().length >= 2 ? results : [];
  return (
    <div className="flex flex-col gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por nombre o teléfono"
        aria-label="Buscar cliente"
        autoComplete="off"
        className="h-10"
      />
      {visible.length > 0 && (
        <ul className="divide-y rounded-lg border" role="listbox" aria-label="Clientes encontrados">
          {visible.map((client) => (
            <li key={client.id}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-muted/50"
                onClick={() => onSelect(client)}
              >
                <span className="font-medium">{client.fullName}</span>
                <span className="text-sm text-muted-foreground">{client.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button type="button" variant="outline" className="self-start" onClick={() => onCreateNew(query.trim())}>
        <UserPlusIcon /> Cliente nuevo{query.trim() ? `: ${query.trim()}` : ""}
      </Button>
    </div>
  );
}
