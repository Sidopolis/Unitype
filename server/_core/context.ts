import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "./auth";

// The signed-in customer, from the Better Auth session. `id` is the text ID
// stored in the Better Auth `user` table.
// role defaults to "user". It becomes "admin" only after the Better Auth admin plugin sets it.
export type AuthUser = { id: string; email: string; name: string | null; role: "user" | "admin" };

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  user: AuthUser | null;
};

export async function createContext(
  opts: CreateExpressContextOptions
): Promise<TrpcContext> {
  let user: AuthUser | null = null;

  try {
    const session = await auth.api.getSession({ headers: fromNodeHeaders(opts.req.headers) });
    if (session) {
      const role = (session.user as { role?: string | null }).role === "admin" ? "admin" : "user";
      user = { id: session.user.id, email: session.user.email, name: session.user.name ?? null, role };
    }
  } catch {
    // Authentication is optional for public procedures.
    user = null;
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
  };
}
