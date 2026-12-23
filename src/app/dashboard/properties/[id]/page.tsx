import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { AmenitiesSection } from "@/components/properties/AmenitiesSection";
import { MediaSection } from "@/components/properties/MediaSection";
import { PropertyArchiveButton } from "@/components/properties/PropertyArchiveButton";
import { PropertyForm } from "@/components/properties/PropertyForm";
import { RulesSection } from "@/components/properties/RulesSection";
import { UnitsSection } from "@/components/properties/UnitsSection";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getAuthContext } from "@/lib/auth/session";
import { updatePropertyAction } from "@/lib/properties/actions";
import { getOrganizationPropertyDetail } from "@/lib/properties/queries";
import { canManageProperties, getLocalizedText } from "@/lib/properties/validation";

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner (Propietario)",
  admin: "Admin",
  manager: "Manager",
  housekeeping: "Limpieza",
  maintenance: "Mantenimiento",
};

const STATUS_STYLES: Record<string, { label: string; className: string }> = {
  published: {
    label: "Publicada",
    className: "border-[#0D9488]/25 bg-[#0D9488]/10 text-[#0B7D73]",
  },
  draft: {
    label: "Borrador",
    className: "border-[var(--pms-sky)]/25 bg-[var(--pms-sky)]/10 text-[var(--pms-sky)]",
  },
  archived: {
    label: "Archivada",
    className: "border-border bg-muted text-muted-foreground",
  },
};

interface PropertyDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PropertyDetailPage({ params }: PropertyDetailPageProps) {
  const context = await getAuthContext();
  if (!context) {
    redirect("/login?next=/dashboard/properties");
  }
  if (!context.activeMembership) {
    redirect("/onboarding");
  }

  const { id } = await params;
  const { activeMembership, profile, user } = context;
  const org = activeMembership.organization;
  const roleLabel = ROLE_LABELS[activeMembership.role] ?? activeMembership.role;
  const canEdit = canManageProperties(activeMembership.role);

  const bundle = await getOrganizationPropertyDetail(org.id, id);
  if (!bundle) {
    notFound();
  }

  const { property, units, media, amenities, propertyAmenities, rules } = bundle;
  const boundUpdate = updatePropertyAction.bind(null, property.id);
  const statusMeta = STATUS_STYLES[property.status] ?? {
    label: property.status,
    className: "border-border bg-muted text-muted-foreground",
  };

  return (
    <DashboardShell
      orgName={org.name}
      userName={profile?.full_name ?? user.email ?? ""}
      userEmail={profile?.email ?? user.email ?? ""}
      roleLabel={roleLabel}
      canEdit={canEdit}
    >
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 pms-animate-in">
          <div className="space-y-2">
            <Link
              href="/dashboard/properties"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Volver a propiedades
            </Link>
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                {getLocalizedText(property.name, property.default_language) || property.short_name}
              </h1>
              <span
                className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusMeta.className}`}
              >
                {statusMeta.label}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Slug público: <span className="font-mono">/p/{property.slug}</span> · {units.length}{" "}
              unidad(es) · {media.length} foto(s)
            </p>
          </div>

          <PropertyArchiveButton
            propertyId={property.id}
            status={property.status}
            canEdit={canEdit}
          />
        </div>

        <Tabs defaultValue="general" className="space-y-5 pms-animate-in pms-stagger-1">
          <TabsList className="flex flex-wrap h-auto gap-1 bg-card border border-border p-1 rounded-xl">
            <TabsTrigger value="general" className="rounded-lg">
              Información
            </TabsTrigger>
            <TabsTrigger value="units" className="rounded-lg">
              Unidades ({units.length})
            </TabsTrigger>
            <TabsTrigger value="amenities" className="rounded-lg">
              Amenidades ({propertyAmenities.length})
            </TabsTrigger>
            <TabsTrigger value="rules" className="rounded-lg">
              Reglas ({rules.length})
            </TabsTrigger>
            <TabsTrigger value="media" className="rounded-lg">
              Fotografías ({media.length})
            </TabsTrigger>
          </TabsList>

          <TabsContent value="general">
            <Card className="rounded-2xl shadow-sm">
              <CardHeader>
                <CardTitle className="text-base font-bold">Configuración general</CardTitle>
                <CardDescription>
                  Para publicar, la propiedad necesita nombre, subtítulo, ubicación, al menos un
                  párrafo de espacio en su idioma principal, una unidad activa y una imagen.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <PropertyForm
                  mode="edit"
                  property={property}
                  action={boundUpdate}
                  canEdit={canEdit}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="units">
            <UnitsSection
              propertyId={property.id}
              units={units}
              defaultCurrency={org.default_currency}
              canEdit={canEdit}
            />
          </TabsContent>

          <TabsContent value="amenities">
            <AmenitiesSection
              propertyId={property.id}
              amenities={amenities}
              assigned={propertyAmenities}
              canEdit={canEdit}
            />
          </TabsContent>

          <TabsContent value="rules">
            <RulesSection propertyId={property.id} rules={rules} canEdit={canEdit} />
          </TabsContent>

          <TabsContent value="media">
            <MediaSection
              organizationId={org.id}
              propertyId={property.id}
              media={media}
              canEdit={canEdit}
            />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardShell>
  );
}
