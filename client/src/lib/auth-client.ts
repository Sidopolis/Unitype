import { createAuthClient } from "better-auth/react";

// The app and Better Auth share an origin, so the browser sends the session
// cookie directly to /api/auth without a cross-origin cookie setup.
export const authClient = createAuthClient({
  fetchOptions: { credentials: "include" },
});

export function safeReturnTo(search: string): string {
  const value = new URLSearchParams(search).get("returnTo");
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}

export function authErrorMessage(error: unknown, fallback: string): string {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message;
  }
  return fallback;
}

export function authErrorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return "";
}
