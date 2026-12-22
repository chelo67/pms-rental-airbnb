"use client";

import { useActionState, useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createUnitAction,
  toggleUnitStatusAction,
  updateUnitAction,
  type ActionState,
} from "@/lib/properties/actions";
import type { UnitRecord } from "@/lib/properties/types";
import { getLocalizedText } from "@/lib/properties/validation";

const INITIAL_STATE: ActionState = { status: "idle" };

const UNIT_TYPE_LABELS: Record<string, string> = {
  entire_place: "Alojamiento entero",
  apartment: "Departamento",
  room: "Habitación",
  studio: "Estudio / Monoambiente",
  cabin: "Cabaña",
};

interface UnitsSectionProps {
  propertyId: string;
  units: UnitRecord[];
  defaultCurrency: string;
  canEdit: boolean;
}

export function UnitsSection({ propertyId, units, defaultCurrency, canEdit }: UnitsSectionProps) {
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(units.length === 0);
  const [isToggling, startToggle] = useTransition();
  const [toggleError, setToggleError] = useState<string | null>(null);

  const boundCreate = createUnitAction.bind(null, propertyId);
  const [createState, createFormAction, isCreating] = useActionState(boundCreate, INITIAL_STATE);

  const handleToggle = (unit: UnitRecord) => {
    setToggleError(null);
    const nextStatus = unit.status === "active" ? "inactive" : "active";
    startToggle(async () => {
      const res = await toggleUnitStatusAction(propertyId, unit.id, nextStatus);
      if (res.status === "error" && res.message) {
        setToggleError(res.message);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-medium">Unidades ({units.length})</h2>
          <p className="text-sm text-muted-foreground">
            Cada propiedad puede tener una o varias unidades reservables.
          </p>
        </div>
        {canEdit ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? "Ocultar formulario" : "Agregar unidad"}
          </Button>
        ) : null}
      </div>

      {toggleError ? (
        <Alert variant="destructive">
          <AlertDescription>{toggleError}</AlertDescription>
        </Alert>
      ) : null}

      {showCreate && canEdit ? (
        <form
          action={createFormAction}
          className="rounded-xl border border-border bg-muted/30 p-5 space-y-4"
        >
          <h3 className="font-medium text-sm">Nueva unidad</h3>
          {createState.status === "error" && createState.message ? (
            <Alert variant="destructive">
              <AlertDescription>{createState.message}</AlertDescription>
            </Alert>
          ) : null}
          {createState.status === "success" && createState.message ? (
            <Alert>
              <AlertDescription>{createState.message}</AlertDescription>
            </Alert>
          ) : null}

          <UnitFields defaultCurrency={defaultCurrency} disabled={isCreating} />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isCreating}>
              {isCreating ? "Creando..." : "Crear unidad"}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="space-y-3">
        {units.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Todavía no hay unidades cargadas en esta propiedad.
          </p>
        ) : (
          units.map((unit) => {
            const isEditing = editingUnitId === unit.id;
            return (
              <div key={unit.id} className="rounded-xl border border-border bg-card p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-foreground">
                        {getLocalizedText(unit.name, "es")}
                      </span>
                      <span className="text-xs font-mono text-muted-foreground">{unit.code}</span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full border ${
                          unit.status === "active"
                            ? "border-primary/30 text-primary bg-primary/5"
                            : "border-border text-muted-foreground bg-muted"
                        }`}
                      >
                        {unit.status === "active"
                          ? "Activa"
                          : unit.status === "inactive"
                            ? "Inactiva"
                            : "Archivada"}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {UNIT_TYPE_LABELS[unit.unit_type] ?? unit.unit_type} · Hasta {unit.max_guests}{" "}
                      huéspedes · {unit.bedrooms} dorm. · {unit.bathrooms} baños ·{" "}
                      {unit.currency} {unit.base_nightly_rate}/noche (mín. {unit.min_nights})
                    </p>
                  </div>

                  {canEdit && unit.status !== "archived" ? (
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingUnitId(isEditing ? null : unit.id)}
                      >
                        {isEditing ? "Cerrar" : "Editar"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isToggling}
                        onClick={() => handleToggle(unit)}
                      >
                        {unit.status === "active" ? "Desactivar" : "Activar"}
                      </Button>
                    </div>
                  ) : null}
                </div>

                {isEditing && canEdit ? (
                  <EditUnitInlineForm
                    propertyId={propertyId}
                    unit={unit}
                    defaultCurrency={defaultCurrency}
                  />
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function EditUnitInlineForm({
  propertyId,
  unit,
  defaultCurrency,
}: {
  propertyId: string;
  unit: UnitRecord;
  defaultCurrency: string;
}) {
  const boundUpdate = updateUnitAction.bind(null, propertyId, unit.id);
  const [state, formAction, isPending] = useActionState(boundUpdate, INITIAL_STATE);

  return (
    <form action={formAction} className="pt-4 border-t border-border space-y-4">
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

      <UnitFields unit={unit} defaultCurrency={defaultCurrency} disabled={isPending} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Guardando..." : "Guardar unidad"}
        </Button>
      </div>
    </form>
  );
}

function UnitFields({
  unit,
  defaultCurrency,
  disabled,
}: {
  unit?: UnitRecord;
  defaultCurrency: string;
  disabled: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="space-y-1.5">
          <Label>Nombre (ES)</Label>
          <Input
            name="nameEs"
            defaultValue={unit?.name?.es ?? ""}
            placeholder="Depto A"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Nombre (EN)</Label>
          <Input
            name="nameEn"
            defaultValue={unit?.name?.en ?? ""}
            placeholder="Apt A"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Nombre (PT)</Label>
          <Input
            name="namePt"
            defaultValue={unit?.name?.pt ?? ""}
            placeholder="Apto A"
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Código</Label>
          <Input
            name="code"
            defaultValue={unit?.code ?? ""}
            placeholder="depto-a"
            disabled={disabled}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="space-y-1.5">
          <Label>Tipo</Label>
          <select
            name="unitType"
            defaultValue={unit?.unit_type ?? "entire_place"}
            disabled={disabled}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            <option value="entire_place">Alojamiento entero</option>
            <option value="apartment">Departamento</option>
            <option value="room">Habitación</option>
            <option value="studio">Estudio</option>
            <option value="cabin">Cabaña</option>
          </select>
        </div>
        <div className="space-y-1.5">
          <Label>Huéspedes máx.</Label>
          <Input
            name="maxGuests"
            type="number"
            min={1}
            defaultValue={unit?.max_guests ?? 2}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Dormitorios</Label>
          <Input
            name="bedrooms"
            type="number"
            min={0}
            defaultValue={unit?.bedrooms ?? 1}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Baños</Label>
          <Input
            name="bathrooms"
            type="number"
            step="0.5"
            min={0}
            defaultValue={unit?.bathrooms ?? 1}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="space-y-1.5">
          <Label>Tarifa / noche</Label>
          <Input
            name="baseNightlyRate"
            type="number"
            step="0.01"
            min={0}
            defaultValue={unit?.base_nightly_rate ?? 0}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Limpieza</Label>
          <Input
            name="cleaningFee"
            type="number"
            step="0.01"
            min={0}
            defaultValue={unit?.cleaning_fee ?? 0}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Moneda</Label>
          <Input
            name="currency"
            defaultValue={unit?.currency ?? defaultCurrency}
            maxLength={3}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Noches mín.</Label>
          <Input
            name="minNights"
            type="number"
            min={1}
            defaultValue={unit?.min_nights ?? 1}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Noches máx.</Label>
          <Input
            name="maxNights"
            type="number"
            min={1}
            defaultValue={unit?.max_nights ?? ""}
            placeholder="Sin límite"
            disabled={disabled}
          />
        </div>
      </div>
    </div>
  );
}
