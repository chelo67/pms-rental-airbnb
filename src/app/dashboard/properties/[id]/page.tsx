import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { AmenitiesSection } from "@/components/properties/AmenitiesSection";
import { MediaSection } from "@/components/properties/MediaSection";
import { PropertyArchiveButton } from "@/components/properties/PropertyArchiveButton";
import { PropertyForm } from "@/components/properties/PropertyForm";
import { RulesSection } from "@/components/properties/RulesSection";
import { UnitsSection } from "@/components/properties/UnitsSection";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { signOutAction } from "@/lib/auth/actions";
import { getAuthContext } from "@/lib/auth/session";
import { updatePropertyAction } from "@/lib/properties/actions";
import { getOrganizationPropertyDetail } from "@/lib/properties/queries";
import { canManageProperties, getLocalizedText } from "@/lib/properties/validation";

const STATUS_LABELS: Record<string, string> = {
  draft: "Borrador",
  published: "Publicada",
  archived: "Archivada",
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
  const org = context.activeMembership.organization;
  const canEdit = canManageProperties(context.activeMembership.role);

  const bundle = await getOrganizationPropertyDetail(org.id, id);
  if (!bundle) {
    notFound();
  }

  const { property, units, media, amenities, propertyAmenities, rules } = bundle;
  const boundUpdate = updatePropertyAction.bind(null, property.id);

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

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-display text-3xl font-medium tracking-tight">
                {getLocalizedText(property.name, property.default_language) || property.short_name}
              </h1>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full border ${
                  property.status === "published"
                    ? "border-primary/30 text-primary bg-primary/5"
                    : "border-border text-muted-foreground bg-muted"
                }`}
              >
                {STATUS_LABELS[property.status] ?? property.status}
              </span>
            </div>
            <p className="text-sm text-muted-foreground">
              Slug público: <span className="font-mono">/p/{property.slug}</span> ·{" "}
              {units.length} unidad(es) · {media.length} foto(s)
            </p>
          </div>

          <PropertyArchiveButton
            propertyId={property.id}
            status={property.status}
            canEdit={canEdit}
          />
        </div>

        <Tabs defaultValue="general" className="space-y-6">
          <TabsList className="flex flex-wrap h-auto gap-1">
            <TabsTrigger value="general">Información</TabsTrigger>
            <TabsTrigger value="units">Unidades ({units.length})</TabsTrigger>
            <TabsTrigger value="amenities">Amenidades ({propertyAmenities.length})</TabsTrigger>
            <TabsTrigger value="rules">Reglas ({rules.length})</TabsTrigger>
            <TabsTrigger value="media">Fotografías ({media.length})</TabsTrigger>
          </TabsList>

          <TabsContent value="general">
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-xl font-medium">
                  Configuración general
                </CardTitle>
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
      </main>
    </div>
  );
}
