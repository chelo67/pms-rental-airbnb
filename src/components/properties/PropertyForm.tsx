"use client";

import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/lib/properties/actions";
import type { PropertyRecord } from "@/lib/properties/types";
import { localizedParagraphsToText, slugifyCode } from "@/lib/properties/validation";

import { LocalizedFieldGroup } from "./LocalizedFieldGroup";

const INITIAL_STATE: ActionState = { status: "idle" };

interface PropertyFormProps {
  mode: "create" | "edit";
  property?: PropertyRecord;
  action: (prevState: ActionState, formData: FormData) => Promise<ActionState>;
  canEdit: boolean;
}

export function PropertyForm({ mode, property, action, canEdit }: PropertyFormProps) {
  const [state, formAction, isPending] = useActionState(action, INITIAL_STATE);
  const [shortName, setShortName] = useState(property?.short_name ?? "");
  const [slug, setSlug] = useState(property?.slug ?? "");

  const disabled = isPending || !canEdit;
  const previewSlug = slug ? slugifyCode(slug) : slugifyCode(shortName);

  return (
    <form action={formAction} className="space-y-8">
      {state.status === "error" && state.message ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      {state.status === "success" && state.message ? (
        <Alert>
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      {/* Datos generales */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Información general</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="shortName">Nombre interno corto</Label>
            <Input
              id="shortName"
              name="shortName"
              value={shortName}
              onChange={(e) => setShortName(e.target.value)}
              placeholder="Ej. Loft Botánico"
              required
              disabled={disabled}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="slug">Slug público (`/p/[slug]`)</Label>
            <Input
              id="slug"
              name="slug"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder={previewSlug || "loft-botanico"}
              disabled={disabled}
            />
            <p className="text-xs text-muted-foreground">
              URL pública: <span className="font-mono">/p/{previewSlug || "mi-propiedad"}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="defaultLanguage">Idioma principal</Label>
            <select
              id="defaultLanguage"
              name="defaultLanguage"
              defaultValue={property?.default_language ?? "es"}
              disabled={disabled}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            >
              <option value="es">Español (ES)</option>
              <option value="en">English (EN)</option>
              <option value="pt">Português (PT)</option>
            </select>
          </div>

          {mode === "edit" && property?.status !== "archived" ? (
            <div className="space-y-2">
              <Label htmlFor="status">Estado de publicación</Label>
              <select
                id="status"
                name="status"
                defaultValue={property?.status ?? "draft"}
                disabled={disabled}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="draft">Borrador</option>
                <option value="published">Publicada</option>
              </select>
            </div>
          ) : null}

          <div className="space-y-2">
            <Label htmlFor="checkInFrom">Check-in desde</Label>
            <Input
              id="checkInFrom"
              name="checkInFrom"
              type="time"
              defaultValue={(property?.check_in_from ?? "15:00").slice(0, 5)}
              required
              disabled={disabled}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="checkOutUntil">Check-out hasta</Label>
            <Input
              id="checkOutUntil"
              name="checkOutUntil"
              type="time"
              defaultValue={(property?.check_out_until ?? "11:00").slice(0, 5)}
              required
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Contenido multilingüe con traducción automática IA */}
      <div className="space-y-4">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-medium">Contenido multilingüe</h3>
          <p className="text-xs text-muted-foreground">
            Escribí únicamente en español. Al guardar (o al pulsar Traducir EN/PT), la IA genera
            inglés y portugués automáticamente. Podés revisar y corregir cada traducción cuando
            quieras.
          </p>
        </div>

        <LocalizedFieldGroup
          baseName="name"
          label="Nombre de la propiedad"
          context="property title"
          placeholderEs="Loft Botánico – Palermo Soho"
          defaultEs={property?.name?.es ?? ""}
          defaultEn={property?.name?.en ?? ""}
          defaultPt={property?.name?.pt ?? ""}
          disabled={disabled}
        />

        <LocalizedFieldGroup
          baseName="tagline"
          label="Subtítulo comercial"
          context="short commercial tagline for tourist rental"
          placeholderEs="Dos ambientes luminosos con balcón, a pasos de Plaza Serrano."
          defaultEs={property?.tagline?.es ?? ""}
          defaultEn={property?.tagline?.en ?? ""}
          defaultPt={property?.tagline?.pt ?? ""}
          disabled={disabled}
        />

        <LocalizedFieldGroup
          baseName="descriptionSpace"
          label="Descripción del espacio"
          context="accommodation space description"
          multiline
          rows={4}
          helperText="Separá los párrafos con una línea en blanco."
          placeholderEs="Un loft cálido y silencioso con ventanales al pulmón verde..."
          defaultEs={localizedParagraphsToText(property?.description_space, "es")}
          defaultEn={localizedParagraphsToText(property?.description_space, "en")}
          defaultPt={localizedParagraphsToText(property?.description_space, "pt")}
          disabled={disabled}
        />

        <LocalizedFieldGroup
          baseName="descriptionNeighborhood"
          label="Descripción del barrio"
          context="neighborhood description"
          multiline
          rows={3}
          helperText="Separá los párrafos con una línea en blanco."
          placeholderEs="Palermo Soho combina cafés de especialidad, galerías y parques..."
          defaultEs={localizedParagraphsToText(property?.description_neighborhood, "es")}
          defaultEn={localizedParagraphsToText(property?.description_neighborhood, "en")}
          defaultPt={localizedParagraphsToText(property?.description_neighborhood, "pt")}
          disabled={disabled}
        />
      </div>

      {/* Ubicación pública vs privada */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Ubicación y privacidad</h3>

        <LocalizedFieldGroup
          baseName="locationLabel"
          label="Ubicación pública"
          context="short public location label, keep proper nouns intact"
          placeholderEs="Palermo Soho · Buenos Aires, Argentina"
          defaultEs={property?.location_label?.es ?? ""}
          defaultEn={property?.location_label?.en ?? ""}
          defaultPt={property?.location_label?.pt ?? ""}
          disabled={disabled}
        />

        <LocalizedFieldGroup
          baseName="areaLabel"
          label="Zona / barrio"
          context="short neighborhood or area label, keep proper nouns intact"
          placeholderEs="Palermo Soho"
          defaultEs={property?.area_label?.es ?? ""}
          defaultEn={property?.area_label?.en ?? ""}
          defaultPt={property?.area_label?.pt ?? ""}
          disabled={disabled}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="addressPrivate">Dirección exacta (privada)</Label>
            <Input
              id="addressPrivate"
              name="addressPrivate"
              defaultValue={property?.address_private ?? ""}
              placeholder="Solo visible para el equipo y reservas confirmadas"
              disabled={disabled}
            />
            <p className="text-xs text-muted-foreground">
              Nunca se expone en la landing pública ni a usuarios anónimos.
            </p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="mapEmbedUrl">URL embebida de mapa (opcional)</Label>
            <Input
              id="mapEmbedUrl"
              name="mapEmbedUrl"
              defaultValue={property?.map_embed_url ?? ""}
              placeholder="https://www.google.com/maps/embed?..."
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Contacto */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Contacto</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="whatsappNumber">WhatsApp (opcional)</Label>
            <Input
              id="whatsappNumber"
              name="whatsappNumber"
              defaultValue={property?.whatsapp_number ?? ""}
              placeholder="+5491100000000"
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="instagramHandle">Instagram (opcional)</Label>
            <Input
              id="instagramHandle"
              name="instagramHandle"
              defaultValue={property?.instagram_handle ?? ""}
              placeholder="@loftbotanico"
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {canEdit ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={disabled}>
            {isPending
              ? "Guardando y traduciendo..."
              : mode === "create"
                ? "Crear propiedad"
                : "Guardar cambios"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
