import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { OnboardingForm } from "@/components/auth/OnboardingForm";
import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import { getAuthContext } from "@/lib/auth/session";

export default async function OnboardingPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/onboarding");
  }

  if (context.activeMembership) {
    redirect("/dashboard");
  }

  const displayName = context.profile?.full_name || context.user.email || "";

  return (
    <AuthShell
      title="Creá tu organización"
      description={`Hola${displayName ? `, ${displayName}` : ""}. Configurá los datos básicos de tu organización para acceder al panel.`}
      footer={
        <form action={signOutAction}>
          <Button type="submit" variant="ghost" size="sm">
            Cerrar sesión
          </Button>
        </form>
      }
    >
      <OnboardingForm defaultEmail={context.profile?.email ?? context.user.email ?? ""} />
    </AuthShell>
  );
}
