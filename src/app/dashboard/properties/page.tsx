import { ArrowRight, Building2, DoorOpen, MapPin, Plus } from "lucide-react";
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

export default async function PropertiesPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/dashboard/properties");
  }
  if (!context.activeMembership) {
    redirect("/onboarding");
  }

  const { activeMembership, profile, user } = context;
  const org = activeMembership.organization;
  const roleLabel = ROLE_LABELS[activeMembership.role] ?? activeMembership.role;
  const canEdit = canManageProperties(activeMembership.role);
  const properties = await listOrganizationProperties(org.id);

  return (
    <DashboardShell
      orgName={org.name}
      userName={profile?.full_name ?? user.email ?? ""}
      userEmail={profile?.email ?? user.email ?? ""}
      roleLabel={roleLabel}
      canEdit={canEdit}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4 pms-animate-in">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Propiedades
            </h1>
            <p className="text-sm text-muted-foreground">
              Administrá las propiedades, unidades, amenidades, reglas y fotografías de {org.name}.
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

        {properties.length === 0 ? (
          <Card className="rounded-2xl shadow-sm pms-animate-in pms-stagger-1">
            <CardHeader className="text-center items-center py-10">
              <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[var(--primary)]">
                <Building2 className="h-6 w-6" aria-hidden="true" />
              </span>
              <CardTitle className="text-lg font-bold">Todavía no tenés propiedades</CardTitle>
              <CardDescription className="max-w-md">
                Creá tu primera propiedad para cargar sus unidades, tarifas base, amenidades, reglas
                y fotografías.
              </CardDescription>
              {canEdit ? (
                <div className="pt-4">
                  <Button asChild className="gap-2">
                    <Link href="/dashboard/properties/new">
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Crear primera propiedad
                    </Link>
                  </Button>
                </div>
              ) : null}
            </CardHeader>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {properties.map((property, idx) => {
              const statusMeta = STATUS_STYLES[property.status] ?? {
                label: property.status,
                className: "border-border bg-muted text-muted-foreground",
              };
              const staggerClass = `pms-stagger-${Math.min((idx % 4) + 1, 4)}`;
              return (
                <Card
                  key={property.id}
                  className={`rounded-2xl flex flex-col justify-between pms-card-lift pms-animate-in ${staggerClass}`}
                >
                  <CardHeader className="space-y-3 pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--primary)]">
                          <Building2 className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <CardTitle className="text-base font-bold truncate">
                            {getLocalizedText(property.name, property.default_language) ||
                              property.short_name}
                          </CardTitle>
                          <CardDescription className="font-mono text-xs truncate">
                            /p/{property.slug}
                          </CardDescription>
                        </div>
                      </div>
                      <span
                        className={`shrink-0 inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        {getLocalizedText(property.location_label, property.default_language) ||
                          "Ubicación sin definir"}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <DoorOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        {property.active_units_count}/{property.units_count} unidades activas
                      </span>
                    </div>
                    <div className="flex justify-end pt-1 border-t border-border">
                      <Button asChild variant="ghost" size="sm" className="gap-1.5 text-[var(--primary)] hover:text-[var(--primary)] hover:bg-[var(--accent)]">
                        <Link href={`/dashboard/properties/${property.id}`}>
                          {canEdit ? "Gestionar" : "Ver detalle"}
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
