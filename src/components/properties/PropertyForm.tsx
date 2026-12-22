"use client";

import { useActionState, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActionState } from "@/lib/properties/actions";
import type { PropertyRecord } from "@/lib/properties/types";
import { localizedParagraphsToText, slugifyCode } from "@/lib/properties/validation";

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

      {/* Nombre y tagline multilingüe */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Título y subtítulo (ES / EN / PT)</h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="nameEs">Nombre (ES)</Label>
            <Input
              id="nameEs"
              name="nameEs"
              defaultValue={property?.name?.es ?? ""}
              placeholder="Loft Botánico – Palermo Soho"
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nameEn">Nombre (EN)</Label>
            <Input
              id="nameEn"
              name="nameEn"
              defaultValue={property?.name?.en ?? ""}
              placeholder="Botanical Loft – Palermo Soho"
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="namePt">Nombre (PT)</Label>
            <Input
              id="namePt"
              name="namePt"
              defaultValue={property?.name?.pt ?? ""}
              placeholder="Loft Botânico – Palermo Soho"
              disabled={disabled}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="taglineEs">Subtítulo (ES)</Label>
            <Input
              id="taglineEs"
              name="taglineEs"
              defaultValue={property?.tagline?.es ?? ""}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="taglineEn">Subtítulo (EN)</Label>
            <Input
              id="taglineEn"
              name="taglineEn"
              defaultValue={property?.tagline?.en ?? ""}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="taglinePt">Subtítulo (PT)</Label>
            <Input
              id="taglinePt"
              name="taglinePt"
              defaultValue={property?.tagline?.pt ?? ""}
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Descripciones multilingües */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Descripción del espacio (ES / EN / PT)</h3>
        <p className="text-xs text-muted-foreground">Separá los párrafos con una línea en blanco.</p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="descriptionSpaceEs">Espacio (ES)</Label>
            <Textarea
              id="descriptionSpaceEs"
              name="descriptionSpaceEs"
              rows={4}
              defaultValue={localizedParagraphsToText(property?.description_space, "es")}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="descriptionSpaceEn">Espacio (EN)</Label>
            <Textarea
              id="descriptionSpaceEn"
              name="descriptionSpaceEn"
              rows={4}
              defaultValue={localizedParagraphsToText(property?.description_space, "en")}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="descriptionSpacePt">Espacio (PT)</Label>
            <Textarea
              id="descriptionSpacePt"
              name="descriptionSpacePt"
              rows={4}
              defaultValue={localizedParagraphsToText(property?.description_space, "pt")}
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Descripción del barrio */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Descripción del barrio (ES / EN / PT)</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="descriptionNeighborhoodEs">Barrio (ES)</Label>
            <Textarea
              id="descriptionNeighborhoodEs"
              name="descriptionNeighborhoodEs"
              rows={3}
              defaultValue={localizedParagraphsToText(property?.description_neighborhood, "es")}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="descriptionNeighborhoodEn">Barrio (EN)</Label>
            <Textarea
              id="descriptionNeighborhoodEn"
              name="descriptionNeighborhoodEn"
              rows={3}
              defaultValue={localizedParagraphsToText(property?.description_neighborhood, "en")}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="descriptionNeighborhoodPt">Barrio (PT)</Label>
            <Textarea
              id="descriptionNeighborhoodPt"
              name="descriptionNeighborhoodPt"
              rows={3}
              defaultValue={localizedParagraphsToText(property?.description_neighborhood, "pt")}
              disabled={disabled}
            />
          </div>
        </div>
      </div>

      {/* Ubicación pública vs privada */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-medium">Ubicación y privacidad</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="locationLabelEs">Ubicación pública (ES)</Label>
            <Input
              id="locationLabelEs"
              name="locationLabelEs"
              defaultValue={property?.location_label?.es ?? ""}
              placeholder="Palermo Soho · Buenos Aires"
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="locationLabelEn">Ubicación pública (EN)</Label>
            <Input
              id="locationLabelEn"
              name="locationLabelEn"
              defaultValue={property?.location_label?.en ?? ""}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="locationLabelPt">Ubicación pública (PT)</Label>
            <Input
              id="locationLabelPt"
              name="locationLabelPt"
              defaultValue={property?.location_label?.pt ?? ""}
              disabled={disabled}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-2">
            <Label htmlFor="areaLabelEs">Zona / barrio (ES)</Label>
            <Input
              id="areaLabelEs"
              name="areaLabelEs"
              defaultValue={property?.area_label?.es ?? ""}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="areaLabelEn">Zona / barrio (EN)</Label>
            <Input
              id="areaLabelEn"
              name="areaLabelEn"
              defaultValue={property?.area_label?.en ?? ""}
              disabled={disabled}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="areaLabelPt">Zona / barrio (PT)</Label>
            <Input
              id="areaLabelPt"
              name="areaLabelPt"
              defaultValue={property?.area_label?.pt ?? ""}
              disabled={disabled}
            />
          </div>
        </div>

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
              ? "Guardando..."
              : mode === "create"
                ? "Crear propiedad"
                : "Guardar cambios"}
          </Button>
        </div>
      ) : null}
    </form>
  );
}
