import { ArrowLeft } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { Link } from "wouter";

export function AuthLayout({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="rangrez-app">
      <header className="site-header">
        <Link className="wordmark" href="/" aria-label="Rangrez home">
          <span className="wordmark-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span>rangrez</span>
        </Link>
        <Link className="quiet-link" href="/">
          <ArrowLeft size={15} /> Back to browsing
        </Link>
      </header>
      <main className="section-pad" style={{ paddingTop: 56, paddingBottom: 88 }}>
        <section className="paper-card route-card" style={{ maxWidth: 520, margin: "0 auto", padding: 32 }}>
          <div className="section-kicker">{eyebrow}</div>
          <h1 style={{ fontSize: "clamp(42px, 7vw, 64px)", marginBottom: 14 }}>{title}</h1>
          <p className="route-intro" style={{ fontSize: 14, marginBottom: 26 }}>{description}</p>
          {children}
          <p style={{ color: "var(--ink-soft)", fontSize: 11, lineHeight: 1.6, margin: "24px 0 0" }}>
            If email delivery is not configured locally, the verification or reset link is printed in the server terminal.
          </p>
        </section>
      </main>
    </div>
  );
}

export function AuthField({
  label,
  ...inputProps
}: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return (
    <label style={{ display: "grid", gap: 7, color: "var(--ink-soft)", fontSize: 12, fontWeight: 600 }}>
      {label}
      <input
        {...inputProps}
        style={{
          width: "100%",
          minHeight: 44,
          border: "1px solid var(--line)",
          borderRadius: 7,
          background: "var(--white)",
          color: "var(--ink)",
          padding: "10px 12px",
          font: "inherit",
          ...(inputProps.style ?? {}),
        }}
      />
    </label>
  );
}
