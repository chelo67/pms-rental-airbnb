"use client";

import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOrganizationAction, type AuthActionState } from "@/lib/auth/actions";
import {
  DEFAULT_CURRENCIES,
  DEFAULT_TIMEZONES,
  slugifyOrganizationName,
} from "@/lib/auth/validation";

const INITIAL_STATE: AuthActionState = { status: "idle" };

interface OnboardingFormProps {
  defaultEmail: string;
}

export function OnboardingForm({ defaultEmail }: OnboardingFormProps) {
  const [state, formAction, isPending] = useActionState(createOrganizationAction, INITIAL_STATE);
  const [name, setName] = useState("");
  const [customSlug, setCustomSlug] = useState("");

  const previewSlug = customSlug
    ? slugifyOrganizationName(customSlug)
    : slugifyOrganizationName(name);

  return (
    <form action={formAction} className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <Label htmlFor="name">Nombre de la organización</Label>
        <Input
          id="name"
          name="name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Ej. Alojamientos Palermo"
          required
          minLength={2}
          disabled={isPending}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="slug">Identificador (slug)</Label>
        <Input
          id="slug"
          name="slug"
          type="text"
          value={customSlug}
          onChange={(e) => setCustomSlug(e.target.value)}
          placeholder={previewSlug || "alojamientos-palermo"}
          disabled={isPending}
        />
        <p className="text-xs text-muted-foreground">
          Se usará como identificador único:{" "}
          <span className="font-medium text-foreground">{previewSlug || "mi-organizacion"}</span>
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="defaultCurrency">Moneda principal</Label>
          <select
            id="defaultCurrency"
            name="defaultCurrency"
            defaultValue="USD"
            disabled={isPending}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {DEFAULT_CURRENCIES.map((currency) => (
              <option key={currency} value={currency}>
                {currency}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="timezone">Zona horaria</Label>
          <select
            id="timezone"
            name="timezone"
            defaultValue="America/Argentina/Buenos_Aires"
            disabled={isPending}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {DEFAULT_TIMEZONES.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="contactEmail">Email de contacto (opcional)</Label>
        <Input
          id="contactEmail"
          name="contactEmail"
          type="email"
          defaultValue={defaultEmail}
          placeholder="contacto@tuorganizacion.com"
          disabled={isPending}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="contactPhone">Teléfono de contacto (opcional)</Label>
        <Input
          id="contactPhone"
          name="contactPhone"
          type="tel"
          placeholder="+54 9 11 0000 0000"
          disabled={isPending}
        />
      </div>

      <Button type="submit" className="w-full" disabled={isPending}>
        {isPending ? "Creando organización..." : "Crear organización y continuar"}
      </Button>
    </form>
  );
}
