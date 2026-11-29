import { afterEach, describe, expect, it, vi } from "vitest";
import { sendAuthEmail, sendEmail } from "./email";

const message = {
  to: "member@example.test",
  subject: "Confirm your Anitype email",
  text: "Confirm your email: https://example.test/verify?token=test-token",
  html: "<p>Confirm your email</p>",
};

describe("auth email delivery", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("fails safely in production when Resend configuration is missing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("EMAIL_FROM", "");

    await expect(sendEmail(message)).rejects.toThrow("RESEND_API_KEY and EMAIL_FROM must be set in production");
  });

  it("logs delivery failure without exposing provider errors or email content", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const secretDetails = "api_key=private token=private@example.test";

    await expect(sendAuthEmail("password reset", message, async () => {
      throw new Error(secretDetails);
    })).rejects.toThrow("Email delivery is temporarily unavailable. Please try again later.");

    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith("[Auth] password reset email delivery failed");
    expect(JSON.stringify(log.mock.calls)).not.toContain(secretDetails);
    expect(JSON.stringify(log.mock.calls)).not.toContain(message.to);
    expect(JSON.stringify(log.mock.calls)).not.toContain("test-token");
  });
});
