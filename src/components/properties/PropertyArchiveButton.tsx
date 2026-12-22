"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { archivePropertyAction, restorePropertyAction } from "@/lib/properties/actions";
import type { PropertyStatus } from "@/lib/properties/types";

interface PropertyArchiveButtonProps {
  propertyId: string;
  status: PropertyStatus;
  canEdit: boolean;
}

export function PropertyArchiveButton({
  propertyId,
  status,
  canEdit,
}: PropertyArchiveButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!canEdit) return null;

  const isArchived = status === "archived";

  const handleClick = () => {
    setError(null);
    startTransition(async () => {
      const res = isArchived
        ? await restorePropertyAction(propertyId)
        : await archivePropertyAction(propertyId);
      if (res.status === "error" && res.message) {
        setError(res.message);
      }
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant={isArchived ? "outline" : "destructive"}
        size="sm"
        disabled={isPending}
        onClick={handleClick}
      >
        {isPending
          ? "Procesando..."
          : isArchived
            ? "Restaurar (borrador)"
            : "Desactivar propiedad"}
      </Button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
