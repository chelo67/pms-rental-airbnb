import type { User } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export interface UserProfileRecord {
  id: string;
  auth_user_id: string;
  email: string;
  full_name: string;
  phone: string | null;
  avatar_url: string | null;
  status: string;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  slug: string;
  default_currency: string;
  timezone: string;
  contact_email: string | null;
  contact_phone: string | null;
  status: string;
}

export interface MembershipWithOrg {
  id: string;
  organization_id: string;
  role: string;
  status: string;
  joined_at: string | null;
  organization: OrganizationSummary;
}

export interface AuthContext {
  user: User;
  profile: UserProfileRecord | null;
  memberships: MembershipWithOrg[];
  activeMembership: MembershipWithOrg | null;
}

interface RawMembershipRow {
  id: string;
  organization_id: string;
  role: string;
  status: string;
  joined_at: string | null;
  organizations: OrganizationSummary | OrganizationSummary[] | null;
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return null;
  }

  const { data: profileData } = await supabase
    .from("user_profiles")
    .select("id, auth_user_id, email, full_name, phone, avatar_url, status")
    .eq("auth_user_id", user.id)
    .maybeSingle();

  const profile = (profileData as UserProfileRecord | null) ?? null;

  if (!profile) {
    return {
      user,
      profile: null,
      memberships: [],
      activeMembership: null,
    };
  }

  const { data: rawMemberships } = await supabase
    .from("organization_memberships")
    .select(
      "id, organization_id, role, status, joined_at, organizations ( id, name, slug, default_currency, timezone, contact_email, contact_phone, status, deleted_at )",
    )
    .eq("user_id", profile.id)
    .eq("status", "active")
    .order("joined_at", { ascending: true });

  const memberships: MembershipWithOrg[] = [];

  for (const row of (rawMemberships ?? []) as RawMembershipRow[]) {
    const org = Array.isArray(row.organizations) ? row.organizations[0] : row.organizations;
    if (!org) {
      continue;
    }
    const orgWithDeleted = org as OrganizationSummary & { deleted_at?: string | null };
    if (orgWithDeleted.deleted_at != null) {
      continue;
    }
    memberships.push({
      id: row.id,
      organization_id: row.organization_id,
      role: row.role,
      status: row.status,
      joined_at: row.joined_at,
      organization: {
        id: org.id,
        name: org.name,
        slug: org.slug,
        default_currency: org.default_currency,
        timezone: org.timezone,
        contact_email: org.contact_email,
        contact_phone: org.contact_phone,
        status: org.status,
      },
    });
  }

  return {
    user,
    profile,
    memberships,
    activeMembership: memberships[0] ?? null,
  };
}
