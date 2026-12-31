# Sales Order Workspace

A Next.js workspace for importing and exploring sales orders. The current foundation includes the application shell, database schema, and a minimal GraphQL endpoint.

## Local setup

1. Install Node.js 22 or later and npm.
2. Run `npm ci`.
3. Run `npm run dev` and open `http://localhost:3000`.
4. Run `npm run lint`, `npm run typecheck` and `npm test` to check the foundation.

## Database

The PostgreSQL schema is defined in `src/db/schema`. Generated migrations are in `src/db/migrations`. Run `npm run db:generate` after schema changes.

The schema stores monetary amounts as PostgreSQL numeric values. Order IDs and import batch numbers have uniqueness constraints to support duplicate handling and retries.

## Decisions

The interface uses shared theme tokens and reusable components. GraphQL resolvers are kept separate from the database definitions. Navigation tests cover the root and nested routes.

## Current scope

The import workflow, order queries, analytics, AI search, authentication and account administration are incomplete. Supabase and Vercel have not been connected or deployed. The application is not ready for submission.

## Next steps

Complete the remaining foundation requirements, then implement CSV processing and order exploration. Add the analytics and search features, expand tests, and verify deployment.
