"use client";

import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  deletePropertyMediaAction,
  registerPropertyMediaAction,
  setCoverMediaAction,
  swapMediaOrderAction,
} from "@/lib/properties/actions";
import type { PropertyMediaRecord } from "@/lib/properties/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

interface MediaSectionProps {
  organizationId: string;
  propertyId: string;
  media: PropertyMediaRecord[];
  canEdit: boolean;
}

export function MediaSection({ organizationId, propertyId, media, canEdit }: MediaSectionProps) {
  const [uploading, setUploading] = useState(false);
  const [altTextEs, setAltTextEs] = useState("");
  const [isCover, setIsCover] = useState(media.length === 0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setSuccess(null);

    if (!file.type.startsWith("image/")) {
      setError("Solo se permiten archivos de imagen.");
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError("La imagen no puede superar los 10 MB.");
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const fileId = crypto.randomUUID();
      const storagePath = `${organizationId}/${propertyId}/${fileId}.${ext}`;

      const supabase = createSupabaseBrowserClient();
      const { error: uploadError } = await supabase.storage
        .from("property-media")
        .upload(storagePath, file, {
          cacheControl: "3600",
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) {
        setError(
          `No se pudo subir la imagen a Storage ("property-media"): ${uploadError.message}. Verificá que el bucket y sus políticas estén creados en Supabase.`,
        );
        return;
      }

      const res = await registerPropertyMediaAction(
        propertyId,
        storagePath,
        altTextEs,
        undefined,
        undefined,
        isCover,
      );

      if (res.status === "error") {
        await supabase.storage.from("property-media").remove([storagePath]);
        setError(res.message ?? "No se pudo registrar la fotografía.");
      } else {
        setAltTextEs("");
        setIsCover(false);
        setSuccess("Fotografía subida correctamente.");
      }
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    const currentItem = media[index];
    const swapItem = media[target];
    if (!currentItem || !swapItem) return;

    setError(null);
    startTransition(async () => {
      const res = await swapMediaOrderAction(
        propertyId,
        currentItem.id,
        currentItem.sort_order,
        swapItem.id,
        swapItem.sort_order,
      );
      if (res.status === "error" && res.message) {
        setError(res.message);
      }
    });
  };

  const handleSetCover = (mediaId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await setCoverMediaAction(propertyId, mediaId);
      if (res.status === "error" && res.message) {
        setError(res.message);
      }
    });
  };

  const handleDelete = (mediaId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await deletePropertyMediaAction(propertyId, mediaId);
      if (res.status === "error" && res.message) {
        setError(res.message);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-medium">Fotografías ({media.length})</h2>
        <p className="text-sm text-muted-foreground">
          Almacenadas en Supabase Storage (`property-media`) aisladas por organización.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {success ? (
        <Alert>
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      ) : null}

      {canEdit ? (
        <div className="rounded-xl border border-border bg-muted/30 p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
            <div className="space-y-1.5">
              <Label htmlFor="altTextEs">Texto alternativo (ES, opcional)</Label>
              <Input
                id="altTextEs"
                value={altTextEs}
                onChange={(e) => setAltTextEs(e.target.value)}
                placeholder="Living luminoso con balcón"
                disabled={uploading}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="photoUpload">Subir imagen (JPG, PNG, WebP · máx. 10 MB)</Label>
              <Input
                id="photoUpload"
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                disabled={uploading}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={isCover}
              onChange={(e) => setIsCover(e.target.checked)}
              disabled={uploading}
              className="h-4 w-4 accent-primary"
            />
            Marcar como foto de portada
          </label>
          {uploading ? <p className="text-xs text-muted-foreground">Subiendo imagen...</p> : null}
        </div>
      ) : null}

      {media.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay fotografías cargadas todavía.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {media.map((item, idx) => (
            <div
              key={item.id}
              className="rounded-xl border border-border bg-card overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-muted relative">
                {item.public_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.public_url}
                    alt={item.alt_text?.es ?? "Fotografía del alojamiento"}
                    className="w-full h-full object-cover"
                  />
                ) : null}
                {item.is_cover ? (
                  <span className="absolute top-2 left-2 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">
                    Portada
                  </span>
                ) : null}
              </div>

              <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                <p className="text-xs text-muted-foreground truncate">
                  {item.alt_text?.es || item.storage_path.split("/").pop()}
                </p>
                {canEdit ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!item.is_cover && item.media_type === "image" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isPending}
                        onClick={() => handleSetCover(item.id)}
                      >
                        Portada
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending || idx === 0}
                      onClick={() => handleMove(idx, -1)}
                    >
                      ↑
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending || idx === media.length - 1}
                      onClick={() => handleMove(idx, 1)}
                    >
                      ↓
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => handleDelete(item.id)}
                      className="text-destructive hover:text-destructive ml-auto"
                    >
                      Eliminar
                    </Button>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
