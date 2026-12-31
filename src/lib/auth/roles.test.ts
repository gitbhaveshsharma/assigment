import { describe, expect, it } from "vitest";
import {
  AppError,
  assertCanManageImport,
  assertSelfProtection,
  canImportOrders,
  canManageUsers,
  isUserRole,
  requireActiveUser,
  requireAdmin,
  requireImporter,
  type Actor,
} from "./roles";

const admin: Actor = { id: "11111111-1111-4111-8111-111111111111", email: "admin@test.local", fullName: "Admin", role: "admin", isActive: true };
const member: Actor = { id: "22222222-2222-4222-8222-222222222222", email: "member@test.local", fullName: "Member", role: "member", isActive: true };
const viewer: Actor = { id: "33333333-3333-4333-8333-333333333333", email: "viewer@test.local", fullName: "Viewer", role: "viewer", isActive: true };
const deactivatedAdmin: Actor = { ...admin, isActive: false };

function expectAppError(fn: () => unknown, code: AppError["code"]) {
  try {
    fn();
    throw new Error(`Expected AppError with code ${code}`);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
  }
}

describe("RBAC role helpers", () => {
  it("validates allowed roles only", () => {
    expect(isUserRole("admin")).toBe(true);
    expect(isUserRole("member")).toBe(true);
    expect(isUserRole("viewer")).toBe(true);
    expect(isUserRole("owner")).toBe(false);
    expect(isUserRole("")).toBe(false);
  });

  it("maps capabilities accurately", () => {
    expect(canImportOrders("admin")).toBe(true);
    expect(canImportOrders("member")).toBe(true);
    expect(canImportOrders("viewer")).toBe(false);

    expect(canManageUsers("admin")).toBe(true);
    expect(canManageUsers("member")).toBe(false);
    expect(canManageUsers("viewer")).toBe(false);
  });

  it("rejects unauthenticated and deactivated actors on every guard", () => {
    expectAppError(() => requireActiveUser(null), "UNAUTHENTICATED");
    expectAppError(() => requireActiveUser(deactivatedAdmin), "FORBIDDEN");
    expectAppError(() => requireImporter(null), "UNAUTHENTICATED");
    expectAppError(() => requireImporter(deactivatedAdmin), "FORBIDDEN");
    expectAppError(() => requireAdmin(null), "UNAUTHENTICATED");
    expectAppError(() => requireAdmin(deactivatedAdmin), "FORBIDDEN");
  });

  it("enforces importer and admin role boundaries", () => {
    expect(requireActiveUser(viewer)).toEqual(viewer);
    expectAppError(() => requireImporter(viewer), "FORBIDDEN");
    expect(requireImporter(member)).toEqual(member);
    expect(requireImporter(admin)).toEqual(admin);

    expectAppError(() => requireAdmin(viewer), "FORBIDDEN");
    expectAppError(() => requireAdmin(member), "FORBIDDEN");
    expect(requireAdmin(admin)).toEqual(admin);
  });

  it("restricts members to managing only their own imports while admins can manage any", () => {
    expect(() => assertCanManageImport(admin, member.id)).not.toThrow();
    expect(() => assertCanManageImport(member, member.id)).not.toThrow();
    expectAppError(() => assertCanManageImport(member, admin.id), "FORBIDDEN");
  });

  it("prevents admins from deactivating or demoting themselves", () => {
    expectAppError(() => assertSelfProtection(admin, admin.id, "deactivate"), "BAD_REQUEST");
    expectAppError(() => assertSelfProtection(admin, admin.id, "role", "viewer"), "BAD_REQUEST");
    expectAppError(() => assertSelfProtection(admin, admin.id, "role", "member"), "BAD_REQUEST");
    expect(() => assertSelfProtection(admin, admin.id, "role", "admin")).not.toThrow();
    expect(() => assertSelfProtection(admin, member.id, "deactivate")).not.toThrow();
  });
});
