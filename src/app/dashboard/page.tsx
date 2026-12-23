import {
  ArrowRight,
  Building2,
  CheckCircle2,
  DoorOpen,
  FileEdit,
  Globe,
  Plus,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthContext } from "@/lib/auth/session";
import { listOrganizationProperties } from "@/lib/properties/queries";
import { canManageProperties, getLocalizedText } from "@/lib/properties/validation";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner (Propietario)",
  admin: "Admin",
  manager: "Manager",
  housekeeping: "Limpieza",
  maintenance: "Mantenimiento",
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  published: {
    label: "Publicada",
    className: "border-[#0D9488]/25 bg-[#0D9488]/10 text-[#0B7D73]",
  },
  draft: {
    label: "Borrador",
    className: "border-[var(--pms-sky)]/25 bg-[var(--pms-sky)]/10 text-[var(--pms-sky)]",
  },
  archived: {
    label: "Archivada",
    className: "border-border bg-muted text-muted-foreground",
  },
};

export default async function DashboardPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/dashboard");
  }

  if (!context.activeMembership) {
    redirect("/onboarding");
  }

  const { activeMembership, profile, user } = context;
  const org = activeMembership.organization;
  const roleLabel = ROLE_LABELS[activeMembership.role] ?? activeMembership.role;
  const canEdit = canManageProperties(activeMembership.role);
  const properties = await listOrganizationProperties(org.id);

  const nonArchived = properties.filter((p) => p.status !== "archived");
  const publishedCount = nonArchived.filter((p) => p.status === "published").length;
  const draftCount = nonArchived.filter((p) => p.status === "draft").length;
  const totalUnits = nonArchived.reduce((acc, p) => acc + p.units_count, 0);
  const activeUnits = nonArchived.reduce((acc, p) => acc + p.active_units_count, 0);
  const publishedPct =
    nonArchived.length > 0 ? Math.round((publishedCount / nonArchived.length) * 100) : 0;

  const firstName = (profile?.full_name ?? user.email ?? "").split(" ")[0] || "Bienvenido";

  const kpis = [
    {
      label: "Propiedades",
      value: nonArchived.length,
      helper: `${properties.length} en total`,
      icon: Building2,
      badgeClass: "bg-[var(--primary)] text-white",
    },
    {
      label: "Unidades activas",
      value: activeUnits,
      helper: `${totalUnits} configuradas`,
      icon: DoorOpen,
      badgeClass: "bg-[var(--pms-navy)] text-white",
    },
    {
      label: "Publicadas",
      value: publishedCount,
      helper: `${publishedPct}% del portafolio`,
      icon: Globe,
      badgeClass: "bg-[var(--pms-coral)] text-white",
    },
    {
      label: "Borradores",
      value: draftCount,
      helper: "Listas para completar",
      icon: FileEdit,
      badgeClass: "bg-[var(--pms-sky)] text-white",
    },
  ];

  return (
    <DashboardShell
      orgName={org.name}
      userName={profile?.full_name ?? user.email ?? ""}
      userEmail={profile?.email ?? user.email ?? ""}
      roleLabel={roleLabel}
      canEdit={canEdit}
    >
      <div className="space-y-6">
        {/* Greeting Row */}
        <div className="flex flex-wrap items-end justify-between gap-4 pms-animate-in">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Hola, {firstName}
            </h1>
            <p className="text-sm text-muted-foreground">
              Resumen actual de tus propiedades, unidades y organización en {org.name}.
            </p>
          </div>

          {canEdit ? (
            <Button asChild className="gap-2 shadow-sm">
              <Link href="/dashboard/properties/new">
                <Plus className="h-4 w-4" aria-hidden="true" />
                Nueva propiedad
              </Link>
            </Button>
          ) : null}
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpis.map((kpi, idx) => {
            const Icon = kpi.icon;
            return (
              <div
                key={kpi.label}
                className={`rounded-2xl border border-border bg-card p-5 flex items-center gap-4 pms-card-lift pms-animate-in pms-stagger-${idx + 1}`}
              >
                <span
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full shadow-sm ${kpi.badgeClass}`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-muted-foreground">{kpi.label}</p>
                  <p className="text-2xl font-bold tracking-tight text-foreground leading-tight">
                    {kpi.value}
                  </p>
                  <p className="text-xs text-[var(--pms-emerald)] font-medium mt-0.5 truncate">
                    {kpi.helper}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Main Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Properties Overview */}
          <Card className="lg:col-span-2 rounded-2xl shadow-sm pms-animate-in pms-stagger-2">
            <CardHeader className="flex flex-row items-center justify-between gap-4 pb-4">
              <div>
                <CardTitle className="text-base font-bold">Propiedades recientes</CardTitle>
                <CardDescription>
                  Accesos rápidos a las propiedades registradas en tu organización.
                </CardDescription>
              </div>
              <Link
                href="/dashboard/properties"
                className="text-xs font-semibold text-[var(--primary)] hover:underline underline-offset-4 whitespace-nowrap"
              >
                Ver todas
              </Link>
            </CardHeader>
            <CardContent>
              {properties.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/40 p-8 text-center space-y-3">
                  <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
                    <Building2 className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-foreground">
                      Todavía no cargaste propiedades
                    </p>
                    <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                      Creá tu primera propiedad para cargar unidades, descripciones ES/EN/PT,
                      amenidades, reglas y fotografías.
                    </p>
                  </div>
                  {canEdit ? (
                    <Button asChild size="sm" className="gap-1.5">
                      <Link href="/dashboard/properties/new">
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Crear primera propiedad
                      </Link>
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {properties.slice(0, 5).map((property) => {
                    const statusMeta = STATUS_STYLES[property.status] ?? {
                      label: property.status,
                      className: "border-border bg-muted text-muted-foreground",
                    };
                    return (
                      <div
                        key={property.id}
                        className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--primary)]">
                            <Building2 className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-foreground truncate">
                              {getLocalizedText(property.name, property.default_language) ||
                                property.short_name}
                            </p>
                            <p className="text-xs text-muted-foreground truncate">
                              /p/{property.slug} · {property.active_units_count}/
                              {property.units_count} unidades activas
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`hidden sm:inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                          >
                            {statusMeta.label}
                          </span>
                          <Link
                            href={`/dashboard/properties/${property.id}`}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline underline-offset-4"
                          >
                            {canEdit ? "Gestionar" : "Ver"}
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Right Column: Portfolio Progress + Org Info */}
          <div className="space-y-5">
            <Card className="rounded-2xl shadow-sm pms-animate-in pms-stagger-3">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold">Estado de publicación</CardTitle>
                <CardDescription>Porcentaje de propiedades publicadas.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-end justify-between">
                  <span className="text-3xl font-bold tracking-tight text-foreground">
                    {publishedPct}%
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {publishedCount} de {nonArchived.length} publicadas
                  </span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-[var(--primary)] transition-all duration-500 ease-out"
                    style={{ width: `${publishedPct}%` }}
                  />
                </div>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <CheckCircle2
                    className="h-3.5 w-3.5 text-[var(--pms-emerald)] shrink-0"
                    aria-hidden="true"
                  />
                  <span>
                    {activeUnits} unidad(es) activa(s) listas para el calendario.
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-2xl shadow-sm pms-animate-in pms-stagger-4">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-bold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                  Organización
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground text-xs">Identificador</span>
                  <span className="font-mono text-xs font-medium text-foreground">{org.slug}</span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground text-xs">Moneda</span>
                  <span className="text-xs font-semibold text-foreground">
                    {org.default_currency}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground text-xs">Zona horaria</span>
                  <span className="text-xs font-medium text-foreground truncate text-right">
                    {org.timezone}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted-foreground text-xs">Tu rol</span>
                  <span className="text-xs font-semibold text-[var(--primary)]">{roleLabel}</span>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
