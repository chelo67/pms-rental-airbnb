import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { getAuthContext } from "@/lib/auth/session";

export default async function ResetPasswordPage() {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?error=auth_callback_failed");
  }

  return (
    <AuthShell
      title="Nueva contraseña"
      description="Definí una nueva contraseña para proteger tu cuenta."
      footer={
        <Link
          href="/dashboard"
          className="font-medium text-foreground underline underline-offset-4"
        >
          Ir al panel
        </Link>
      }
    >
      <ResetPasswordForm />
    </AuthShell>
  );
}
