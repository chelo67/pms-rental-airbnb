import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { getAuthContext } from "@/lib/auth/session";

export default async function ForgotPasswordPage() {
  const context = await getAuthContext();
  if (context) {
    redirect(context.activeMembership ? "/dashboard" : "/onboarding");
  }

  return (
    <AuthShell
      title="Recuperar contraseña"
      description="Ingresá tu email y te enviaremos un enlace seguro para elegir una nueva contraseña."
      footer={
        <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
          Volver a iniciar sesión
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthShell>
  );
}
