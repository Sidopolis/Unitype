import { ArrowLeft } from "lucide-react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { Link } from "wouter";
import { BrandLogo } from "./BrandLogo";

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
    <div className="anitype-app">
      <header className="site-header">
        <BrandLogo />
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
