import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { RegisterForm } from "@/components/auth/RegisterForm";
import { getAuthContext } from "@/lib/auth/session";

export default async function RegisterPage() {
  const context = await getAuthContext();
  if (context) {
    redirect(context.activeMembership ? "/dashboard" : "/onboarding");
  }

  return (
    <AuthShell
      title="Crear cuenta"
      description="Registrate para configurar tu organización y empezar a administrar tus propiedades."
      footer={
        <>
          ¿Ya tenés una cuenta?{" "}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Iniciar sesión
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthShell>
  );
}
