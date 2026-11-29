# Rangrez

Rangrez is a venue and live artist marketplace built with React, Vite, Express, tRPC, Drizzle, Neon PostgreSQL, and Better Auth. Customers can browse published partner records, create an event brief, request availability, and review a quote after an admin confirms the request. A development-only sandbox exercises payment and receipt screens; live payments are not configured.

## Local setup

1. Copy `.env.example` to `.env.local` and set the Neon pooled `DATABASE_URL`, direct `DATABASE_URL_UNPOOLED`, `BETTER_AUTH_SECRET`, and `BETTER_AUTH_URL=http://localhost:3000`. Keep secrets out of Git.
2. Install dependencies with `pnpm install` and start the app with `pnpm dev`. The default URL is `http://localhost:3000`.
3. Apply migrations to the intended **staging** database with `pnpm db:migrate` only after reviewing the connection target and the pending SQL. Migrations `0004_auth_admin` and `0005_partner_profiles` are local changes on this branch and may still be pending in Neon.
4. Sign up through `/signup`. With no Resend credentials in local development, verification and reset links appear in the server terminal. Production email needs `RESEND_API_KEY`, a verified sender domain, and `EMAIL_FROM`.
5. A trusted first admin must be assigned before `/admin/catalogue` can publish real venues/artists or review availability requests. This repository does not create an admin automatically. Enter only partner-approved details and rights-cleared audio previews.

Useful checks: `pnpm check`, `pnpm test`, and `pnpm build`. On Windows, the same scripts work through `npm run check`, `npm test`, and `npm run build`.

## Current limits

- The public catalogue reads PostgreSQL. It shows an empty state until real listings are created and published; it does not use the sample records in `shared/demo-catalogue.ts`.
- Booking mutations require a signed-in user and enforce plan ownership. A request remains pending until an admin marks it available or unavailable.
- The live customer flow stops after quote review. A payment gateway, verified webhook, receipts, and related audit/operations work are required before accepting real deposits. Sandbox payment is limited to local development.
- Audio playback appears only for an artist with an HTTPS recording URL and confirmed usage rights. No recording is bundled in the repository.
- Domain, deployment, backups/restore, monitoring, and legal reviews remain launch tasks. See `.kiro/specs/production-launch/tasks.md` and `.kiro/specs/production-launch/requirements.md`.
