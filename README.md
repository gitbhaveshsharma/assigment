# Sales Order Workspace

## Why Gemini embeddings

We chose Gemini embeddings for product discovery because the task is to rank existing catalog products by similarity. Embeddings let us compare a query with stored product vectors in pgvector, including queries in different languages. The catalog vectors can be reused across searches.

A generative model produces text and is useful for open-ended explanations. It adds a generation call and can invent product names. Our tables and charts come from PostgreSQL, and the current explanations are calculated from those results. Embedding similarity is approximate, so some matches can still be irrelevant.

## Netlify deployment

Live application [Open Sales Order Workspace](https://gorgeous-peony-7cf5ea.netlify.app/login).

For a Netlify deployment, configure the same environment variables used locally in the site settings. Keep server-side keys out of the repository. Ensure the database migrations and catalog indexing are complete before testing semantic search on the deployed site.

Full-stack sales-order workspace built with Next.js, TypeScript, PostgreSQL (Supabase), Drizzle ORM, GraphQL Yoga, Pothos, Zod, Recharts, and Vitest.

## What is implemented

- **Supabase Auth & SSR sessions**: Email/password sign-up, sign-in, sign-out, PKCE auth callback (`/auth/callback`), and cookie refresh in `src/middleware.ts` using `@supabase/ssr` and `getClaims()`.
- **Role-based access control (RBAC)**:
  - Three roles stored in server-authoritative `public.profiles` (`admin`, `member`, `viewer`). New sign-ups default to `viewer` via the `private.handle_new_user()` trigger and never trust editable `user_metadata`.
  - **Admins**: Manage users (`users`, `updateUserRole`, `setUserActive`), import CSV data, view orders/analytics/AI search.
  - **Members**: Import CSV data (and resume/manage their own imports), view orders/analytics/AI search.
  - **Viewers**: View orders, analytics, and AI search only.
  - Server-side enforcement in **both** GraphQL resolvers (`src/graphql/business-schema.ts`) and Next.js Server Components/pages (`/imports`, `/admin`). API callers with cookie sessions or `Authorization: Bearer <jwt>` tokens are resolved against `public.profiles` on every request.
- **Account deactivation**: Admins can deactivate/reactivate accounts (with self-protection and last-active-admin protection). Deactivation marks `public.profiles.is_active = false`, bans the user in Supabase Auth when `SUPABASE_SECRET_KEY` is configured, and immediately blocks deactivated users in GraphQL and dashboard layouts even if an existing JWT has not expired.
- **Data API restrictions & private Storage**:
  - RLS is enabled on every `public` table (`profiles`, `imports`, `import_batches`, `import_rejections`, `orders`).
  - All privileges on `public` tables, sequences, and functions are revoked from `PUBLIC`, `anon`, and `authenticated`, and `ALTER DEFAULT PRIVILEGES` prevents automatic future exposure. All data access goes through the authorized Next.js GraphQL endpoint (`/api/graphql`).
  - Internal trigger functions live in the unexposed `private` schema with `SET search_path = ''`.
  - A private `csv-imports` Storage bucket (50 MB max, CSV/text MIME types) is provisioned; uploads use short-lived server-issued signed upload URLs (`createImportUpload`) and server-side SHA-256 verification before chunked, idempotent 250-row batch processing (`processImportChunk`).
- **Orders, Analytics, and Multilingual Semantic Search (Gemini + pgvector)**:
  - `/orders`: Paginated, sortable, filterable order table backed by PostgreSQL with shareable URL query parameters and multilingual semantic product search (`semanticSearch`) powered by Google Gemini `gemini-embedding-001` (768-dim) and Supabase `pgvector` HNSW cosine similarity.
  - `/analytics`: SQL-aggregated monthly revenue, revenue by category, and order count by status charts.
  - `/imports`: Durable CSV upload, progress tracking, resumable processing, paginated rejected-row inspection, automatic catalog embedding on import completion, and an **Index catalog for AI search** control (`indexProductEmbeddings`, admin/member only).
  - `/admin`: Admin-only user management table for role changes and account deactivation/reactivation.

## Supabase project

The remote Supabase project `xyz` (`fdhuwjejkwkcwxjqdpdk`, `https://fdhuwjejkwkcwxjqdpdk.supabase.co`, region `eu-west-1`) has the `sales_order_schema_and_rbac` migration and private `csv-imports` bucket applied.

## Local setup

1. Install Node.js 22.15 or later and npm.
2. Run `npm ci`.
3. Copy `.env.example` to `.env.local` and fill in:
   - `DATABASE_URL` — PostgreSQL connection string from Supabase Dashboard → **Connect**.
   - `NEXT_PUBLIC_SUPABASE_URL` — `https://fdhuwjejkwkcwxjqdpdk.supabase.co`.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — publishable key from Supabase Dashboard → **Project Settings → API Keys**.
   - `SUPABASE_SECRET_KEY` — server-only secret key (or legacy `service_role` key) for signed Storage URLs, Auth bans, and user seeding. **Never prefix with `NEXT_PUBLIC_`.**
   - `GEMINI_API_KEY` (optional) — free-tier Google AI Studio API key (`https://aistudio.google.com/apikey`) enabling `gemini-embedding-001` semantic search and automatic catalog indexing.
   - `GEMINI_EMBEDDING_MODEL` — defaults to `gemini-embedding-001`.
4. To seed role test accounts (`admin`, `member`, `viewer`), set `TEST_*_EMAIL` and `TEST_*_PASSWORD` (minimum 12 characters) in `.env.local` and run:
   ```bash
   npm run seed:users
   ```
5. Start the app:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

> **Preview fallback**: Without `DATABASE_URL` and Supabase env vars set, the app falls back to the temporary in-browser CSV preview mode so the UI remains inspectable offline.

## CLI scripts

- `npm run inspect:csv -- "path/to/sales_orders.csv"` — validate a CSV locally without a database.
- `npm run import:csv -- "path/to/sales_orders.csv" "<active-profile-uuid>" [resume-import-uuid]` — import directly through the GraphQL schema using an active `public.profiles` actor UUID.
- `npm run report -- "page=1&status=delivered&sort=orderDate"` — run a paginated GraphQL order query and SQL analytics report.
- `npm run index:catalog` — index all unique `(product, category)` pairs already in `public.orders` into `public.product_embeddings` using Gemini embeddings.
- `npm run search:ai -- "wireless audio"` — test Gemini multilingual semantic search against `public.product_embeddings`.
- `npm run seed:users` — create or reset the `admin`, `member`, and `viewer` test accounts in Supabase Auth and `public.profiles`.
- `npm run test:rbac` — run the live end-to-end RBAC integration suite against Supabase Auth, Data API, private Storage, PostgreSQL, and `/api/graphql` (cleans up synthetic test records automatically).

## CSV decisions

The supplied file contains 50,000 rows (49,002 valid, 998 rejected, including 118 duplicate IDs among otherwise valid rows).

Fields are trimmed. Required text fields must be present. Quantities must be positive integers. Amounts must be nonnegative decimal strings with at most two decimal places. Dates must be real calendar dates in `YYYY-MM-DD` format (ambiguous dates like `04/08/2024` are rejected). Status must be `delivered`, `cancelled`, `returned`, `shipped`, `processing`, or `pending`. The first valid occurrence of an order ID wins; existing database IDs are rejected.

## Security and trade-offs

- **Centralized API boundary**: Revoking `anon` and `authenticated` grants on `public` prevents direct PostgREST/`pg_graphql` access while keeping RLS enabled for defense-in-depth. Every business query and mutation is authorized inside the Next.js GraphQL layer against the live `public.profiles` row, so role changes and deactivations take effect immediately without waiting for JWT expiry.
- **No client-side secrets**: Only `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are exposed to the browser. `SUPABASE_SECRET_KEY`, `DATABASE_URL`, and `GEMINI_API_KEY` stay strictly server-side.
- **Signed Storage uploads**: Files go directly from the browser to the private `csv-imports` bucket using a server-issued signed upload URL, avoiding large Next.js request bodies. Chunked server-side processing (`processImportChunk`, 20 × 250 rows per call) keeps execution bounded for serverless deployments and allows resuming failed imports safely.
- **Gemini Embeddings + pgvector design**: Unique `(product, category)` pairs are embedded automatically on import completion (no retraining needed) via `gemini-embedding-001` (`RETRIEVAL_DOCUMENT` on index, `RETRIEVAL_QUERY` on search, `outputDimensionality: 768`), L2-normalized, and queried with `pgvector` HNSW cosine similarity (`<=>`). Embedding the deduplicated catalog (e.g., 40 pairs for 49,002 orders) keeps indexing fast and storage minimal.

## Verification

Run:

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

Tests cover:
- RBAC role guards, importer/admin boundaries, deactivated-account blocking, member import-ownership isolation, and admin self-protection (`src/lib/auth/roles.test.ts`).
- End-to-end GraphQL resolver authorization checks for unauthenticated, deactivated, viewer, member, and admin contexts (`src/graphql/business-schema.test.ts`).
- CSV validation, date ambiguity, duplicates, filter boundaries, decimal comparisons, chart grouping, navigation, and AI filter parsing.

## Deployment checklist (Vercel)

1. Push the repository and import it into Vercel.
2. Configure the server/public environment variables from `.env.example` in Vercel project settings.
3. Add the production URL (`https://<your-app>.vercel.app/auth/callback`) to Supabase Dashboard → **Authentication → URL Configuration → Redirect URLs**.
4. Run `npm run seed:users` once against the production Supabase project to create the `admin`, `member`, and `viewer` test accounts.
5. Note that public Vercel deployment itself and supplying the live URL + test account credentials still need to be completed outside this environment (no Vercel CLI/token or `DATABASE_URL`/`SUPABASE_SECRET_KEY` secrets were available here).
# assigment
