import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { AuthField, AuthLayout } from "@/components/AuthLayout";
import { authClient, authErrorMessage, safeReturnTo } from "@/lib/auth-client";

export default function Signup() {
  const returnTo = safeReturnTo(window.location.search);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (password !== confirmPassword) {
      setError("The passwords don't match.");
      return;
    }
    setPending(true);
    try {
      const callbackURL = `${window.location.origin}/login?verified=1&returnTo=${encodeURIComponent(returnTo)}`;
      const result = await authClient.signUp.email({
        name: name.trim(),
        email: email.trim(),
        password,
        callbackURL,
      });
      if (result.error) {
        setError(authErrorMessage(result.error, "We couldn't create your account. Check your details and try again."));
        return;
      }
      setNotice("Account created. Check your email and verify your address before signing in.");
    } catch (cause) {
      setError(authErrorMessage(cause, "We couldn't reach the sign-up service. Please try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <AuthLayout eyebrow="Create your Rangrez account" title="Plan your next gathering" description="Create an account to save your event details and continue a booking later.">
      <form onSubmit={submit} style={{ display: "grid", gap: 16 }}>
        <AuthField label="Your name" type="text" autoComplete="name" required maxLength={120} value={name} onChange={event => setName(event.target.value)} />
        <AuthField label="Email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
        <AuthField label="Password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
        <AuthField label="Confirm password" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} />
        {error && <p role="alert" style={{ color: "var(--verm-dark)", fontSize: 12, margin: 0 }}>{error}</p>}
        {notice && <p role="status" style={{ color: "var(--ink-soft)", fontSize: 12, margin: 0 }}>{notice}</p>}
        <button className="primary-button full-width" type="submit" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </button>
      </form>
      <p style={{ fontSize: 12, color: "var(--ink-soft)", margin: "20px 0 0" }}>
        Already registered? <Link className="link-button" href={`/login?returnTo=${encodeURIComponent(returnTo)}`}>Sign in</Link>
      </p>
    </AuthLayout>
  );
}
