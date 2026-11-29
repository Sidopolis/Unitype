# Production launch: tasks

Each task finishes with `pnpm check` and `pnpm test` passing. Do not start a task until the previous one is approved.

## Phase 0: Safety and decisions
- [x] 0.1 Commit all current uncommitted work to a local branch `wip/pre-postgres`. Do not push. Owner: you approve first.
- [x] 0.2 Confirm the exact list of Manus-specific files with a repo-wide search for `manus`, `MANUS_`, and `__MANUS_CONFIG__`. Update the design file if the list differs.
- [ ] 0.3 Choose the payment gateway, email provider, and hosting. Record each choice in `requirements.md`.

## Phase 1: PostgreSQL
- [~] 1.1 Create a PostgreSQL instance on the chosen host. Enable daily backups and point-in-time recovery. Record the connection string in the host's secret store.
- [x] 1.2 Install `pg` and `drizzle-orm/pg-core`. Remove `mysql2` if nothing else uses it.
- [x] 1.3 Convert `drizzle/schema.ts` to `pgTable`, `pgEnum`, and `integer`. Convert `drizzle/relations.ts`.
- [x] 1.4 Point `drizzle.config.ts` at `postgresql`. Generate a new baseline migration in `drizzle/migrations`.
- [x] 1.5 Update `server/db.ts` to use a `pg` Pool.
- [~] 1.6 Run the marketplace tests against a local PostgreSQL database. Fix failures.

## Phase 2: Better Auth
- [x] 2.1 Install `better-auth`. Create `server/_core/auth.ts` with the Drizzle adapter (`provider: "pg"`).
- [x] 2.2 Run `npx auth@latest generate` and save the output as `drizzle/auth-schema.ts`. Generate and run the migration.
- [x] 2.3 Mount the handler at `/api/auth/*` in `server/_core/index.ts` before tRPC.
- [~] 2.4 Email/password verification and Resend code implemented in 5edb2a5. Dev mode verified. Live delivery awaits RESEND_API_KEY, EMAIL_FROM and domain verification.
- [x] 2.5 Set cookie flags (httpOnly, Secure, SameSite=Lax). Set session expiry.
- [ ] 2.6 Add rate limits on sign-in and password reset.
- [~] 2.7 Better Auth session context and procedure guards implemented. Admin plugin and Render IP header configured locally. Apply/review 0004_auth_admin migration before running this auth configuration on staging; no account has been promoted.
- [~] 2.8 Write tests: sign-up, verification required, sign-in, sign-out, rate limit, admin-only route rejects a normal user.

## Phase 3: Login screens
- [ ] 3.1 Create `client/src/lib/auth-client.ts`.
- [ ] 3.2 Create `Login.tsx`, `Signup.tsx`, `ResetPassword.tsx` with clear error messages.
- [ ] 3.3 Replace `ManusDialog.tsx` with `LoginDialog.tsx`. Update `SiteChrome.tsx` account button.
- [ ] 3.4 Update `const.ts` and `main.tsx` to remove Manus login code.
- [ ] 3.5 Add `Account.tsx` to show the user's own bookings.

## Phase 4: Remove Manus
- [ ] 4.1 Delete the Manus-only files listed as REMOVED in the design, one at a time, after a search confirms nothing imports them.
- [ ] 4.2 Remove `window.__MANUS_CONFIG__` usage and `platform.d.ts`.
- [ ] 4.3 Rewrite `env.ts` and `.env.example` with the new variable names only.
- [ ] 4.4 Update `platform.test.ts` and `auth.logout.test.ts`.

## Phase 5: Storage and maps
- [ ] 5.1 Create a private R2 bucket. Set CORS for the production origin only.
- [ ] 5.2 Rewrite `server/storage.ts` to return presigned PUT URLs with a 5-minute expiry.
- [ ] 5.3 Test: expired URL is rejected, wrong user ID prefix is rejected, oversized file is rejected.
- [ ] 5.4 Replace `Map.tsx` with the Maps Embed iframe. Restrict the key to the app's domain.

## Phase 6: Payments and receipts
- [ ] 6.1 Implement `server/payments.ts` for the chosen gateway in test mode only.
- [ ] 6.2 Implement `server/webhooks.ts` with signature verification and replay protection.
- [ ] 6.3 Confirm a booking only from a verified webhook. Test a forged webhook is rejected.
- [ ] 6.4 Implement `server/receipts.ts` with sequential invoice numbers, PDF generation, and email.
- [ ] 6.5 Disable the sandbox payment path when `NODE_ENV=production`.

## Phase 7: Admin and audit
- [ ] 7.1 Implement `server/audit.ts` and call it on every refund, cancellation, and admin change.
- [ ] 7.2 Create `Admin.tsx` with bookings, payments, webhook events, and refund actions.
- [ ] 7.3 Test that a non-admin cannot reach admin procedures.

## Phase 8: Operations and launch
- [ ] 8.1 Add security headers and CORS for the production origin.
- [ ] 8.2 Add error tracking, uptime checks, and alerts for failed payments and webhooks.
- [ ] 8.3 Run one full restore test from backup into a scratch database.
- [ ] 8.4 Deploy to staging. Run the full booking journey with gateway test mode.
- [ ] 8.5 Have the legal pages reviewed. Remove sandbox and demo labels from production.
- [ ] 8.6 Switch to production keys and run one real small payment you refund yourself.
- [ ] 8.7 Launch.
