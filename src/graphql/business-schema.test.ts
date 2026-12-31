import { graphql, validateSchema } from "graphql";
import { describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import type { Actor } from "@/lib/auth/roles";
import { businessSchema, type BusinessContext } from "./business-schema";

const fakeDb = {} as Database;

const admin: Actor = { id: "11111111-1111-4111-8111-111111111111", email: "admin@test.local", fullName: "Admin", role: "admin", isActive: true };
const member: Actor = { id: "22222222-2222-4222-8222-222222222222", email: "member@test.local", fullName: "Member", role: "member", isActive: true };
const viewer: Actor = { id: "33333333-3333-4333-8333-333333333333", email: "viewer@test.local", fullName: "Viewer", role: "viewer", isActive: true };
const deactivated: Actor = { ...member, isActive: false };

async function runQuery(source: string, actor: Actor | null, variables?: Record<string, unknown>) {
  const contextValue: BusinessContext = { db: fakeDb, actor };
  return graphql({ schema: businessSchema, source, contextValue, variableValues: variables });
}

describe("business GraphQL schema", () => {
  it("has a valid schema with auth, order, import, and admin operations", () => {
    expect(validateSchema(businessSchema)).toEqual([]);
    const queryFields = Object.keys(businessSchema.getQueryType()?.getFields() ?? {});
    const mutationFields = Object.keys(businessSchema.getMutationType()?.getFields() ?? {});

    expect(queryFields).toEqual(
      expect.arrayContaining([
        "me",
        "orders",
        "categories",
        "analytics",
        "imports",
        "importJob",
        "importRejections",
        "users",
        "embeddingStats",
        "semanticSearch",
      ]),
    );
    expect(mutationFields).toEqual(
      expect.arrayContaining([
        "createImportUpload",
        "processImportChunk",
        "processBatch",
        "indexProductEmbeddings",
        "updateUserRole",
        "setUserActive",
      ]),
    );
  });

  it("blocks unauthenticated callers on protected queries and mutations", async () => {
    const resMe = await runQuery("{ me { id role } }", null);
    expect(resMe.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    const resOrders = await runQuery("{ orders { total } }", null);
    expect(resOrders.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    const resUsers = await runQuery("{ users { id } }", null);
    expect(resUsers.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");

    const resImport = await runQuery(
      'mutation { createImportUpload(fileName: "a.csv", fileSize: 10, fileDigest: "0000000000000000000000000000000000000000000000000000000000000000") { importId } }',
      null,
    );
    expect(resImport.errors?.[0]?.extensions?.code).toBe("UNAUTHENTICATED");
  });

  it("blocks deactivated accounts even if they have a valid identity", async () => {
    const resMe = await runQuery("{ me { id role } }", deactivated);
    expect(resMe.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
    expect(resMe.errors?.[0]?.message).toMatch(/deactivated/i);

    const resOrders = await runQuery("{ orders { total } }", deactivated);
    expect(resOrders.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  it("prevents viewers from accessing import or admin operations", async () => {
    const resMe = await runQuery("{ me { id role } }", viewer);
    expect(resMe.errors).toBeUndefined();
    expect(resMe.data).toEqual({ me: { id: viewer.id, role: "viewer" } });

    const resImports = await runQuery("{ imports { id } }", viewer);
    expect(resImports.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resUsers = await runQuery("{ users { id } }", viewer);
    expect(resUsers.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resUpload = await runQuery(
      'mutation { createImportUpload(fileName: "a.csv", fileSize: 10, fileDigest: "0000000000000000000000000000000000000000000000000000000000000000") { importId } }',
      viewer,
    );
    expect(resUpload.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resRole = await runQuery(
      'mutation { updateUserRole(userId: "22222222-2222-2222-2222-222222222222", role: "admin") { id } }',
      viewer,
    );
    expect(resRole.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resIndex = await runQuery(
      "mutation { indexProductEmbeddings { indexed total } }",
      viewer,
    );
    expect(resIndex.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  it("prevents members from accessing admin operations", async () => {
    const resUsers = await runQuery("{ users { id } }", member);
    expect(resUsers.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resRole = await runQuery(
      'mutation { updateUserRole(userId: "33333333-3333-3333-3333-333333333333", role: "member") { id } }',
      member,
    );
    expect(resRole.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");

    const resDeactivate = await runQuery(
      'mutation { setUserActive(userId: "33333333-3333-3333-3333-333333333333", isActive: false) { id } }',
      member,
    );
    expect(resDeactivate.errors?.[0]?.extensions?.code).toBe("FORBIDDEN");
  });

  it("allows admins through self-protection validation (rejecting self-demotion/deactivation)", async () => {
    const resSelfDemote = await runQuery(
      `mutation { updateUserRole(userId: "${admin.id}", role: "viewer") { id } }`,
      admin,
    );
    expect(resSelfDemote.errors?.[0]?.extensions?.code).toBe("BAD_REQUEST");

    const resSelfDeactivate = await runQuery(
      `mutation { setUserActive(userId: "${admin.id}", isActive: false) { id } }`,
      admin,
    );
    expect(resSelfDeactivate.errors?.[0]?.extensions?.code).toBe("BAD_REQUEST");
  });
});
