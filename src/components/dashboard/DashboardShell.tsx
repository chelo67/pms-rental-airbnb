"use client";

import {
  Building2,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { signOutAction } from "@/lib/auth/actions";
import { cn } from "@/lib/utils";

interface DashboardShellProps {
  orgName: string;
  userName: string;
  userEmail: string;
  roleLabel: string;
  canEdit: boolean;
  children: ReactNode;
}

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function DashboardShell({
  orgName,
  userName,
  userEmail,
  roleLabel,
  canEdit,
  children,
}: DashboardShellProps) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const initials = getInitials(userName, userEmail);

  const isDashboard = pathname === "/dashboard";
  const isProperties =
    pathname === "/dashboard/properties" ||
    (pathname.startsWith("/dashboard/properties/") &&
      pathname !== "/dashboard/properties/new");
  const isNewProperty = pathname === "/dashboard/properties/new";

  const navItems = [
    {
      label: "Panel",
      href: "/dashboard",
      icon: LayoutDashboard,
      active: isDashboard,
    },
    {
      label: "Propiedades",
      href: "/dashboard/properties",
      icon: Building2,
      active: isProperties,
    },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[var(--pms-navy)] text-white">
      {/* Brand */}
      <div className="flex items-center justify-between px-5 h-16 border-b border-[var(--pms-navy-border)]">
        <Link
          href="/dashboard"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 min-w-0 group"
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-white shadow-sm transition-transform duration-200 group-hover:scale-105">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold tracking-tight text-white">
              {orgName}
            </span>
            <span className="block text-[11px] text-white/60">PMS Suite</span>
          </div>
        </Link>
        <button
          type="button"
          aria-label="Cerrar menú"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden rounded-md p-1 text-white/70 hover:text-white hover:bg-white/10"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {/* Main Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        <div className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150",
                  item.active
                    ? "bg-[var(--primary)] text-white shadow-sm"
                    : "text-white/75 hover:bg-[var(--pms-navy-hover)] hover:text-white",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>

        {/* Quick Actions */}
        <div className="space-y-2 border-t border-[var(--pms-navy-border)] pt-4">
          <div className="flex items-center justify-between px-3">
            <span className="text-[11px] font-semibold tracking-wide text-white/50">
              Acciones rápidas
            </span>
            {canEdit ? (
              <Link
                href="/dashboard/properties/new"
                onClick={() => setMobileOpen(false)}
                aria-label="Nueva propiedad"
                className="text-white/60 hover:text-white transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : null}
          </div>

          {canEdit ? (
            <Link
              href="/dashboard/properties/new"
              onClick={() => setMobileOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-150",
                isNewProperty
                  ? "bg-[var(--primary)] text-white"
                  : "text-white/75 hover:bg-[var(--pms-navy-hover)] hover:text-white",
              )}
            >
              <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Nueva propiedad</span>
            </Link>
          ) : null}

          <Link
            href="/"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-white/75 hover:bg-[var(--pms-navy-hover)] hover:text-white transition-all duration-150"
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Ver sitio público</span>
          </Link>
        </div>
      </nav>

      {/* Bottom Org Summary Card */}
      <div className="p-3">
        <div className="rounded-xl bg-gradient-to-br from-[var(--primary)] to-[#0B7D73] p-4 text-white space-y-3 shadow-md">
          <div className="space-y-1">
            <p className="text-sm font-semibold leading-snug">Espacio activo</p>
            <p className="text-xs text-white/85 leading-relaxed">
              Gestioná tus alojamientos, unidades y fotos con aislamiento multi-tenant.
            </p>
          </div>
          <Link
            href="/dashboard/properties"
            onClick={() => setMobileOpen(false)}
            className="inline-flex w-full items-center justify-center rounded-lg bg-white px-3 py-2 text-xs font-semibold text-[var(--pms-navy)] hover:bg-white/95 transition-colors"
          >
            Ver propiedades
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="pms-theme min-h-screen bg-background text-foreground flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/45 pms-animate-fade"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Topbar */}
        <header className="sticky top-0 z-30 h-16 bg-card border-b border-border px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Abrir menú"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{orgName}</p>
              <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                {roleLabel}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {canEdit ? (
              <Button
                asChild
                size="icon"
                className="h-9 w-9 rounded-full shadow-sm transition-transform duration-150 hover:scale-105"
                title="Nueva propiedad"
              >
                <Link href="/dashboard/properties/new" aria-label="Nueva propiedad">
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            ) : null}

            <div className="hidden sm:flex items-center gap-2.5 pl-2 border-l border-border">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--pms-navy)] text-xs font-bold text-white">
                {initials}
              </div>
              <div className="leading-tight min-w-0 max-w-[160px]">
                <p className="text-xs font-semibold text-foreground truncate">
                  {userName || userEmail}
                </p>
                <p className="text-[11px] text-muted-foreground truncate">{roleLabel}</p>
              </div>
            </div>

            <form action={signOutAction}>
              <Button
                type="submit"
                variant="outline"
                size="sm"
                className="gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Salir</span>
              </Button>
            </form>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-7 max-w-6xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
