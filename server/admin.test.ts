import { describe, expect, it } from "vitest";
import { adminProcedure, router } from "./_core/trpc";
import type { TrpcContext } from "./_core/context";

const probe = router({ inspect: adminProcedure.query(() => "allowed") });
function caller(role: "user" | "admin" | null) {
  return probe.createCaller({
    user: role ? { id: "auth-test", name: "Test", email: "test@example.com", role } : null,
  } as TrpcContext);
}
describe("admin access", () => {
  it("rejects guests and ordinary users", async () => {
    await expect(caller(null).inspect()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("user").inspect()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("allows an authenticated admin", async () => {
    expect(await caller("admin").inspect()).toBe("allowed");
  });
});
