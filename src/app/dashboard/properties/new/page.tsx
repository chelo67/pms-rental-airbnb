import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { PropertyForm } from "@/components/properties/PropertyForm";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthContext } from "@/lib/auth/session";
import { createPropertyAction } from "@/lib/properties/actions";
import { canManageProperties } from "@/lib/properties/validation";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner (Propietario)",
  admin: "Admin",
  manager: "Manager",
  housekeeping: "Limpieza",
  maintenance: "Mantenimiento",
};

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

  const { activeMembership, profile, user } = context;
  const org = activeMembership.organization;
  const roleLabel = ROLE_LABELS[activeMembership.role] ?? activeMembership.role;

  return (
    <DashboardShell
      orgName={org.name}
      userName={profile?.full_name ?? user.email ?? ""}
      userEmail={profile?.email ?? user.email ?? ""}
      roleLabel={roleLabel}
      canEdit={true}
    >
      <div className="space-y-6">
        <div className="space-y-2 pms-animate-in">
          <Link
            href="/dashboard/properties"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Volver a propiedades
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Nueva propiedad
          </h1>
          <p className="text-sm text-muted-foreground">
            La propiedad se crea en estado borrador. Después vas a poder agregar unidades,
            amenidades, reglas y fotografías.
          </p>
        </div>

        <Card className="rounded-2xl shadow-sm pms-animate-in pms-stagger-1">
          <CardHeader>
            <CardTitle className="text-base font-bold">Datos iniciales</CardTitle>
            <CardDescription>
              Completá el nombre en al menos un idioma (ES, EN o PT).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <PropertyForm mode="create" action={createPropertyAction} canEdit={true} />
          </CardContent>
        </Card>
      </div>
    </DashboardShell>
  );
}
