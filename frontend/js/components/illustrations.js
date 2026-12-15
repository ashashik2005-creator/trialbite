/**
 * Consistent Original Duo-Tone SVG Illustrations (Bengaluru street & food motif).
 * Styled strictly with theme.css variables so Light Jaggery & Dark Jamun adapt natively.
 */

export const ILLUSTRATIONS = {
  emptyBasket: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <path d="M16 98 H164" stroke="var(--color-accent)" stroke-width="2" stroke-dasharray="4 7" stroke-linecap="round"/>
      <path d="M46 48 H134 L122 92 H58 L46 48 Z" fill="var(--bg-raised)" stroke="var(--text-main)" stroke-width="2.2" stroke-linejoin="round"/>
      <path d="M68 48 C68 30, 112 30, 112 48" stroke="var(--text-main)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="90" cy="70" r="10" fill="var(--link-text)" opacity="0.22"/>
      <circle cx="90" cy="70" r="4" fill="var(--color-accent)"/>
    </svg>`,
  noOrders: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <path d="M20 96 H160" stroke="var(--color-accent)" stroke-width="2" stroke-dasharray="4 7" stroke-linecap="round"/>
      <rect x="52" y="24" width="76" height="66" rx="10" fill="var(--bg-raised)" stroke="var(--text-main)" stroke-width="2.2"/>
      <path d="M68 44 H112 M68 58 H100 M68 72 H92" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="128" cy="78" r="14" fill="var(--color-accent)"/>
      <path d="M123 78l3.5 3.5 7-7" stroke="var(--text-on-saffron)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  noResults: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <circle cx="82" cy="54" r="28" fill="var(--bg-raised)" stroke="var(--text-main)" stroke-width="2.2"/>
      <path d="M103 75 L126 98" stroke="var(--link-text)" stroke-width="4" stroke-linecap="round"/>
      <path d="M72 48 Q82 40, 92 48" stroke="var(--color-accent)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="74" cy="60" r="2.5" fill="var(--text-muted)"/>
      <circle cx="90" cy="60" r="2.5" fill="var(--text-muted)"/>
    </svg>`,
  offline: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <path d="M46 58 A58 58 0 0 1 134 58" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M62 72 A38 38 0 0 1 118 72" stroke="var(--text-main)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="90" cy="88" r="5" fill="var(--color-accent)"/>
      <path d="M40 96 L140 24" stroke="var(--error-text)" stroke-width="2.6" stroke-linecap="round"/>
    </svg>`,
  notFound404: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <path d="M22 92 Q70 60, 98 84 T158 46" stroke="var(--color-accent)" stroke-width="2.5" stroke-dasharray="5 7" stroke-linecap="round"/>
      <circle cx="34" cy="84" r="5" fill="var(--link-text)"/>
      <path d="M150 32 L166 48 M166 32 L150 48" stroke="var(--error-text)" stroke-width="3" stroke-linecap="round"/>
    </svg>`,
  errorState: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <polygon points="90,22 146,96 34,96" fill="var(--bg-raised)" stroke="var(--error-text)" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M90 48 V70" stroke="var(--error-text)" stroke-width="3" stroke-linecap="round"/>
      <circle cx="90" cy="82" r="3" fill="var(--error-text)"/>
    </svg>`,
  successStamp: `
    <svg viewBox="0 0 180 120" width="160" height="106" fill="none" aria-hidden="true">
      <circle cx="90" cy="60" r="34" fill="var(--banner-success-bg)" stroke="var(--fresh-text)" stroke-width="2.6"/>
      <path d="M74 60 L85 71 L107 49" stroke="var(--fresh-text)" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  streetScene: `
    <svg viewBox="0 0 280 110" width="240" height="94" fill="none" aria-hidden="true">
      <path d="M12 94 H268" stroke="var(--color-accent)" stroke-width="2" stroke-dasharray="5 7" stroke-linecap="round"/>
      <!-- Bengaluru tree canopy -->
      <circle cx="52" cy="54" r="22" fill="var(--fresh-text)" opacity="0.24"/>
      <path d="M52 94 V58 M52 70 L42 60 M52 66 L62 56" stroke="var(--text-muted)" stroke-width="2.2" stroke-linecap="round"/>
      <!-- Auto silhouette -->
      <path d="M112 84 V60 C112 50, 122 46, 134 46 H162 L170 64 V84 H112 Z" fill="var(--bg-raised)" stroke="var(--text-main)" stroke-width="2"/>
      <rect x="122" y="54" width="24" height="12" rx="2" fill="var(--color-accent)" opacity="0.85"/>
      <circle cx="126" cy="86" r="6" fill="var(--text-main)"/>
      <circle cx="160" cy="86" r="6" fill="var(--text-main)"/>
      <!-- Kitchen counter building -->
      <rect x="196" y="42" width="56" height="52" rx="4" fill="var(--bg-raised)" stroke="var(--text-main)" stroke-width="2"/>
      <path d="M192 42 L224 24 L256 42 Z" fill="var(--link-text)" opacity="0.32" stroke="var(--link-text)" stroke-width="1.8"/>
    </svg>`,
};
