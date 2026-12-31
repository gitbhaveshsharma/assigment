import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdminEnv } from "./env";

export function createAdminClient() {
  const { NEXT_PUBLIC_SUPABASE_URL, secretKey } = getSupabaseAdminEnv();
  return createSupabaseClient(NEXT_PUBLIC_SUPABASE_URL, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
