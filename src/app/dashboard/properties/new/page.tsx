import Link from "next/link";
import { redirect } from "next/navigation";

import { PropertyForm } from "@/components/properties/PropertyForm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signOutAction } from "@/lib/auth/actions";
import { getAuthContext } from "@/lib/auth/session";
import { createPropertyAction } from "@/lib/properties/actions";
import { canManageProperties } from "@/lib/properties/validation";

export default async function NewPropertyPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/dashboard/properties/new");
  }
  if (!context.activeMembership) {
    redirect("/onboarding");
  }
  if (!canManageProperties(context.activeMembership.role)) {
    redirect("/dashboard/properties");
  }

  const org = context.activeMembership.organization;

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
                href="/dashboard/properties"
                className="text-muted-foreground hover:text-foreground transition-colors"
              >
                ← Propiedades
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

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-6">
        <div className="space-y-1">
          <h1 className="font-display text-3xl font-medium tracking-tight">Nueva propiedad</h1>
          <p className="text-sm text-muted-foreground">
            La propiedad se crea en estado borrador. Después vas a poder agregar unidades,
            amenidades, reglas y fotografías.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="font-display text-xl font-medium">Datos iniciales</CardTitle>
            <CardDescription>
              Completá el nombre en al menos un idioma (ES, EN o PT).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PropertyForm mode="create" action={createPropertyAction} canEdit={true} />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
