import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { POST as graphqlPost } from "../src/app/api/graphql/route";
import { createDatabase } from "../src/db/client";
import { imports, orders } from "../src/db/schema";
import { createAdminClient } from "../src/lib/supabase/admin";
import { getPublicSupabaseEnv } from "../src/lib/supabase/env";
import { CSV_IMPORTS_BUCKET } from "../src/services/imports/constants";

const envSchema = z.object({
  TEST_ADMIN_EMAIL: z.email(),
  TEST_ADMIN_PASSWORD: z.string().min(1),
  TEST_MEMBER_EMAIL: z.email(),
  TEST_MEMBER_PASSWORD: z.string().min(1),
  TEST_VIEWER_EMAIL: z.email(),
  TEST_VIEWER_PASSWORD: z.string().min(1),
});

type GqlPayload<T> = {
  data?: T;
  errors?: { message: string; extensions?: { code?: string } }[];
};

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL  ${name}`);
    console.error("     ", error instanceof Error ? error.message : error);
  }
}

async function gql<T>(
  query: string,
  variables: Record<string, unknown> | undefined,
  accessToken?: string,
): Promise<GqlPayload<T>> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const request = new Request("http://localhost:3000/api/graphql", {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
  });
  const response = await graphqlPost(request);
  return (await response.json()) as GqlPayload<T>;
}

async function signIn(email: string, password: string) {
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicSupabaseEnv();
  const client = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    throw new Error(`Sign-in failed for ${email}: ${error?.message ?? "No session"}`);
  }
  return { client, userId: data.user.id, token: data.session.access_token };
}

async function main() {
  const env = envSchema.parse(process.env);
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = getPublicSupabaseEnv();
  const adminClient = createAdminClient();
  const { db, close } = createDatabase();

  const createdImportIds: string[] = [];
  const createdStoragePaths: string[] = [];
  const testOrderId = `RBAC-TEST-${Date.now()}`;

  try {
    const adminSession = await signIn(env.TEST_ADMIN_EMAIL, env.TEST_ADMIN_PASSWORD);
    const memberSession = await signIn(env.TEST_MEMBER_EMAIL, env.TEST_MEMBER_PASSWORD);
    const viewerSession = await signIn(env.TEST_VIEWER_EMAIL, env.TEST_VIEWER_PASSWORD);

    // 1. Unauthenticated requests
    await test("unauthenticated callers are rejected on all protected operations", async () => {
      for (const query of [
        "{ me { id } }",
        "{ orders { total } }",
        "{ analytics { statuses { status count } } }",
        "{ imports { id } }",
        "{ users { id } }",
      ]) {
        const res = await gql(query, undefined);
        assert.equal(res.errors?.[0]?.extensions?.code, "UNAUTHENTICATED", `Expected UNAUTHENTICATED for ${query}`);
      }
      const resMut = await gql(
        `mutation($fileName: String!, $fileSize: Int!, $fileDigest: String!) {
          createImportUpload(fileName: $fileName, fileSize: $fileSize, fileDigest: $fileDigest) { importId }
        }`,
        { fileName: "a.csv", fileSize: 10, fileDigest: "0".repeat(64) },
      );
      assert.equal(resMut.errors?.[0]?.extensions?.code, "UNAUTHENTICATED");
    });

    // 2. Direct Supabase Data API (PostgREST) restriction check
    await test("Data API blocks direct REST access for anon and authenticated admin JWT", async () => {
      for (const table of ["profiles", "orders", "imports", "import_batches", "import_rejections"]) {
        const anonRes = await fetch(`${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=*`, {
          headers: {
            apikey: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}`,
          },
        });
        assert.ok(
          anonRes.status === 401 || anonRes.status === 403,
          `Expected anon REST access to ${table} to be denied, got ${anonRes.status}`,
        );

        const adminRes = await fetch(`${NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${table}?select=*`, {
          headers: {
            apikey: NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
            Authorization: `Bearer ${adminSession.token}`,
          },
        });
        assert.ok(
          adminRes.status === 401 || adminRes.status === 403,
          `Expected authenticated REST access to ${table} to be denied, got ${adminRes.status}`,
        );
      }
    });

    // 3. Identity & role resolution
    await test("me resolves real roles for admin, member, and viewer", async () => {
      const a = await gql<{ me: { email: string; role: string; isActive: boolean } }>("{ me { email role isActive } }", undefined, adminSession.token);
      assert.equal(a.data?.me.role, "admin");
      assert.equal(a.data?.me.isActive, true);

      const m = await gql<{ me: { email: string; role: string; isActive: boolean } }>("{ me { email role isActive } }", undefined, memberSession.token);
      assert.equal(m.data?.me.role, "member");
      assert.equal(m.data?.me.isActive, true);

      const v = await gql<{ me: { email: string; role: string; isActive: boolean } }>("{ me { email role isActive } }", undefined, viewerSession.token);
      assert.equal(v.data?.me.role, "viewer");
      assert.equal(v.data?.me.isActive, true);
    });

    // 4. Viewer permissions
    await test("viewer can read orders/analytics but cannot import or manage users", async () => {
      const ordersRes = await gql<{ orders: { total: number } }>("{ orders { total } }", undefined, viewerSession.token);
      assert.equal(ordersRes.errors, undefined);
      assert.equal(typeof ordersRes.data?.orders.total, "number");

      const analyticsRes = await gql("{ analytics { statuses { status count } } }", undefined, viewerSession.token);
      assert.equal(analyticsRes.errors, undefined);

      const importsRes = await gql("{ imports { id } }", undefined, viewerSession.token);
      assert.equal(importsRes.errors?.[0]?.extensions?.code, "FORBIDDEN");

      const usersRes = await gql("{ users { id } }", undefined, viewerSession.token);
      assert.equal(usersRes.errors?.[0]?.extensions?.code, "FORBIDDEN");

      const uploadRes = await gql(
        `mutation($fileName: String!, $fileSize: Int!, $fileDigest: String!) {
          createImportUpload(fileName: $fileName, fileSize: $fileSize, fileDigest: $fileDigest) { importId }
        }`,
        { fileName: "viewer.csv", fileSize: 10, fileDigest: "0".repeat(64) },
        viewerSession.token,
      );
      assert.equal(uploadRes.errors?.[0]?.extensions?.code, "FORBIDDEN");

      const roleRes = await gql(
        `mutation($userId: String!, $role: String!) { updateUserRole(userId: $userId, role: $role) { id } }`,
        { userId: memberSession.userId, role: "admin" },
        viewerSession.token,
      );
      assert.equal(roleRes.errors?.[0]?.extensions?.code, "FORBIDDEN");
    });

    // 5. Member permissions + signed upload + chunked processing + private bucket check
    await test("member cannot manage users", async () => {
      const usersRes = await gql("{ users { id } }", undefined, memberSession.token);
      assert.equal(usersRes.errors?.[0]?.extensions?.code, "FORBIDDEN");

      const roleRes = await gql(
        `mutation($userId: String!, $role: String!) { updateUserRole(userId: $userId, role: $role) { id } }`,
        { userId: viewerSession.userId, role: "admin" },
        memberSession.token,
      );
      assert.equal(roleRes.errors?.[0]?.extensions?.code, "FORBIDDEN");

      const deactRes = await gql(
        `mutation($userId: String!, $isActive: Boolean!) { setUserActive(userId: $userId, isActive: $isActive) { id } }`,
        { userId: viewerSession.userId, isActive: false },
        memberSession.token,
      );
      assert.equal(deactRes.errors?.[0]?.extensions?.code, "FORBIDDEN");
    });

    await test("member uploads CSV via signed URL to private bucket and imports with validation", async () => {
      const csv = [
        "order_id,customer_name,product,category,quantity,amount,order_date,status",
        `${testOrderId},Alice Example,Widget Pro,Hardware,2,49.95,2026-06-15,delivered`,
        `BAD-DATE-1,Bob Example,Widget,Hardware,1,10.00,04/08/2026,delivered`,
        `${testOrderId},Alice Duplicate,Widget Pro,Hardware,1,19.99,2026-06-15,delivered`,
      ].join("\n");
      const bytes = new TextEncoder().encode(csv);
      const digest = createHash("sha256").update(bytes).digest("hex");

      const targetRes = await gql<{
        createImportUpload: { importId: string; storagePath: string; signedUrl: string; token: string };
      }>(
        `mutation($fileName: String!, $fileSize: Int!, $fileDigest: String!) {
          createImportUpload(fileName: $fileName, fileSize: $fileSize, fileDigest: $fileDigest) {
            importId storagePath signedUrl token
          }
        }`,
        { fileName: "rbac-test.csv", fileSize: bytes.byteLength, fileDigest: digest },
        memberSession.token,
      );
      assert.equal(targetRes.errors, undefined);
      const target = targetRes.data!.createImportUpload;
      createdImportIds.push(target.importId);
      createdStoragePaths.push(target.storagePath);

      const { error: uploadErr } = await memberSession.client.storage
        .from(CSV_IMPORTS_BUCKET)
        .uploadToSignedUrl(target.storagePath, target.token, bytes, { contentType: "text/csv" });
      assert.equal(uploadErr, null, `Signed upload failed: ${uploadErr?.message}`);

      // Verify private bucket cannot be read publicly
      const publicAttempt = await fetch(
        `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${CSV_IMPORTS_BUCKET}/${target.storagePath}`,
      );
      assert.ok(publicAttempt.status >= 400, `Private bucket object should not be public, got ${publicAttempt.status}`);

      // Process via GraphQL
      const chunkRes = await gql<{
        processImportChunk: {
          done: boolean;
          importRecord: { status: string; totalRows: number; importedCount: number; rejectedCount: number };
        };
      }>(
        `mutation($importId: String!) {
          processImportChunk(importId: $importId) {
            done
            importRecord { status totalRows importedCount rejectedCount }
          }
        }`,
        { importId: target.importId },
        memberSession.token,
      );
      assert.equal(chunkRes.errors, undefined);
      assert.equal(chunkRes.data?.processImportChunk.done, true);
      assert.equal(chunkRes.data?.processImportChunk.importRecord.status, "completed");
      assert.equal(chunkRes.data?.processImportChunk.importRecord.totalRows, 3);
      assert.equal(chunkRes.data?.processImportChunk.importRecord.importedCount, 1);
      assert.equal(chunkRes.data?.processImportChunk.importRecord.rejectedCount, 2);

      // Verify viewer can see the newly imported order
      const findOrder = await gql<{ orders: { total: number; items: { orderId: string }[] } }>(
        `query($filters: OrderFilters) { orders(filters: $filters) { total items { orderId } } }`,
        { filters: { search: testOrderId } },
        viewerSession.token,
      );
      assert.equal(findOrder.data?.orders.total, 1);
      assert.equal(findOrder.data?.orders.items[0]?.orderId, testOrderId);
    });

    // 6. Member ownership isolation on imports
    await test("member cannot process another user's import", async () => {
      const adminUpload = await gql<{
        createImportUpload: { importId: string; storagePath: string };
      }>(
        `mutation($fileName: String!, $fileSize: Int!, $fileDigest: String!) {
          createImportUpload(fileName: $fileName, fileSize: $fileSize, fileDigest: $fileDigest) {
            importId storagePath
          }
        }`,
        { fileName: "admin-only.csv", fileSize: 20, fileDigest: "a".repeat(64) },
        adminSession.token,
      );
      assert.equal(adminUpload.errors, undefined);
      const adminImportId = adminUpload.data!.createImportUpload.importId;
      createdImportIds.push(adminImportId);

      const hijack = await gql(
        `mutation($importId: String!) { processImportChunk(importId: $importId) { done } }`,
        { importId: adminImportId },
        memberSession.token,
      );
      assert.equal(hijack.errors?.[0]?.extensions?.code, "FORBIDDEN");
    });

    // 7. Admin user management, self-protection, immediate role change, immediate deactivation
    await test("admin can list users and is blocked from self-demotion/deactivation", async () => {
      const listRes = await gql<{ users: { email: string; role: string }[] }>(
        "{ users { email role } }",
        undefined,
        adminSession.token,
      );
      assert.equal(listRes.errors, undefined);
      const emails = listRes.data?.users.map((u) => u.email) ?? [];
      assert.ok(emails.includes(env.TEST_ADMIN_EMAIL.toLowerCase()));
      assert.ok(emails.includes(env.TEST_MEMBER_EMAIL.toLowerCase()));
      assert.ok(emails.includes(env.TEST_VIEWER_EMAIL.toLowerCase()));

      const selfDemote = await gql(
        `mutation($userId: String!, $role: String!) { updateUserRole(userId: $userId, role: $role) { id } }`,
        { userId: adminSession.userId, role: "viewer" },
        adminSession.token,
      );
      assert.equal(selfDemote.errors?.[0]?.extensions?.code, "BAD_REQUEST");

      const selfDeact = await gql(
        `mutation($userId: String!, $isActive: Boolean!) { setUserActive(userId: $userId, isActive: $isActive) { id } }`,
        { userId: adminSession.userId, isActive: false },
        adminSession.token,
      );
      assert.equal(selfDeact.errors?.[0]?.extensions?.code, "BAD_REQUEST");
    });

    await test("role changes take effect immediately on existing JWT without re-login", async () => {
      // Promote viewer -> member
      const promote = await gql<{ updateUserRole: { role: string } }>(
        `mutation($userId: String!, $role: String!) { updateUserRole(userId: $userId, role: $role) { role } }`,
        { userId: viewerSession.userId, role: "member" },
        adminSession.token,
      );
      assert.equal(promote.errors, undefined);
      assert.equal(promote.data?.updateUserRole.role, "member");

      const allowedNow = await gql("{ imports { id } }", undefined, viewerSession.token);
      assert.equal(allowedNow.errors, undefined);

      // Revert member -> viewer
      const revert = await gql<{ updateUserRole: { role: string } }>(
        `mutation($userId: String!, $role: String!) { updateUserRole(userId: $userId, role: $role) { role } }`,
        { userId: viewerSession.userId, role: "viewer" },
        adminSession.token,
      );
      assert.equal(revert.errors, undefined);
      assert.equal(revert.data?.updateUserRole.role, "viewer");

      const deniedAgain = await gql("{ imports { id } }", undefined, viewerSession.token);
      assert.equal(deniedAgain.errors?.[0]?.extensions?.code, "FORBIDDEN");
    });

    await test("deactivation blocks existing JWT immediately and bans new sign-in until reactivated", async () => {
      try {
        const deactivate = await gql<{ setUserActive: { isActive: boolean } }>(
          `mutation($userId: String!, $isActive: Boolean!) { setUserActive(userId: $userId, isActive: $isActive) { isActive } }`,
          { userId: viewerSession.userId, isActive: false },
          adminSession.token,
        );
        assert.equal(deactivate.errors, undefined);
        assert.equal(deactivate.data?.setUserActive.isActive, false);

        // Existing JWT is immediately blocked (UNAUTHENTICATED via Auth ban or FORBIDDEN via profile.isActive)
        const blockedMe = await gql("{ me { id } }", undefined, viewerSession.token);
        const meCode = blockedMe.errors?.[0]?.extensions?.code;
        assert.ok(
          meCode === "UNAUTHENTICATED" || meCode === "FORBIDDEN",
          `Expected UNAUTHENTICATED or FORBIDDEN for deactivated viewer, got ${meCode}`,
        );

        const blockedOrders = await gql("{ orders { total } }", undefined, viewerSession.token);
        const ordersCode = blockedOrders.errors?.[0]?.extensions?.code;
        assert.ok(
          ordersCode === "UNAUTHENTICATED" || ordersCode === "FORBIDDEN",
          `Expected UNAUTHENTICATED or FORBIDDEN for deactivated viewer orders, got ${ordersCode}`,
        );

        // New login fails due to Supabase Auth ban
        await assert.rejects(() => signIn(env.TEST_VIEWER_EMAIL, env.TEST_VIEWER_PASSWORD));
      } finally {
        // Reactivate and verify recovery
        const reactivate = await gql<{ setUserActive: { isActive: boolean } }>(
          `mutation($userId: String!, $isActive: Boolean!) { setUserActive(userId: $userId, isActive: $isActive) { isActive } }`,
          { userId: viewerSession.userId, isActive: true },
          adminSession.token,
        );
        assert.equal(reactivate.errors, undefined);
        assert.equal(reactivate.data?.setUserActive.isActive, true);
      }

      const backIn = await signIn(env.TEST_VIEWER_EMAIL, env.TEST_VIEWER_PASSWORD);
      const okOrders = await gql("{ orders { total } }", undefined, backIn.token);
      assert.equal(okOrders.errors, undefined);
    });
  } finally {
    // Cleanup synthetic test records and uploaded storage files
    await db.delete(orders).where(eq(orders.orderId, testOrderId));
    for (const id of createdImportIds) {
      await db.delete(imports).where(eq(imports.id, id));
    }
    if (createdStoragePaths.length > 0) {
      await adminClient.storage.from(CSV_IMPORTS_BUCKET).remove(createdStoragePaths);
    }
    await close();
  }

  console.log(`\nRBAC integration summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("RBAC test runner error:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
