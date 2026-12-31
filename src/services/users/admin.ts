import { and, count, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/db/client";
import { profiles } from "@/db/schema";
import {
  AppError,
  assertSelfProtection,
  isUserRole,
  requireAdmin,
  roleSchema,
  type Actor,
  type UserRole,
} from "@/lib/auth/roles";

export type ManagedUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  isActive: boolean;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type AuthAdminAdapter = {
  setBanned: (userId: string, banned: boolean) => Promise<void>;
  syncRoleMetadata?: (userId: string, role: UserRole) => Promise<void>;
};

const uuidSchema = z.uuid();

function parseUserId(value: string): string {
  const parsed = uuidSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", "Invalid user ID");
  }
  return parsed.data;
}

function parseRole(value: string): UserRole {
  const parsed = roleSchema.safeParse(value);
  if (!parsed.success) {
    throw new AppError("BAD_REQUEST", "Invalid role");
  }
  return parsed.data;
}

function toManagedUser(row: typeof profiles.$inferSelect): ManagedUser {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: isUserRole(row.role) ? row.role : "viewer",
    isActive: row.isActive,
    deactivatedAt: row.deactivatedAt ? row.deactivatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listUsers(db: Database, actor: Actor | null): Promise<ManagedUser[]> {
  requireAdmin(actor);
  const rows = await db.select().from(profiles).orderBy(desc(profiles.createdAt));
  return rows.map(toManagedUser);
}

export async function updateUserRole(
  db: Database,
  actor: Actor | null,
  targetUserId: string,
  nextRoleInput: string,
  authAdapter?: AuthAdminAdapter,
): Promise<ManagedUser> {
  const admin = requireAdmin(actor);
  const id = parseUserId(targetUserId);
  const nextRole = parseRole(nextRoleInput);
  assertSelfProtection(admin, id, "role", nextRole);

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(profiles).where(eq(profiles.id, id)).limit(1);
    if (!existing) {
      throw new AppError("NOT_FOUND", "User not found");
    }
    if (existing.role === "admin" && existing.isActive && nextRole !== "admin") {
      const [activeAdmins] = await tx
        .select({ total: count() })
        .from(profiles)
        .where(and(eq(profiles.role, "admin"), eq(profiles.isActive, true)));
      if ((activeAdmins?.total ?? 0) <= 1) {
        throw new AppError("BAD_REQUEST", "At least one active admin must remain");
      }
    }
    const [row] = await tx
      .update(profiles)
      .set({ role: nextRole, updatedAt: new Date() })
      .where(eq(profiles.id, id))
      .returning();
    return row;
  });

  if (authAdapter?.syncRoleMetadata) {
    await authAdapter.syncRoleMetadata(id, nextRole);
  }
  return toManagedUser(updated);
}

export async function setUserActiveStatus(
  db: Database,
  actor: Actor | null,
  targetUserId: string,
  isActive: boolean,
  authAdapter?: AuthAdminAdapter,
): Promise<ManagedUser> {
  const admin = requireAdmin(actor);
  const id = parseUserId(targetUserId);
  assertSelfProtection(admin, id, isActive ? "reactivate" : "deactivate");

  const updated = await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(profiles).where(eq(profiles.id, id)).limit(1);
    if (!existing) {
      throw new AppError("NOT_FOUND", "User not found");
    }
    if (existing.role === "admin" && existing.isActive && !isActive) {
      const [activeAdmins] = await tx
        .select({ total: count() })
        .from(profiles)
        .where(and(eq(profiles.role, "admin"), eq(profiles.isActive, true)));
      if ((activeAdmins?.total ?? 0) <= 1) {
        throw new AppError("BAD_REQUEST", "At least one active admin must remain");
      }
    }
    const [row] = await tx
      .update(profiles)
      .set({
        isActive,
        deactivatedAt: isActive ? null : new Date(),
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, id))
      .returning();
    return row;
  });

  if (authAdapter) {
    await authAdapter.setBanned(id, !isActive);
  }
  return toManagedUser(updated);
}
