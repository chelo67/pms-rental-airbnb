"use client";

import { AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { translateFieldsAction } from "@/lib/i18n/actions";
import type { TranslationStatus } from "@/lib/i18n/types";

interface LocalizedFieldGroupProps {
  baseName: string;
  label: string;
  context: string;
  multiline?: boolean;
  rows?: number;
  placeholderEs?: string;
  helperText?: string;
  defaultEs?: string;
  defaultEn?: string;
  defaultPt?: string;
  disabled?: boolean;
}

const STATUS_META: Record<
  TranslationStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pendiente",
    className: "border-border bg-muted text-muted-foreground",
  },
  translating: {
    label: "Traduciendo...",
    className: "border-[var(--pms-sky)]/30 bg-[var(--pms-sky)]/10 text-[var(--pms-sky)]",
  },
  translated: {
    label: "Traducido",
    className: "border-[#0D9488]/25 bg-[#0D9488]/10 text-[#0B7D73]",
  },
  error: {
    label: "Error",
    className: "border-destructive/30 bg-destructive/10 text-destructive",
  },
};

export function LocalizedFieldGroup({
  baseName,
  label,
  context,
  multiline = false,
  rows = 3,
  placeholderEs,
  helperText,
  defaultEs = "",
  defaultEn = "",
  defaultPt = "",
  disabled = false,
}: LocalizedFieldGroupProps) {
  const initialTranslated = defaultEn.trim().length > 0 && defaultPt.trim().length > 0;

  const [es, setEs] = useState(defaultEs);
  const [en, setEn] = useState(defaultEn);
  const [pt, setPt] = useState(defaultPt);
  const [lastTranslatedEs, setLastTranslatedEs] = useState(initialTranslated ? defaultEs.trim() : "");
  const [manualEdited, setManualEdited] = useState(false);
  const [status, setStatus] = useState<TranslationStatus>(
    initialTranslated ? "translated" : "pending",
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTranslations, setShowTranslations] = useState(initialTranslated);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);

  const esChangedSinceTranslation =
    lastTranslatedEs.length > 0 && es.trim() !== lastTranslatedEs;

  const runTranslation = async () => {
    const trimmedEs = es.trim();
    if (!trimmedEs) {
      setErrorMsg("Escribí primero el texto en español.");
      setStatus("error");
      return;
    }

    setConfirmOverwrite(false);
    setErrorMsg(null);
    setStatus("translating");
    setShowTranslations(true);

    const res = await translateFieldsAction({
      fields: [{ key: baseName, es: trimmedEs, context }],
    });

    if (res.status === "error") {
      setStatus("error");
      setErrorMsg(res.errorMessage ?? "No se pudo traducir este campo.");
      return;
    }

    const pair = res.translations[baseName];
    if (!pair) {
      setStatus("error");
      setErrorMsg("No se recibió una traducción válida.");
      return;
    }

    setEn(pair.en);
    setPt(pair.pt);
    setLastTranslatedEs(trimmedEs);
    setManualEdited(false);
    setStatus("translated");
  };

  const handleRegenerateClick = () => {
    if (disabled || status === "translating") return;

    if (manualEdited && (en.trim().length > 0 || pt.trim().length > 0)) {
      setConfirmOverwrite(true);
      return;
    }

    void runTranslation();
  };

  const statusMeta =
    esChangedSinceTranslation && status === "translated"
      ? {
          label: "Pendiente (ES editado)",
          className: "border-amber-500/30 bg-amber-500/10 text-amber-700",
        }
      : STATUS_META[status];

  return (
    <div className="rounded-xl border border-border bg-card/70 p-4 space-y-3">
      {/* Hidden fields sent to Server Action */}
      <input type="hidden" name={`${baseName}En`} value={en} />
      <input type="hidden" name={`${baseName}Pt`} value={pt} />
      <input type="hidden" name={`${baseName}Manual`} value={manualEdited ? "1" : "0"} />

      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Label htmlFor={`${baseName}Es`} className="font-semibold text-foreground">
            {label} <span className="text-xs font-normal text-muted-foreground">(ES)</span>
          </Label>
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.className}`}
          >
            {status === "translating" ? (
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : status === "error" ? (
              <AlertCircle className="h-3 w-3" aria-hidden="true" />
            ) : status === "translated" && !esChangedSinceTranslation ? (
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            ) : null}
            {statusMeta.label}
          </span>
          {manualEdited ? (
            <span className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              Editado manualmente
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || status === "translating" || es.trim().length === 0}
            onClick={handleRegenerateClick}
            className="h-7 gap-1.5 text-xs px-2.5"
          >
            {status === "translated" || esChangedSinceTranslation ? (
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Sparkles className="h-3 w-3" aria-hidden="true" />
            )}
            {status === "translated" || esChangedSinceTranslation
              ? "Regenerar EN/PT"
              : "Traducir EN/PT"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowTranslations((prev) => !prev)}
            className="h-7 gap-1 text-xs px-2 text-muted-foreground"
          >
            EN/PT
            {showTranslations ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {/* Primary Spanish input */}
      <div className="space-y-1">
        {multiline ? (
          <Textarea
            id={`${baseName}Es`}
            name={`${baseName}Es`}
            rows={rows}
            value={es}
            onChange={(e) => {
              setEs(e.target.value);
              if (status === "error") setErrorMsg(null);
            }}
            placeholder={placeholderEs}
            disabled={disabled}
          />
        ) : (
          <Input
            id={`${baseName}Es`}
            name={`${baseName}Es`}
            value={es}
            onChange={(e) => {
              setEs(e.target.value);
              if (status === "error") setErrorMsg(null);
            }}
            placeholder={placeholderEs}
            disabled={disabled}
          />
        )}
        {helperText ? <p className="text-xs text-muted-foreground">{helperText}</p> : null}
      </div>

      {/* Error feedback */}
      {errorMsg ? (
        <p className="text-xs text-destructive bg-destructive/5 border border-destructive/20 rounded-lg px-3 py-2">
          {errorMsg}
        </p>
      ) : null}

      {/* Manual overwrite confirmation */}
      {confirmOverwrite ? (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-900 font-medium">
            Editaste las traducciones manualmente. ¿Confirmás sobrescribir EN y PT con la IA?
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmOverwrite(false)}
              className="h-7 text-xs px-2.5 bg-background"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => void runTranslation()}
              className="h-7 text-xs px-2.5"
            >
              Sobrescribir
            </Button>
          </div>
        </div>
      ) : null}

      {/* EN / PT editable preview */}
      {showTranslations ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-border">
          <div className="space-y-1.5">
            <Label htmlFor={`${baseName}EnPreview`} className="text-xs text-muted-foreground">
              English (EN)
            </Label>
            {multiline ? (
              <Textarea
                id={`${baseName}EnPreview`}
                rows={rows}
                value={en}
                onChange={(e) => {
                  setEn(e.target.value);
                  setManualEdited(true);
                }}
                placeholder="Se generará automáticamente al guardar o traducir"
                disabled={disabled || status === "translating"}
                className="text-sm bg-muted/30"
              />
            ) : (
              <Input
                id={`${baseName}EnPreview`}
                value={en}
                onChange={(e) => {
                  setEn(e.target.value);
                  setManualEdited(true);
                }}
                placeholder="Se generará automáticamente al guardar o traducir"
                disabled={disabled || status === "translating"}
                className="text-sm bg-muted/30"
              />
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor={`${baseName}PtPreview`} className="text-xs text-muted-foreground">
              Português (PT)
            </Label>
            {multiline ? (
              <Textarea
                id={`${baseName}PtPreview`}
                rows={rows}
                value={pt}
                onChange={(e) => {
                  setPt(e.target.value);
                  setManualEdited(true);
                }}
                placeholder="Se generará automáticamente al guardar o traducir"
                disabled={disabled || status === "translating"}
                className="text-sm bg-muted/30"
              />
            ) : (
              <Input
                id={`${baseName}PtPreview`}
                value={pt}
                onChange={(e) => {
                  setPt(e.target.value);
                  setManualEdited(true);
                }}
                placeholder="Se generará automáticamente al guardar o traducir"
                disabled={disabled || status === "translating"}
                className="text-sm bg-muted/30"
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
