import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { AuthField, AuthLayout } from "@/components/AuthLayout";
import { authClient, authErrorMessage, safeReturnTo } from "@/lib/auth-client";

export default function ResetPassword() {
  const returnTo = safeReturnTo(window.location.search);
  const params = new URLSearchParams(window.location.search);
  const token = params.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    try {
      const result = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/reset-password?returnTo=${encodeURIComponent(returnTo)}`,
      });
      if (result.error) throw result.error;
      setNotice("If an account matches that email, a password reset link is on its way.");
    } catch (cause) {
      setError(authErrorMessage(cause, "We couldn't request a password reset. Please try again."));
    } finally {
      setPending(false);
    }
  }

  async function finishReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirmPassword) {
      setError("The passwords don't match.");
      return;
    }
    setPending(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw result.error;
      window.location.assign(`/login?passwordReset=1&returnTo=${encodeURIComponent(returnTo)}`);
    } catch (cause) {
      setError(authErrorMessage(cause, "This reset link is invalid or expired. Request a new one."));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout eyebrow="Account recovery" title={token ? "Choose a new password" : "Reset your password"} description={token ? "Choose a new password for your Rangrez account." : "Enter the email address on your account. We'll send a secure reset link if it matches."}>
      {token ? (
        <form onSubmit={finishReset} style={{ display: "grid", gap: 16 }}>
          <AuthField label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
          <AuthField label="Confirm new password" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} />
          {error && <p role="alert" style={{ color: "var(--verm-dark)", fontSize: 12, margin: 0 }}>{error}</p>}
          <button className="primary-button full-width" type="submit" disabled={pending}>
            {pending ? "Saving password…" : "Save new password"}
          </button>
        </form>
      ) : (
        <form onSubmit={requestReset} style={{ display: "grid", gap: 16 }}>
          <AuthField label="Email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
          {error && <p role="alert" style={{ color: "var(--verm-dark)", fontSize: 12, margin: 0 }}>{error}</p>}
          {notice && <p role="status" style={{ color: "var(--ink-soft)", fontSize: 12, margin: 0 }}>{notice}</p>}
          <button className="primary-button full-width" type="submit" disabled={pending}>
            {pending ? "Sending link…" : "Send reset link"}
          </button>
        </form>
      )}
      <p style={{ fontSize: 12, color: "var(--ink-soft)", margin: "20px 0 0" }}>
        Remembered it? <Link className="link-button" href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>Back to sign in</Link>
      </p>
    </AuthLayout>
  );
}
