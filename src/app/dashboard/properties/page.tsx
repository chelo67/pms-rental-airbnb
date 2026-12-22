import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOutAction } from "@/lib/auth/actions";
import { getAuthContext } from "@/lib/auth/session";
import { listOrganizationProperties } from "@/lib/properties/queries";
import { canManageProperties, getLocalizedText } from "@/lib/properties/validation";

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  published: "Publicada",
  archived: "Archivada",
};

export default async function PropertiesPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/dashboard/properties");
  }
  if (!context.activeMembership) {
    redirect("/onboarding");
  }

  const org = context.activeMembership.organization;
  const canEdit = canManageProperties(context.activeMembership.role);
  const properties = await listOrganizationProperties(org.id);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 min-w-0">
            <Link
              href="/dashboard"
              className="font-display text-xl font-medium tracking-tight text-foreground truncate"
            >
              {org.name}
            </Link>
            <nav className="flex items-center gap-4 text-sm">
              <Link
                href="/dashboard"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                Panel
              </Link>
              <Link href="/dashboard/properties" className="font-medium text-foreground">
                Propiedades
              </Link>
            </nav>
          </div>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm">
              Cerrar sesión
            </Button>
          </form>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-medium tracking-tight">Propiedades</h1>
            <p className="text-sm text-muted-foreground">
              Administrá las propiedades, unidades, amenidades, reglas y fotografías de {org.name}.
            </p>
          </div>

          {canEdit ? (
            <Button asChild>
              <Link href="/dashboard/properties/new">Nueva propiedad</Link>
            </Button>
          ) : null}
        </div>

        {properties.length === 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-medium">
                Todavía no tenés propiedades
              </CardTitle>
              <CardDescription>
                Creá tu primera propiedad para cargar sus unidades, tarifas base, amenidades, reglas
                y fotografías.
              </CardDescription>
            </CardHeader>
            {canEdit ? (
              <CardContent>
                <Button asChild>
                  <Link href="/dashboard/properties/new">Crear primera propiedad</Link>
                </Button>
              </CardContent>
            ) : null}
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {properties.map((property) => (
              <Card key={property.id} className="flex flex-col justify-between">
                <CardHeader className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="font-display text-xl font-medium truncate">
                        {getLocalizedText(property.name, property.default_language) ||
                          property.short_name}
                      </CardTitle>
                      <CardDescription className="font-mono text-xs">
                        /p/{property.slug}
                      </CardDescription>
                    </div>
                    <span
                      className={`shrink-0 text-xs px-2.5 py-0.5 rounded-full border ${
                        property.status === "published"
                          ? "border-primary/30 text-primary bg-primary/5"
                          : "border-border text-muted-foreground bg-muted"
                      }`}
                    >
                      {STATUS_LABELS[property.status] ?? property.status}
                    </span>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-muted-foreground">
                    {getLocalizedText(property.location_label, property.default_language) ||
                      "Ubicación pública sin definir"}{" "}
                    · {property.active_units_count}/{property.units_count} unidades activas
                  </p>
                  <div className="flex justify-end">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/dashboard/properties/${property.id}`}>
                        {canEdit ? "Gestionar" : "Ver detalle"}
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
