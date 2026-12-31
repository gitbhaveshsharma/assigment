import { createYoga, maskError } from "graphql-yoga";
import { GraphQLError } from "graphql";
import { getDatabase } from "@/db/client";
import { businessSchema, type BusinessContext } from "@/graphql/business-schema";
import { resolveActorFromRequest } from "@/lib/auth/context";
import { AppError } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasSupabaseAdminEnv } from "@/lib/supabase/env";
import { GEMINI_DEFAULT_EMBEDDING_MODEL } from "@/services/ai/search";
import { CSV_IMPORTS_BUCKET } from "@/services/imports/constants";
import type { StorageAdapter } from "@/services/imports/storage-import";
import type { AuthAdminAdapter } from "@/services/users/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function buildStorageAdapter(): StorageAdapter | undefined {
  if (!hasSupabaseAdminEnv()) return undefined;
  return {
    async createSignedUploadUrl(path: string) {
      const admin = createAdminClient();
      const { data, error } = await admin.storage
        .from(CSV_IMPORTS_BUCKET)
        .createSignedUploadUrl(path, { upsert: false });
      if (error || !data) {
        throw new AppError("BAD_REQUEST", "Could not create signed upload URL");
      }
      return { signedUrl: data.signedUrl, token: data.token, path: data.path };
    },
    async downloadBytes(path: string) {
      const admin = createAdminClient();
      const { data, error } = await admin.storage.from(CSV_IMPORTS_BUCKET).download(path);
      if (error || !data) {
        throw new AppError("BAD_REQUEST", "Uploaded CSV could not be retrieved from storage");
      }
      return new Uint8Array(await data.arrayBuffer());
    },
  };
}

function buildAuthAdminAdapter(): AuthAdminAdapter | undefined {
  if (!hasSupabaseAdminEnv()) return undefined;
  return {
    async setBanned(userId: string, banned: boolean) {
      const admin = createAdminClient();
      const { error } = await admin.auth.admin.updateUserById(userId, {
        ban_duration: banned ? "876000h" : "none",
      });
      if (error) {
        throw new AppError("BAD_REQUEST", "Could not update user authentication status");
      }
    },
    async syncRoleMetadata(userId: string, role) {
      const admin = createAdminClient();
      await admin.auth.admin.updateUserById(userId, {
        app_metadata: { role },
      });
    },
  };
}

const yoga = createYoga<Record<string, unknown>, BusinessContext>({
  schema: businessSchema,
  graphqlEndpoint: "/api/graphql",
  graphiql: process.env.NODE_ENV !== "production",
  fetchAPI: { Response },
  maskedErrors: {
    maskError(error, message, isDev) {
      const original = error instanceof GraphQLError ? error.originalError : error;
      if (original instanceof AppError) {
        return new GraphQLError(original.message, {
          extensions: { code: original.code },
        });
      }
      return maskError(error, message, isDev);
    },
  },
  async context({ request }) {
    const db = getDatabase();
    const actor = await resolveActorFromRequest(request, db);
    const embeddings = process.env.GEMINI_API_KEY
      ? {
          apiKey: process.env.GEMINI_API_KEY,
          model: process.env.GEMINI_EMBEDDING_MODEL ?? GEMINI_DEFAULT_EMBEDDING_MODEL,
        }
      : undefined;

    return {
      db,
      actor,
      storage: buildStorageAdapter(),
      authAdmin: buildAuthAdminAdapter(),
      embeddings,
    };
  },
});

export function GET(request: Request) {
  return yoga.fetch(request, {});
}

export function POST(request: Request) {
  return yoga.fetch(request, {});
}
