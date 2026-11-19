import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../drizzle/auth-schema";
import { sendEmail } from "./email";

// The pool connects lazily, so this module can load before DATABASE_URL is set,
// for example when the Better Auth CLI reads this file to generate the schema.
const db = drizzle(process.env.DATABASE_URL ?? "postgres://localhost:5432/unset");

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    sendResetPassword: async ({ user, url }) => {
      // `void` keeps the response time the same whether or not the address exists.
      void sendEmail({
        to: user.email,
        subject: "Reset your Rangrez password",
        text: `Reset your password: ${url}\nIf you did not ask for this, ignore this email.`,
        html: `<p>Reset your password:</p><p><a href="${url}">Reset password</a></p><p>If you did not ask for this, ignore this email.</p>`,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    sendVerificationEmail: async ({ user, url }) => {
      void sendEmail({
        to: user.email,
        subject: "Confirm your Rangrez email",
        text: `Confirm your email to finish signing up: ${url}`,
        html: `<p>Confirm your email to finish signing up.</p><p><a href="${url}">Confirm email</a></p>`,
      });
    },
  },
  rateLimit: { enabled: true },
});
