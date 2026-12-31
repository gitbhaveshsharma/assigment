import { eq } from "drizzle-orm";
import { z } from "zod";
import { createDatabase } from "../src/db/client";
import { profiles } from "../src/db/schema";
import { createAdminClient } from "../src/lib/supabase/admin";
import type { UserRole } from "../src/lib/auth/roles";

const envSchema = z.object({
  TEST_ADMIN_EMAIL: z.email(),
  TEST_ADMIN_PASSWORD: z.string().min(12),
  TEST_MEMBER_EMAIL: z.email(),
  TEST_MEMBER_PASSWORD: z.string().min(12),
  TEST_VIEWER_EMAIL: z.email(),
  TEST_VIEWER_PASSWORD: z.string().min(12),
});

async function ensureUser(
  admin: ReturnType<typeof createAdminClient>,
  db: ReturnType<typeof createDatabase>["db"],
  email: string,
  password: string,
  fullName: string,
  role: UserRole,
) {
  const normalized = email.toLowerCase();
  const { data: listed, error: listError } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listError) throw listError;

  const existing = listed.users.find((user) => user.email?.toLowerCase() === normalized);
  let userId = existing?.id;

  if (!userId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: normalized,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role },
    });
    if (error || !data.user) throw error ?? new Error(`Failed to create ${role}`);
    userId = data.user.id;
    console.log(`Created ${role}: ${normalized}`);
  } else {
    const { error } = await admin.auth.admin.updateUserById(userId, {
      password,
      email_confirm: true,
      ban_duration: "none",
      app_metadata: { role },
    });
    if (error) throw error;
    console.log(`Updated ${role}: ${normalized}`);
  }

  await db
    .insert(profiles)
    .values({ id: userId, email: normalized, fullName, role, isActive: true, deactivatedAt: null })
    .onConflictDoUpdate({
      target: profiles.id,
      set: { email: normalized, fullName, role, isActive: true, deactivatedAt: null, updatedAt: new Date() },
    });

  const [verified] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
  if (!verified || verified.role !== role || !verified.isActive) {
    throw new Error(`Failed to verify profile for ${normalized}`);
  }
}

async function main() {
  const env = envSchema.parse(process.env);
  const admin = createAdminClient();
  const { db, close } = createDatabase();
  try {
    await ensureUser(admin, db, env.TEST_ADMIN_EMAIL, env.TEST_ADMIN_PASSWORD, "Workspace Admin", "admin");
    await ensureUser(admin, db, env.TEST_MEMBER_EMAIL, env.TEST_MEMBER_PASSWORD, "Data Member", "member");
    await ensureUser(admin, db, env.TEST_VIEWER_EMAIL, env.TEST_VIEWER_PASSWORD, "Report Viewer", "viewer");
    console.log("All three role test accounts are ready.");
  } finally {
    await close();
  }
}

main().catch((error: unknown) => {
  const err = error as { message?: string; code?: string; cause?: { code?: string; message?: string } };
  console.error("Seeding users failed:", err.message ?? "Unknown error");
  if (err.cause?.code || err.cause?.message) {
    console.error("Cause:", err.cause.code ?? "", err.cause.message ?? "");
  }
  process.exitCode = 1;
});
