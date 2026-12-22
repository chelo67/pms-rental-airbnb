"use client";

import { useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { togglePropertyAmenityAction } from "@/lib/properties/actions";
import type { AmenityRecord, PropertyAmenityRecord } from "@/lib/properties/types";
import { getLocalizedText } from "@/lib/properties/validation";

interface AmenitiesSectionProps {
  propertyId: string;
  amenities: AmenityRecord[];
  assigned: PropertyAmenityRecord[];
  canEdit: boolean;
}

export function AmenitiesSection({
  propertyId,
  amenities,
  assigned,
  canEdit,
}: AmenitiesSectionProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const assignedSet = new Set(assigned.map((a) => a.amenity_id));

  const handleToggle = (amenityId: string, nextChecked: boolean) => {
    setError(null);
    startTransition(async () => {
      const res = await togglePropertyAmenityAction(propertyId, amenityId, nextChecked);
      if (res.status === "error" && res.message) {
        setError(res.message);
      }
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-medium">Amenidades</h2>
        <p className="text-sm text-muted-foreground">
          Seleccioná los servicios disponibles del catálogo global.
        </p>
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {amenities.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No hay amenidades cargadas en el catálogo global (`public.amenities`).
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {amenities.map((amenity) => {
            const isChecked = assignedSet.has(amenity.id);
            return (
              <label
                key={amenity.id}
                className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-sm cursor-pointer transition-colors ${
                  isChecked ? "border-primary/40 bg-primary/5" : "border-border bg-card"
                } ${!canEdit || isPending ? "opacity-70 cursor-not-allowed" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={isChecked}
                  disabled={!canEdit || isPending}
                  onChange={(e) => handleToggle(amenity.id, e.target.checked)}
                  className="h-4 w-4 accent-primary"
                />
                <div className="min-w-0">
                  <div className="font-medium text-foreground truncate">
                    {getLocalizedText(amenity.label, "es")}
                  </div>
                  <div className="text-xs text-muted-foreground">{amenity.category}</div>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
