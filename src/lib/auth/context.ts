import { eq } from "drizzle-orm";
import { createServerClient } from "@supabase/ssr";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/db/client";
import { profiles } from "@/db/schema";
import { getPublicSupabaseEnv } from "@/lib/supabase/env";
import { createClient as createServerSupabaseClient } from "@/lib/supabase/server";
import { isUserRole, type Actor } from "./roles";

function parseBearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() || null;
}

function parseCookieHeader(cookieHeader: string | null): { name: string; value: string }[] {
  if (!cookieHeader) return [];
  return cookieHeader.split(";").flatMap((part) => {
    const idx = part.indexOf("=");
    if (idx <= 0) return [];
    const name = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!name) return [];
    try {
      return [{ name, value: decodeURIComponent(rawValue) }];
    } catch {
      return [{ name, value: rawValue }];
    }
  });
}

async function loadActorById(db: Database, userId: string, fallbackEmail: string): Promise<Actor> {
  const [profile] = await db
    .select({
      id: profiles.id,
      email: profiles.email,
      fullName: profiles.fullName,
      role: profiles.role,
      isActive: profiles.isActive,
    })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);

  if (!profile || !isUserRole(profile.role)) {
    // Missing or corrupted profile row fails closed as deactivated.
    return { id: userId, email: fallbackEmail, fullName: null, role: "viewer", isActive: false };
  }

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.fullName,
    role: profile.role,
    isActive: profile.isActive,
  };
}

export async function resolveActorFromRequest(request: Request, db: Database): Promise<Actor | null> {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicSupabaseEnv();
  const bearer = parseBearerToken(request.headers.get("authorization"));

  if (bearer) {
    const supabase = createSupabaseClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.auth.getUser(bearer);
    if (error || !data.user) return null;
    return loadActorById(db, data.user.id, data.user.email ?? "");
  }

  const cookieEntries = parseCookieHeader(request.headers.get("cookie"));
  const supabase = createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieEntries;
      },
      setAll() {
        // Route handler cookies are refreshed by middleware.
      },
    },
  });
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return loadActorById(db, data.user.id, data.user.email ?? "");
}

export async function getServerActor(db: Database): Promise<Actor | null> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return loadActorById(db, data.user.id, data.user.email ?? "");
}
