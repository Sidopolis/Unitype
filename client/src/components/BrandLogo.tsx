import { Link } from "wouter";
import { useId } from "react";

/** Keep the supplied lettering and mark intact; map white ink to dark ink on light surfaces. */
export function BrandLogo({ small = false, tone = "light" }: { small?: boolean; tone?: "light" | "dark" }) {
  const filterId = `anitype-logo-${useId().replace(/:/g, "")}`;
  return (
    <Link
      href="/"
      aria-label="Anitype home"
      className={`anitype-brand anitype-brand-${tone}`}
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: small ? 122 : 142,
        height: small ? 42 : 48,
        flexShrink: 0,
      }}
    >
      <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: "absolute" }}>
        <filter id={filterId} colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 -.586 0 0 .726  0 -.271 0 0 .381  0 -1.2 0 0 1.36  0 0 0 1 0" />
        </filter>
      </svg>
      <img
        src="/assets/anitype_logo_hq_transparent.png"
        alt="Anitype"
        width={small ? 100 : 120}
        height={small ? 32 : 38}
        style={{ width: "100%", height: "100%", objectFit: "contain", filter: tone === "light" ? `url(#${filterId})` : undefined }}
      />
    </Link>
  );
}
