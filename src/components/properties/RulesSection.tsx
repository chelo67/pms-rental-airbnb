"use client";

import { useActionState, useState, useTransition } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createPropertyRuleAction,
  deletePropertyRuleAction,
  type ActionState,
} from "@/lib/properties/actions";
import type { PropertyRuleRecord } from "@/lib/properties/types";
import { getLocalizedText } from "@/lib/properties/validation";

const INITIAL_STATE: ActionState = { status: "idle" };

interface RulesSectionProps {
  propertyId: string;
  rules: PropertyRuleRecord[];
  canEdit: boolean;
}

export function RulesSection({ propertyId, rules, canEdit }: RulesSectionProps) {
  const boundCreate = createPropertyRuleAction.bind(null, propertyId);
  const [state, formAction, isPending] = useActionState(boundCreate, INITIAL_STATE);
  const [isDeleting, startDelete] = useTransition();
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleDelete = (ruleId: string) => {
    setDeleteError(null);
    startDelete(async () => {
      const res = await deletePropertyRuleAction(propertyId, ruleId);
      if (res.status === "error" && res.message) {
        setDeleteError(res.message);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-medium">Reglas de la propiedad ({rules.length})</h2>
        <p className="text-sm text-muted-foreground">
          Cargá normas de check-in, mascotas, fumar o convivencia en ES/EN/PT.
        </p>
      </div>

      {deleteError ? (
        <Alert variant="destructive">
          <AlertDescription>{deleteError}</AlertDescription>
        </Alert>
      ) : null}

      {canEdit ? (
        <form
          action={formAction}
          className="rounded-xl border border-border bg-muted/30 p-5 space-y-4"
        >
          <h3 className="font-medium text-sm">Agregar regla</h3>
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

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Icono / categoría</Label>
              <select
                name="iconKey"
                defaultValue="info"
                disabled={isPending}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="checkin">Check-in</option>
                <option value="checkout">Check-out</option>
                <option value="smoking">No fumar</option>
                <option value="parties">Fiestas</option>
                <option value="pets">Mascotas</option>
                <option value="info">General</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Orden</Label>
              <Input name="sortOrder" type="number" min={0} defaultValue={rules.length} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Título (ES)</Label>
              <Input name="titleEs" placeholder="No fumar" disabled={isPending} />
            </div>
            <div className="space-y-1.5">
              <Label>Título (EN)</Label>
              <Input name="titleEn" placeholder="No smoking" disabled={isPending} />
            </div>
            <div className="space-y-1.5">
              <Label>Título (PT)</Label>
              <Input name="titlePt" placeholder="Proibido fumar" disabled={isPending} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Detalle (ES)</Label>
              <Input
                name="detailEs"
                placeholder="No está permitido fumar dentro del alojamiento."
                disabled={isPending}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Detalle (EN)</Label>
              <Input name="detailEn" disabled={isPending} />
            </div>
            <div className="space-y-1.5">
              <Label>Detalle (PT)</Label>
              <Input name="detailPt" disabled={isPending} />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={isPending}>
              {isPending ? "Agregando..." : "Agregar regla"}
            </Button>
          </div>
        </form>
      ) : null}

      <div className="space-y-3">
        {rules.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hay reglas configuradas todavía.</p>
        ) : (
          rules.map((rule) => (
            <div
              key={rule.id}
              className="rounded-lg border border-border bg-card p-4 flex items-start justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="text-sm font-medium text-foreground">
                  {getLocalizedText(rule.title, "es")}{" "}
                  <span className="text-xs font-normal text-muted-foreground">
                    ({rule.icon_key})
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {getLocalizedText(rule.detail, "es")}
                </p>
              </div>
              {canEdit ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isDeleting}
                  onClick={() => handleDelete(rule.id)}
                >
                  Eliminar
                </Button>
              ) : null}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
