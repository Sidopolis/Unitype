import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "../../drizzle/auth-schema";

// The pool connects lazily, so this module can load before DATABASE_URL is set,
// for example when the Better Auth CLI reads this file to generate the schema.
const db = drizzle(process.env.DATABASE_URL ?? "postgres://localhost:5432/unset");

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    // Turn on email verification once the email provider is chosen (spec task 2.4).
    requireEmailVerification: false,
  },
  rateLimit: { enabled: true },
});
