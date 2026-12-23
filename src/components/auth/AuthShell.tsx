import { ArrowLeft, Building2, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

const HIGHLIGHTS = [
  {
    icon: Building2,
    title: "Multi-propiedad y unidades",
    text: "Gestioná alojamientos, tarifas base, amenidades y fotos desde un solo lugar.",
  },
  {
    icon: ShieldCheck,
    title: "Aislamiento multi-tenant",
    text: "Cada organización opera con sus propios datos protegidos mediante RLS.",
  },
  {
    icon: KeyRound,
    title: "Control por roles",
    text: "Permisos claros para propietarios, administradores, managers y equipo operativo.",
  },
];

export function AuthShell({ title, description, children, footer }: AuthShellProps) {
  return (
    <div className="pms-theme min-h-screen bg-background text-foreground grid lg:grid-cols-[44%_56%]">
      {/* Brand Panel (Desktop) */}
      <aside className="relative hidden lg:flex flex-col justify-between overflow-hidden bg-[var(--pms-navy)] p-10 text-white">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -right-28 h-80 w-80 rounded-full bg-[var(--primary)]/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-32 -left-20 h-72 w-72 rounded-full bg-[var(--pms-sky)]/15 blur-3xl"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-3 group">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary)] text-white shadow-md transition-transform duration-200 group-hover:scale-105">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight">Loft Botánico</span>
              <span className="block text-xs text-white/65">PMS Suite</span>
            </div>
          </Link>
        </div>

        <div className="relative z-10 space-y-8 max-w-md pms-animate-in">
          <div className="space-y-3">
            <h2 className="text-3xl font-bold tracking-tight leading-tight text-white">
              Administrá tus alojamientos con claridad y control.
            </h2>
            <p className="text-sm text-white/75 leading-relaxed">
              Centralizá tu operación diaria en un panel rápido, ordenado y preparado para crecer
              con múltiples propiedades y unidades.
            </p>
          </div>

          <ul className="space-y-4">
            {HIGHLIGHTS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <li
                  key={item.title}
                  className={`flex items-start gap-3.5 pms-animate-in pms-stagger-${idx + 1}`}
                >
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-[#5CE1D3]">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="text-xs text-white/70 leading-relaxed">{item.text}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-white/55">
          <span>Panel del propietario</span>
          <span>ES · EN · PT</span>
        </div>
      </aside>

      {/* Form Panel */}
      <div className="flex flex-col min-h-screen">
        <header className="w-full px-6 py-5 sm:px-10 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5 lg:hidden">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--pms-navy)] text-[#5CE1D3]">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold tracking-tight text-foreground">
              Loft Botánico PMS
            </span>
          </Link>

          <Link
            href="/"
            className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver al inicio
          </Link>
        </header>

        <main className="flex-1 flex items-center justify-center px-6 pb-12 pt-2 sm:px-10">
          <div className="w-full max-w-md space-y-6 pms-animate-in">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {title}
              </h1>
              <p className="text-sm text-muted-foreground leading-relaxed">{description}</p>
            </div>

            <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 shadow-[0_10px_30px_-18px_oklch(0.235_0.056_250_/_0.18)]">
              {children}
            </div>

            {footer ? (
              <div className="text-center text-sm text-muted-foreground">{footer}</div>
            ) : null}
          </div>
        </main>
      </div>
    </div>
  );
}
