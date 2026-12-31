# Sales Order Workspace

This project explores the Vgenomics sales-order CSV using Next.js, TypeScript, PostgreSQL, Drizzle, GraphQL Yoga, Pothos, Zod and Vitest.

## Status

The application includes a temporary browser preview and local PostgreSQL business commands. The public GraphQL endpoint currently exposes only the workspace name. The business GraphQL schema is executed by local commands and is deliberately not connected to the public endpoint.

**The assignment is incomplete and is not ready for public deployment.** Supabase Auth, role enforcement, deactivation, Data API restrictions, signed Storage uploads, test accounts and deployment remain outstanding. No remote project has been modified.

## Local setup

1. Install Node.js 22.15 or later and npm.
2. Run `npm ci`.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Open Imports and select the supplied CSV for a temporary browser preview. Orders and Analytics use the selected preview until the page is refreshed.

The preview stays in browser memory. It does not upload or persist data. Its charts and filtering run locally.

## PostgreSQL commands

Copy `.env.example` to `.env.local` and supply a PostgreSQL connection URL as `DATABASE_URL`. The Supabase publishable key does not provide a PostgreSQL connection URL. These commands have not been tested against a live database.

1. Run `npm run db:migrate` to apply the generated migration to the configured database.
2. Run `npm run inspect:csv -- "path/to/sales_orders.csv"` to inspect validation results without a database.
3. Run `npm run import:csv -- "path/to/sales_orders.csv" "actor-uuid"` to import through the local GraphQL schema.
4. To resume a failed import, append its printed import UUID to the same command and use the identical file.
5. Run `npm run report -- "page=1&status=delivered&sort=orderDate"` for a paginated GraphQL report and SQL aggregations.

The actor UUID is local import metadata. It does not establish a user identity. Import commands operate in sequential batches of 250 rows. Each batch and its counters are committed in one transaction. A unique batch number prevents repeated processing, and a file digest checks that resumed input matches.

## AI search

Set `OPENAI_API_KEY` in `.env.local`. Optionally set `OPENAI_MODEL` to a model supporting structured outputs. Run `npm run search:ai -- "Delivered orders over 100"`. The command currently also requires `DATABASE_URL` to construct its local GraphQL context.

The model returns a fixed filter object. Zod validates the result before it is returned. The model never writes SQL. The command sends the question to the configured OpenAI API and requires a separately provisioned API key.

## CSV decisions

The supplied file contains 50,000 rows. The local validator accepted 49,002 and rejected 998, including 118 duplicate IDs among otherwise valid rows. The raw file contains 120 repeated IDs.

Fields are trimmed. Required text fields must be present. Quantities must be positive integers. Amounts must be nonnegative decimal strings with at most two decimal places. Dates must be real calendar dates in `YYYY-MM-DD` format. Ambiguous dates such as `04/08/2024` are rejected. Status must be delivered, cancelled, returned, shipped, processing or pending. The first valid occurrence of an order ID wins. Existing database IDs are rejected.

## Design and trade-offs

PostgreSQL stores amounts as numeric values and returns them as decimal strings. SQL performs aggregation and pagination in the local business schema. Indexes cover each sortable column and the import reference. Contains searches may need additional indexing after measuring real query plans.

The browser preview makes the interface usable without a database connection. It is temporary and is limited to 20 MB. Production imports require durable Storage uploads and bounded server execution, which are unfinished.

## Verification

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`.

Tests cover malformed CSV values, date ambiguity, duplicates in previews, filter boundaries, decimal comparisons, chart grouping, navigation and GraphQL schema validity. These cases protect the main data transformations. Database transaction integration and permission tests remain outstanding.

## Remaining work

- Implement Supabase Auth and server-side role and active-account enforcement, including administration and role-specific test accounts.
- Complete the requested Data API restrictions and signed Storage uploads.
- Connect authorized business operations to the public GraphQL endpoint and urql interface.
- Implement durable import progress and rejection views, and connect the dashboard to SQL-backed results.
- Connect AI search to the authorized interface and verify the provider call.
- Run PostgreSQL integration tests and verify the complete assignment against the PDF.
- Deploy to Vercel and provide the live URL and test accounts after the outstanding work is complete.
