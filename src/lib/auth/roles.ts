import { GraphQLError } from "graphql";
import { z } from "zod";

export const userRoles = ["admin", "member", "viewer"] as const;
export type UserRole = (typeof userRoles)[number];

export const roleSchema = z.enum(userRoles);

export type Actor = {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
  isActive: boolean;
};

export type AppErrorCode = "UNAUTHENTICATED" | "FORBIDDEN" | "BAD_REQUEST" | "NOT_FOUND";

export class AppError extends GraphQLError {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string) {
    super(message, { extensions: { code } });
    this.code = code;
    this.name = "AppError";
  }
}

export function isUserRole(value: string): value is UserRole {
  return (userRoles as readonly string[]).includes(value);
}

export function canImportOrders(role: UserRole): boolean {
  return role === "admin" || role === "member";
}

export function canManageUsers(role: UserRole): boolean {
  return role === "admin";
}

export function requireActiveUser(actor: Actor | null): Actor {
  if (!actor) {
    throw new AppError("UNAUTHENTICATED", "Authentication required");
  }
  if (!actor.isActive) {
    throw new AppError("FORBIDDEN", "Account is deactivated");
  }
  return actor;
}

export function requireImporter(actor: Actor | null): Actor {
  const active = requireActiveUser(actor);
  if (!canImportOrders(active.role)) {
    throw new AppError("FORBIDDEN", "Import permission required");
  }
  return active;
}

export function requireAdmin(actor: Actor | null): Actor {
  const active = requireActiveUser(actor);
  if (!canManageUsers(active.role)) {
    throw new AppError("FORBIDDEN", "Admin permission required");
  }
  return active;
}

export function assertCanManageImport(actor: Actor, uploadedBy: string): void {
  if (actor.role !== "admin" && actor.id !== uploadedBy) {
    throw new AppError("FORBIDDEN", "You do not have permission to modify this import");
  }
}

export function assertSelfProtection(
  actor: Actor,
  targetUserId: string,
  action: "role" | "deactivate" | "reactivate",
  nextRole?: UserRole,
): void {
  if (actor.id !== targetUserId) return;
  if (action === "deactivate") {
    throw new AppError("BAD_REQUEST", "You cannot deactivate your own account");
  }
  if (action === "role" && nextRole !== "admin") {
    throw new AppError("BAD_REQUEST", "You cannot remove your own admin role");
  }
}
