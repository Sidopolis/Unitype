import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { AuthField, AuthLayout } from "@/components/AuthLayout";
import { authClient, authErrorCode, authErrorMessage, safeReturnTo } from "@/lib/auth-client";

export default function Login() {
  const returnTo = safeReturnTo(window.location.search);
  const params = new URLSearchParams(window.location.search);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(
    params.get("verified") === "1"
      ? "Your email is verified. Sign in to continue."
      : params.get("passwordReset") === "1"
        ? "Your password was changed. Sign in with the new password."
        : "",
  );
  const [showResend, setShowResend] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    setNotice("");
    setShowResend(false);
    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
        callbackURL: returnTo,
      });
      if (result.error) {
        const message = authErrorMessage(result.error, "We couldn't sign you in. Check your details and try again.");
        setError(message);
        setShowResend(authErrorCode(result.error).toLowerCase().includes("email_not_verified") || /email.*not verified/i.test(message));
        return;
      }
      window.location.assign(returnTo);
    } catch (cause) {
      setError(authErrorMessage(cause, "We couldn't reach the sign-in service. Please try again."));
    } finally {
      setPending(false);
    }
  }

  async function resendVerification() {
    setResending(true);
    setError("");
    try {
      const callbackURL = `${window.location.origin}/login?verified=1&returnTo=${encodeURIComponent(returnTo)}`;
      const result = await authClient.sendVerificationEmail({ email: email.trim(), callbackURL });
      if (result.error) throw result.error;
      setNotice("If this email needs verification, a new link has been sent.");
    } catch (cause) {
      setError(authErrorMessage(cause, "We couldn't resend the verification email. Try again shortly."));
    } finally {
      setResending(false);
    }
  }

  return (
    <AuthLayout eyebrow="Your Anitype account" title="Welcome back" description="Sign in to continue planning your event and manage your bookings.">
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <AuthField label="Email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
        <AuthField label="Password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} />
        {error && <p role="alert" style={{ color: "var(--verm-dark)", fontSize: 12, margin: 0 }}>{error}</p>}
        {notice && <p role="status" style={{ color: "var(--ink-soft)", fontSize: 12, margin: 0 }}>{notice}</p>}
        <button className="primary-button full-width" type="submit" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </button>
        {showResend && <button className="link-button" type="button" onClick={resendVerification} disabled={resending}>
          {resending ? "Sending…" : "Resend verification email"}
        </button>}
      </form>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 12, marginTop: 20 }}>
        <Link className="link-button" href={`/reset-password?returnTo=${encodeURIComponent(returnTo)}`}>Forgot password?</Link>
        <Link className="link-button" href={`/signup?returnTo=${encodeURIComponent(returnTo)}`}>Create an account</Link>
      </div>
    </AuthLayout>
  );
}
