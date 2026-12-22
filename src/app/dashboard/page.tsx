import Link from "next/link";
import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOutAction } from "@/lib/auth/actions";
import { getAuthContext } from "@/lib/auth/session";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner (Propietario)",
  admin: "Admin",
  manager: "Manager",
  housekeeping: "Limpieza",
  maintenance: "Mantenimiento",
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

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card">
        <div className="mx-auto max-w-5xl px-6 py-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <Link
              href="/dashboard"
              className="font-display text-xl font-medium tracking-tight text-foreground"
            >
              {org.name}
            </Link>
            <p className="text-xs text-muted-foreground truncate">
              {profile?.email ?? user.email} · {roleLabel}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard/properties"
              className="text-sm font-medium text-foreground hover:opacity-80 transition-opacity"
            >
              Propiedades
            </Link>
            <Link
              href="/"
              className="text-sm text-muted-foreground hover:text-foreground transition-colors hidden sm:inline"
            >
              Ver sitio
            </Link>
            <form action={signOutAction}>
              <Button type="submit" variant="outline" size="sm">
                Cerrar sesión
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground">
            Panel de {org.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            Sesión iniciada como {profile?.full_name ?? user.email} con rol {roleLabel}.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-medium">Organización</CardTitle>
              <CardDescription>Datos registrados en tu espacio multi-tenant.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Nombre</span>
                <span className="font-medium text-foreground text-right">{org.name}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Identificador (slug)</span>
                <span className="font-mono text-xs text-foreground">{org.slug}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Moneda principal</span>
                <span className="font-medium text-foreground">{org.default_currency}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Zona horaria</span>
                <span className="font-medium text-foreground text-right">{org.timezone}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Estado</span>
                <span className="font-medium text-foreground capitalize">{org.status}</span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="font-display text-xl font-medium">Tu perfil y acceso</CardTitle>
              <CardDescription>Perfil creado automáticamente con Supabase Auth.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Nombre</span>
                <span className="font-medium text-foreground text-right">
                  {profile?.full_name ?? "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium text-foreground text-right">
                  {profile?.email ?? user.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Rol en la organización</span>
                <span className="font-medium text-foreground">{roleLabel}</span>
              </div>
              <div className="flex items-center justify-between gap-4">
                <span className="text-muted-foreground">Organizaciones activas</span>
                <span className="font-medium text-foreground">{context.memberships.length}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl font-medium">Propiedades y unidades</CardTitle>
            <CardDescription>
              Cargá tus propiedades, descripciones multilingües ES/EN/PT, unidades reservables,
              amenidades, reglas y fotografías.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild>
              <Link href="/dashboard/properties">Ir a propiedades</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
