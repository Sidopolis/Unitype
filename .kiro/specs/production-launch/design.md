# Production launch: design

## Stack after the change
- Client: React, Vite, Wouter, tRPC client, Better Auth client (new).
- Server: Express, tRPC, Better Auth (new), Drizzle ORM with `pg` driver.
- Database: PostgreSQL. Migrations in `drizzle/migrations`.
- Storage: Cloudflare R2 through the AWS S3 SDK (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`).
- Email: provider chosen in the open decisions, behind one `server/_core/email.ts` function.

## Target file tree
Files marked NEW are created. Files marked CHANGED keep their current path. Files marked REMOVED are deleted once nothing imports them.

```
rangrez/
├─ .env.example                          CHANGED  new variable names only
├─ drizzle.config.ts                     CHANGED  dialect: "postgresql"
├─ package.json                          CHANGED  remove Manus-only packages; add better-auth, pg, S3 SDK
├─ vite.config.ts                        CHANGED  remove Manus plugins if present
├─ vitest.config.ts                      unchanged
├─ Dockerfile                            unchanged
├─ client/
│  ├─ index.html                         CHANGED  remove Manus scripts
│  ├─ public/
│  │  ├─ __manus__/debug-collector.js    REMOVED
│  │  └─ manus-routes.json               REMOVED
│  └─ src/
│     ├─ main.tsx                        CHANGED  remove sessionStorage manus-cookie hack
│     ├─ App.tsx                         CHANGED  add /login, /signup, /reset routes
│     ├─ const.ts                        CHANGED  startLogin() replaced by auth client calls
│     ├─ platform.d.ts                   REMOVED  window.__MANUS_CONFIG__ type
│     ├─ lib/
│     │  ├─ auth-client.ts              NEW      createAuthClient() from better-auth/react
│     │  ├─ trpc.ts                     unchanged
│     │  ├─ session.ts                  unchanged (booking session, not login)
│     │  ├─ demo-data.ts                CHANGED  not used in production builds
│     │  └─ utils.ts                    unchanged
│     ├─ components/
│     │  ├─ ManusDialog.tsx             REMOVED
│     │  ├─ LoginDialog.tsx             NEW      email/password form, shows verification notice
│     │  ├─ Map.tsx                     CHANGED  Maps Embed iframe, no Manus config
│     │  ├─ SiteChrome.tsx              CHANGED  account button opens login or account menu
│     │  ├─ DashboardLayout.tsx         CHANGED  uses auth client session
│     │  └─ ui/                         unchanged
│     └─ pages/
│        ├─ Login.tsx                   NEW
│        ├─ Signup.tsx                  NEW
│        ├─ ResetPassword.tsx           NEW
│        ├─ Account.tsx                NEW      bookings for signed-in user
│        ├─ Admin.tsx                  NEW      bookings, payments, webhooks, refunds
│        ├─ BookingPage.tsx            CHANGED  payment step calls real gateway
│        └─ (other pages)              unchanged
├─ server/
│  ├─ auth.logout.test.ts               CHANGED  test Better Auth sign-out
│  ├─ platform.test.ts                  CHANGED  test env validation, no Manus names
│  ├─ marketplace.test.ts               CHANGED  Postgres test database
│  ├─ marketplace.ts                    CHANGED  ownership checks, server-side amounts
│  ├─ routers.ts                        CHANGED  add account, admin, receipt routers
│  ├─ db.ts                             CHANGED  pg Pool + drizzle(pool)
│  ├─ storage.ts                        CHANGED  R2 presigned URLs
│  ├─ payments.ts                       NEW      gateway client (after gateway chosen)
│  ├─ webhooks.ts                       NEW      signed webhook route + replay check
│  ├─ receipts.ts                       NEW      invoice number, PDF, email
│  ├─ audit.ts                          NEW      audit log writer
│  └─ _core/
│     ├─ index.ts                       CHANGED  mount /api/auth/*, security headers, rate limits
│     ├─ auth.ts                        NEW      betterAuth() config (Postgres adapter)
│     ├─ context.ts                     CHANGED  read session from Better Auth
│     ├─ env.ts                         CHANGED  typed env, no MANUS_* names
│     ├─ email.ts                       NEW      single send function
│     ├─ trpc.ts                        CHANGED  protectedProcedure, adminProcedure
│     ├─ sdk.ts                         REMOVED  Manus session signing
│     ├─ oauth.ts                       REMOVED  Manus OAuth callback
│     ├─ cookies.ts                     REMOVED  replaced by Better Auth cookies
│     ├─ storageProxy.ts               REMOVED  Manus storage proxy
│     ├─ dataApi.ts                    REMOVED  Manus data API
│     ├─ imageGeneration.ts            REMOVED  Manus image API (unless a feature needs it)
│     ├─ llm.ts                        REMOVED  Manus LLM API (unless a feature needs it)
│     ├─ voiceTranscription.ts         REMOVED  Manus voice API
│     ├─ notification.ts              REMOVED  replaced by email.ts
│     ├─ map.ts                        REMOVED  replaced by Maps Embed
│     ├─ publicConfig.ts               REMOVED  Manus window config
│     ├─ heartbeat.ts                  REVIEW   keep only if it is a health check
│     ├─ systemRouter.ts               CHANGED  health endpoint only
│     ├─ vite.ts                       unchanged (dev server wiring)
│     └─ types/manusTypes.ts           REMOVED
├─ shared/
│  ├─ const.ts                         CHANGED  cookie name from Better Auth
│  ├─ types.ts                         CHANGED  remove Manus types
│  ├─ demo-catalogue.ts                unchanged  (demo data, not used in production)
│  └─ _core/errors.ts                  unchanged
├─ drizzle/
│  ├─ schema.ts                        CHANGED  pgTable/pgEnum for app tables
│  ├─ auth-schema.ts                   NEW      generated by `npx auth@latest generate`
│  ├─ relations.ts                     CHANGED  pg relations
│  └─ migrations/                      NEW      fresh PostgreSQL baseline
└─ .kiro/specs/production-launch/      NEW      this spec
```

Files that are unrelated to this change are not listed. Task 1 confirms the exact list by searching the repo for `manus`, `MANUS_`, and `__MANUS_CONFIG__` before any file is removed.

## Key design points

### Auth
- `server/_core/auth.ts`: `betterAuth({ database: drizzleAdapter(db, { provider: "pg", schema }), emailAndPassword: { enabled: true, requireEmailVerification: true }, session: { cookieCache: ... }, rateLimit: ... })`.
- Mounted in Express before tRPC so `/api/auth/*` is handled first. Express v5 uses the `/api/auth/*splat` route pattern.
- `context.ts` calls `auth.api.getSession({ headers })` and attaches `user` to the tRPC context.
- Admin role: `user.role` column, checked in `adminProcedure`.

### Database
- `drizzle/schema.ts` converts `mysqlTable` to `pgTable`, `mysqlEnum` to `pgEnum`, and `int` to `integer`. Money stays in integer paise.
- Old MySQL migrations are kept in git history and removed from the working tree. A new baseline is generated from the PostgreSQL schema.
- The existing demo data is not migrated. It is recreated by a seed script if needed.

### Payments
- The amount comes from the `quotes` row on the server. The browser sends only the quote ID.
- Idempotency key is required on payment creation and stored with a unique constraint.
- Webhook handler verifies the gateway signature before any database write.

### Storage
- `storage.ts` returns a presigned PUT URL for `users/<userId>/<uuid>.<ext>`, valid for 5 minutes.
- Bucket is private. CORS allows only the production origin.

### Maps
- `Map.tsx` renders an `<iframe>` with the Maps Embed URL. The API key is restricted by HTTP referrer.

## Safety rules for implementation
1. Commit the current uncommitted work to a local branch before any change. Do not push.
2. Each task ends with `pnpm check` and `pnpm test` passing.
3. No file is deleted until a search shows nothing imports it.
4. The MySQL database is not changed. The PostgreSQL database is a new instance.

## Task 0.2 findings (repo search for Manus references)
Files that reference Manus and are not yet in the target tree above:
- `app.config.ts`: logo URL hosted on `files.manuscdn.com`. Replace with our own asset.
- `vite.config.ts`: Manus debug-collector plugin, public platform config plugin, and `allowedHosts` for `.manus*` domains. Remove the Manus plugins and hosts.
- `client/src/lib/demo-data.ts`: hero and artist images served from `/manus-storage/...`. Replace with bundled images or R2 URLs.
- `shared/const.ts`: comment and `OAUTH_STATE_COOKIE` for Manus OAuth. Remove.
- `README.md`: says the app uses MySQL and mentions a managed Manus preview. Update for PostgreSQL and the new setup.
- `template.json`: references the `manus-ai/manus-sandbox` template repo. Keep or remove after review.
- `.gitignore`, `.dockerignore`: Manus entries are harmless. Leave them.
- `client/public/__manus__/debug-collector.js` and `.manus-logs/`: remove. `.manus-logs/` is local log output.

## Phase 1 database decision
PostgreSQL host: Neon (serverless Postgres).
- Free plan: $0, permanent, no card. History window is 6 hours, 1 GB storage per project, and it suspends compute after 100 CU-hours. Use it for staging only.
- Launch plan: pay for what you use, no monthly minimum. History window up to 7 days, scheduled snapshots at $0.09/GB-month, instant restore at $0.20/GB-month. Neon's own estimate for a small database is about $15/month.
- Neon's pricing page is dated 2026-11-04. Re-check it before you sign up.
- Neon provides the database only. The app's server host is a separate decision.
