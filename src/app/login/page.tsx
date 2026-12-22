import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";
import { getAuthContext } from "@/lib/auth/session";

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const context = await getAuthContext();
  if (context) {
    redirect(context.activeMembership ? "/dashboard" : "/onboarding");
  }

  const params = await searchParams;

  return (
    <AuthShell
      title="Iniciar sesión"
      description="Ingresá a tu panel para gestionar alojamientos, reservas y tu equipo."
      footer={
        <>
          ¿Todavía no tenés cuenta?{" "}
          <Link
            href="/register"
            className="font-medium text-foreground underline underline-offset-4"
          >
            Creá tu cuenta
          </Link>
        </>
      }
    >
      <LoginForm nextPath={params.next} callbackError={params.error} />
    </AuthShell>
  );
}
