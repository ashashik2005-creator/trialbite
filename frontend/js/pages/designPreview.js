/**
 * Development-only Visual Design Direction Preview (/design-preview).
 * Interactive HTML/CSS mockups of Login, Home Top, and Restaurant Menu
 * across 3 palettes (Chilli & Pistachio, Mango Lassi & Curry Leaf, Jamun & Jaggery),
 * each with independent Light and Dark themes and palette-matched photo grading.
 */

const LINE_ICONS = {
  pin: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-6-5.3-6-10.5a6 6 0 1 1 12 0C18 15.7 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.2"/></svg>`,
  search: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  bag: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8h12l1 12H5L6 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>`,
  clock: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>`,
  star: `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2.5 14.9 8.6 21.5 9.5 16.7 14.1 17.9 20.7 12 17.5 6.1 20.7 7.3 14.1 2.5 9.5 9.1 8.6"/></svg>`,
  heart: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9-9.5A5.2 5.2 0 0 1 12 6.8 5.2 5.2 0 0 1 21 11c-1.5 4.8-9 9.5-9 9.5z"/></svg>`,
  back: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`,
  eye: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.5"/></svg>`,
  chevronDown: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`,
  sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  moon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z"/></svg>`,
  plate: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/></svg>`,
  flame: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c3 3.5 5 6.5 5 9.8A5 5 0 0 1 7 12.8c0-2 1-3.8 2.2-5.2.3 1.4 1.2 2.2 2.3 2.5C11.2 7.8 11.4 5.4 12 3z"/></svg>`,
  cup: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h11v6a5.5 5.5 0 0 1-11 0V8z"/><path d="M16 9.5h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8.5 4.5c0-1 1-1.5 1-2.5M12.5 4.5c0-1 1-1.5 1-2.5"/></svg>`,
};

const PALETTES = {
  A: {
    name: "A · Chilli & Pistachio",
    gradeDesc: "Warm spice, toasted crust contrast, slightly boosted reds & golds",
    photoFilter: "sepia(0.08) saturate(1.12) contrast(1.04) brightness(1.01)",
    light: {
      canvas: "#FFF3E3",
      surface: "#FFFFFF",
      raised: "#FFE6C7",
      ink: "#2B1A12",
      muted: "#6E5245",
      primary: "#C8321E",
      primaryHover: "#A82615",
      primaryText: "#C8321E",
      primaryTextOnRaised: "#B32816",
      accent: "#F2A900",
      onAccent: "#2B1A12",
      freshFill: "#7FA650",
      freshText: "#3E6620",
      bandBg: "#4A1626",
      bandInk: "#FFF3E3",
      bandMuted: "#E5C6B8",
      border: "rgba(43, 26, 18, 0.12)",
      shadow: "0 12px 28px rgba(43, 26, 18, 0.08)",
    },
    dark: {
      canvas: "#1D0F14",
      surface: "#2B161E",
      raised: "#391F28",
      ink: "#FFF3E3",
      muted: "#DEC5BA",
      primary: "#C8321E",
      primaryHover: "#DB3D28",
      primaryText: "#F0806E",
      primaryTextOnRaised: "#F0806E",
      accent: "#F2A900",
      onAccent: "#2B1A12",
      freshFill: "#7FA650",
      freshText: "#9AC466",
      bandBg: "#14090D",
      bandInk: "#FFF3E3",
      bandMuted: "#DEC5BA",
      border: "rgba(255, 243, 227, 0.13)",
      shadow: "0 16px 36px rgba(0, 0, 0, 0.42)",
    },
  },
  B: {
    name: "B · Mango Lassi & Curry Leaf",
    gradeDesc: "Sunlit mango golden warmth, lively leafy greens, airy daylight feel",
    photoFilter: "sepia(0.05) saturate(1.14) hue-rotate(-3deg) contrast(1.02) brightness(1.02)",
    light: {
      canvas: "#FFF1CC",
      surface: "#FFFFFF",
      raised: "#FFE3A3",
      ink: "#17261D",
      muted: "#4E6153",
      primary: "#1F5D3A",
      primaryHover: "#174A2E",
      primaryText: "#1F5D3A",
      primaryTextOnRaised: "#1F5D3A",
      accent: "#FF8A1F",
      onAccent: "#17261D",
      freshFill: "#1F5D3A",
      freshText: "#1F5D3A",
      chilliText: "#B82A14",
      bandBg: "#123D27",
      bandInk: "#FFF1CC",
      bandMuted: "#C3D4BE",
      border: "rgba(23, 38, 29, 0.12)",
      shadow: "0 12px 28px rgba(23, 38, 29, 0.08)",
    },
    dark: {
      canvas: "#0F2318",
      surface: "#173424",
      raised: "#204531",
      ink: "#FFF1CC",
      muted: "#C3D4BE",
      primary: "#1F5D3A",
      primaryHover: "#287349",
      primaryText: "#7FD19C",
      primaryTextOnRaised: "#7FD19C",
      accent: "#FF8A1F",
      onAccent: "#17261D",
      freshFill: "#7FD19C",
      freshText: "#7FD19C",
      chilliText: "#FA7A65",
      bandBg: "#0A1810",
      bandInk: "#FFF1CC",
      bandMuted: "#C3D4BE",
      border: "rgba(255, 241, 204, 0.13)",
      shadow: "0 16px 36px rgba(0, 0, 0, 0.42)",
    },
  },
  C: {
    name: "C · Jamun & Jaggery",
    gradeDesc: "Velvet evening bistro tone, deep shadows, rich jaggery caramel highlights",
    photoFilter: "sepia(0.10) saturate(1.04) contrast(1.07) brightness(0.96)",
    light: {
      canvas: "#FDF4EA",
      surface: "#FFFFFF",
      raised: "#F6DFD2",
      ink: "#2A1220",
      muted: "#69495A",
      primary: "#B62A46", // Deepened from #E0506A so #FFFFFF text meets 6.16:1 (>= 4.5:1)
      primaryHover: "#9A223A",
      primaryText: "#B62A46",
      primaryTextOnRaised: "#B62A46",
      accent: "#E7A94B",
      onAccent: "#2A1220",
      freshFill: "#9CC27A",
      freshText: "#3A6B29",
      bandBg: "#2A1220",
      bandInk: "#FFEFD9",
      bandMuted: "#DBBFCF",
      border: "rgba(42, 18, 32, 0.12)",
      shadow: "0 12px 28px rgba(42, 18, 32, 0.08)",
    },
    dark: {
      canvas: "#2A1220",
      surface: "#3A1B2E",
      raised: "#4A243B",
      ink: "#FFEFD9",
      muted: "#DBBFCF",
      primary: "#B62A46", // Deepened for white text 6.16:1 (raw #E0506A was 3.80:1)
      primaryHover: "#C93553",
      primaryText: "#EA7389",
      primaryTextOnRaised: "#EA7389",
      accent: "#E7A94B",
      onAccent: "#170A12",
      freshFill: "#9CC27A",
      freshText: "#9CC27A",
      bandBg: "#170A12",
      bandInk: "#FFEFD9",
      bandMuted: "#DBBFCF",
      border: "rgba(255, 239, 217, 0.13)",
      shadow: "0 16px 36px rgba(10, 4, 8, 0.48)",
    },
  },
};

function scooterTrailSvg(accentHex, inkHex) {
  return `
    <svg class="dp-scooter-scene" viewBox="0 0 380 86" fill="none" aria-hidden="true">
      <path d="M10 72 H370" stroke="rgba(255,243,227,0.22)" stroke-width="1.5" stroke-linecap="round" />
      <path class="dp-trail-path" d="M18 68 C 85 68, 128 32, 206 46 S 300 66, 360 36" stroke="${accentHex}" stroke-width="2" stroke-dasharray="5 7" stroke-linecap="round" />
      <g transform="translate(215, 16)">
        <circle cx="14" cy="36" r="7.5" stroke="${inkHex}" stroke-width="2.2" fill="#1B1814" />
        <circle cx="50" cy="36" r="7.5" stroke="${inkHex}" stroke-width="2.2" fill="#1B1814" />
        <path d="M14 36 L26 22 H42 L50 36" stroke="${inkHex}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="7" y="10" width="18" height="13" rx="3" fill="${accentHex}" stroke="${inkHex}" stroke-width="1.5" />
        <circle cx="38" cy="11" r="4.5" fill="${accentHex}" />
        <path d="M35 16 L44 22" stroke="${inkHex}" stroke-width="2" stroke-linecap="round" />
      </g>
      <circle cx="360" cy="36" r="4.5" fill="${accentHex}" />
    </svg>
  `;
}

const BASE_CSS = `
  <style id="designPreviewStyles">
    .dp-root {
      --dp-font-display: "Fraunces", Georgia, serif;
      --dp-font-sans: "Plus Jakarta Sans", system-ui, -apple-system, sans-serif;
      font-family: var(--dp-font-sans);
      background: var(--dp-canvas);
      color: var(--dp-ink);
      min-height: 100dvh;
      padding: 84px 16px 64px;
    }
    .dp-container { max-width: 1200px; margin: 0 auto; display: grid; gap: 36px; }
    .dp-toolbar {
      display: flex; flex-wrap: wrap; gap: 14px; align-items: center; justify-content: space-between;
      background: var(--dp-surface); border: 1px solid var(--dp-border); border-radius: 16px;
      padding: 18px 20px; box-shadow: var(--dp-shadow);
    }
    .dp-display {
      font-family: var(--dp-font-display); font-weight: 600;
      letter-spacing: -0.025em; line-height: 1.02; margin: 0;
    }
    .dp-display em { font-style: italic; font-weight: 500; }
    .dp-btn-switch-group { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .dp-pill-btn {
      display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px;
      border-radius: 999px; border: 1px solid var(--dp-border); background: var(--dp-raised);
      color: var(--dp-ink); font-weight: 600; font-size: 0.84rem; cursor: pointer;
    }
    .dp-pill-btn.active {
      background: var(--dp-primary); color: #FFFFFF; border-color: var(--dp-primary);
    }
    .dp-swatch-row { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
    .dp-swatch-chip {
      display: inline-flex; align-items: center; gap: 6px; font-size: 0.76rem; font-weight: 600;
      padding: 4px 10px; border-radius: 999px; border: 1px solid var(--dp-border); background: var(--dp-raised);
    }
    .dp-swatch-dot { width: 12px; height: 12px; border-radius: 50%; border: 1px solid rgba(0,0,0,0.18); }
    .dp-section-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; margin-bottom: 12px; flex-wrap: wrap; }
    .dp-eyebrow {
      font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em;
      color: var(--dp-link-text); margin: 0 0 6px;
    }
    .dp-frame {
      background: var(--dp-canvas); color: var(--dp-ink);
      border: 1px solid var(--dp-border); border-radius: 24px;
      overflow: hidden; box-shadow: var(--dp-shadow);
      transition: max-width 220ms cubic-bezier(0.22, 1, 0.36, 1);
      margin: 0 auto; width: 100%;
    }
    .dp-frame.is-phone { max-width: 360px; }
    .dp-frame.is-desktop { max-width: 1120px; }
    .dp-photo-grade {
      filter: var(--dp-photo-filter);
      object-fit: cover; display: block;
    }

    /* SCREEN 1: AUTH */
    .dp-auth-grid { display: grid; grid-template-columns: 1.05fr 0.95fr; min-height: 520px; }
    .dp-auth-visual {
      position: relative; background: var(--dp-band-bg); color: var(--dp-band-ink);
      display: flex; flex-direction: column; justify-content: flex-end;
      overflow: hidden; min-height: 440px;
    }
    .dp-auth-visual img { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.64; }
    .dp-auth-scrim {
      position: relative; z-index: 2; padding: 28px;
      background: linear-gradient(180deg, rgba(16,10,12,0.16) 0%, rgba(16,10,12,0.90) 74%);
    }
    .dp-auth-form-col {
      background: var(--dp-surface); padding: 36px 32px;
      display: flex; flex-direction: column; justify-content: center; gap: 16px;
    }
    .dp-input-box {
      width: 100%; min-height: 48px; padding: 0 14px; font-size: 16px; font-family: inherit;
      border-radius: 10px; border: 1px solid var(--dp-border);
      background: var(--dp-raised); color: var(--dp-ink); box-sizing: border-box;
    }
    .dp-primary-cta {
      display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      min-height: 48px; padding: 0 20px; width: 100%; border-radius: 999px; border: none;
      background: var(--dp-primary); color: #FFFFFF; font-weight: 700; font-size: 0.96rem; cursor: pointer;
    }
    .dp-frame.is-phone .dp-auth-grid { grid-template-columns: 1fr; min-height: auto; }
    .dp-frame.is-phone .dp-auth-visual { min-height: 230px; }
    .dp-frame.is-phone .dp-auth-form-col {
      margin-top: -22px; position: relative; z-index: 3;
      border-radius: 24px 24px 0 0; padding: 24px 16px;
    }

    @keyframes dpDashMove { to { stroke-dashoffset: -48; } }
    .dp-trail-path { animation: dpDashMove 2.4s linear infinite; }
    @media (prefers-reduced-motion: reduce) {
      .dp-trail-path { animation: none; }
    }

    /* SCREEN 2: HOME TOP */
    .dp-home-topbar {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      padding: 14px 20px; border-bottom: 1px solid var(--dp-border);
      background: var(--dp-surface); flex-wrap: wrap;
    }
    .dp-home-hero {
      display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 28px; padding: 28px 20px 24px;
      align-items: center;
    }
    .dp-frame.is-phone .dp-home-hero { grid-template-columns: 1fr; padding: 20px 16px; }
    .dp-bleed-row {
      display: flex; gap: 14px; overflow-x: auto; padding: 4px 20px 16px;
      scroll-snap-type: x mandatory; scrollbar-width: none;
    }
    .dp-bleed-card {
      flex: 0 0 220px; scroll-snap-align: start; background: var(--dp-surface);
      border: 1px solid var(--dp-border); border-radius: 16px; overflow: hidden;
    }
    .dp-bleed-card img { width: 100%; height: 155px; }
    .dp-cuisine-row {
      display: flex; gap: 14px; overflow-x: auto; padding: 8px 20px 20px; scrollbar-width: none;
    }
    .dp-cuisine-item {
      flex: 0 0 auto; display: flex; flex-direction: column; align-items: center; gap: 8px;
      min-width: 72px; font-size: 0.78rem; font-weight: 600; text-align: center;
    }
    .dp-cuisine-circle {
      width: 56px; height: 56px; border-radius: 50%; display: grid; place-items: center;
      background: var(--dp-raised); border: 1px solid var(--dp-border); color: var(--dp-ink);
    }
    .dp-contrast-strip {
      background: var(--dp-band-bg); color: var(--dp-band-ink);
      padding: 20px; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px;
    }
    .dp-dotted-divider { border: 0; border-top: 2px dashed var(--dp-border); margin: 0 20px; }

    /* SCREEN 3: MENU */
    .dp-menu-banner { position: relative; height: 220px; overflow: hidden; background: var(--dp-band-bg); }
    .dp-menu-banner img { width: 100%; height: 100%; opacity: 0.88; }
    .dp-menu-back {
      position: absolute; top: 14px; left: 14px; width: 44px; height: 44px; border-radius: 50%;
      background: var(--dp-surface); color: var(--dp-ink); display: grid; place-items: center;
      border: 1px solid var(--dp-border);
    }
    .dp-menu-head-card {
      margin: -28px 16px 0; position: relative; z-index: 2; background: var(--dp-surface);
      border: 1px solid var(--dp-border); border-radius: 20px; padding: 18px 20px; box-shadow: var(--dp-shadow);
    }
    .dp-cat-tabs {
      display: flex; gap: 8px; padding: 14px 16px; border-bottom: 1px solid var(--dp-border); overflow-x: auto;
    }
    .dp-dish-row {
      display: flex; justify-content: space-between; gap: 14px; padding: 16px;
      border-bottom: 1px solid var(--dp-border); align-items: center;
    }
    .dp-dish-thumb {
      width: 112px; height: 84px; border-radius: 12px; overflow: hidden; flex-shrink: 0;
    }
    .dp-dish-thumb img { width: 100%; height: 100%; }
    .dp-stepper-pill {
      display: inline-flex; align-items: center; gap: 12px; min-height: 44px; padding: 0 12px;
      border-radius: 999px; background: var(--dp-primary); color: #FFFFFF; font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .dp-add-btn {
      min-height: 44px; min-width: 84px; border-radius: 999px; border: 1.5px solid var(--dp-primary);
      background: var(--dp-surface); color: var(--dp-primary-raised-text); font-weight: 700; cursor: pointer;
    }
    .dp-sticky-bag-bar {
      background: var(--dp-band-bg); color: var(--dp-band-ink); padding: 12px 18px;
      display: flex; justify-content: space-between; align-items: center; gap: 12px;
    }
    .dp-tabular { font-variant-numeric: tabular-nums; }
  </style>
`;

export function renderDesignPreviewPage(root) {
  document.title = "TrailBite — 3-Palette Design Preview";

  if (!document.getElementById("frauncesPreviewFont")) {
    const link = document.createElement("link");
    link.id = "frauncesPreviewFont";
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,500;0,9..144,600;0,9..144,700;1,9..144,500&display=swap";
    document.head.appendChild(link);
  }

  let activePalette = "A"; // A, B, C
  let previewTheme = "light"; // Light is primary; Dark is designed independently per palette
  let viewport = "phone";

  const render = () => {
    const pal = PALETTES[activePalette];
    const t = pal[previewTheme];
    const frameCls = viewport === "phone" ? "dp-frame is-phone" : "dp-frame is-desktop";
    const cssVars = [
      `--dp-canvas:${t.canvas}`,
      `--dp-surface:${t.surface}`,
      `--dp-raised:${t.raised}`,
      `--dp-ink:${t.ink}`,
      `--dp-muted:${t.muted}`,
      `--dp-primary:${t.primary}`,
      `--dp-link-text:${t.primaryText}`,
      `--dp-primary-raised-text:${t.primaryTextOnRaised}`,
      `--dp-accent:${t.accent}`,
      `--dp-on-accent:${t.onAccent}`,
      `--dp-fresh:${t.freshText}`,
      `--dp-band-bg:${t.bandBg}`,
      `--dp-band-ink:${t.bandInk}`,
      `--dp-band-muted:${t.bandMuted}`,
      `--dp-border:${t.border}`,
      `--dp-shadow:${t.shadow}`,
      `--dp-photo-filter:${pal.photoFilter}`,
    ].join(";");

    root.innerHTML = `
      ${BASE_CSS}
      <div class="dp-root" style="${cssVars}">
        <div class="dp-container">
          <!-- Controls Header -->
          <div class="dp-toolbar">
            <div>
              <p class="dp-eyebrow">STEP 0 · PALETTE &amp; LAYOUT PREVIEW (DEV ONLY)</p>
              <h1 class="dp-display" style="font-size:clamp(1.5rem,3vw,2.15rem);">
                ${pal.name.split("·")[1].trim()} <em>Preview</em>
              </h1>
              <p style="margin:6px 0 0;color:var(--dp-muted);font-size:0.86rem;">
                Photo grading: ${pal.gradeDesc}
              </p>
              <div class="dp-swatch-row">
                <span class="dp-swatch-chip"><span class="dp-swatch-dot" style="background:${t.canvas};"></span>Base ${t.canvas}</span>
                <span class="dp-swatch-chip"><span class="dp-swatch-dot" style="background:${t.surface};"></span>Surface ${t.surface}</span>
                <span class="dp-swatch-chip"><span class="dp-swatch-dot" style="background:${t.primary};"></span>Primary ${t.primary}</span>
                <span class="dp-swatch-chip"><span class="dp-swatch-dot" style="background:${t.accent};"></span>Accent ${t.accent}</span>
                <span class="dp-swatch-chip"><span class="dp-swatch-dot" style="background:${t.bandBg};"></span>Band ${t.bandBg}</span>
              </div>
            </div>

            <div style="display:grid;gap:8px;justify-items:end;">
              <div class="dp-btn-switch-group">
                ${["A", "B", "C"]
                  .map(
                    (key) => `
                  <button type="button" class="dp-pill-btn ${activePalette === key ? "active" : ""}" data-dp-pal="${key}">
                    ${PALETTES[key].name}
                  </button>`
                  )
                  .join("")}
              </div>
              <div class="dp-btn-switch-group">
                <button type="button" class="dp-pill-btn ${previewTheme === "light" ? "active" : ""}" data-dp-theme="light">
                  ${LINE_ICONS.sun} Light
                </button>
                <button type="button" class="dp-pill-btn ${previewTheme === "dark" ? "active" : ""}" data-dp-theme="dark">
                  ${LINE_ICONS.moon} Dark
                </button>
                <button type="button" class="dp-pill-btn ${viewport === "phone" ? "active" : ""}" data-dp-size="phone">360px Phone</button>
                <button type="button" class="dp-pill-btn ${viewport === "desktop" ? "active" : ""}" data-dp-size="desktop">Desktop</button>
              </div>
            </div>
          </div>

          <!-- MOCKUP 1: LOGIN SCREEN -->
          <section aria-label="Mockup 1 Login Screen">
            <div class="dp-section-head">
              <div>
                <p class="dp-eyebrow">SCREEN 01 · LOGIN</p>
                <h2 class="dp-display" style="font-size:1.45rem;">Photography-led arrival &amp; dotted <em>scooter route</em></h2>
              </div>
            </div>
            <div class="${frameCls}">
              <div class="dp-auth-grid">
                <div class="dp-auth-visual">
                  <img src="/assets/images/banner-01.webp" alt="Bengaluru breakfast spread" class="dp-photo-grade" />
                  <div class="dp-auth-scrim">
                    <span style="font-family:var(--dp-font-display);font-weight:700;font-size:1.35rem;color:${t.bandInk};">
                      Trail<em style="font-style:italic;color:${t.accent};">Bite</em>
                    </span>
                    <p style="margin:8px 0 10px;font-size:0.92rem;color:${t.bandInk};max-width:34ch;">
                      Hot idlis from Indiranagar, wood-fired pies from Ulsoor — tracked street by street.
                    </p>
                    ${scooterTrailSvg(t.accent, t.bandInk)}
                  </div>
                </div>
                <div class="dp-auth-form-col">
                  <div>
                    <p class="dp-eyebrow">WELCOME BACK</p>
                    <h3 class="dp-display" style="font-size:2rem;">Pull up a <em style="color:var(--dp-link-text);">chair.</em></h3>
                    <p style="margin:6px 0 0;color:var(--dp-muted);font-size:0.92rem;">Sign in to track your meal or pick up where you left off.</p>
                  </div>
                  <div>
                    <label style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:6px;">Email address</label>
                    <input class="dp-input-box" type="email" value="ananya@bengaluru.in" readonly />
                  </div>
                  <div>
                    <label style="display:block;font-size:0.82rem;font-weight:600;margin-bottom:6px;">Password</label>
                    <div style="position:relative;">
                      <input class="dp-input-box" type="password" value="••••••••••••" readonly style="padding-right:46px;" />
                      <span style="position:absolute;right:14px;top:50%;transform:translateY(-50%);color:var(--dp-muted);">${LINE_ICONS.eye}</span>
                    </div>
                  </div>
                  <button type="button" class="dp-primary-cta">Sign in to TrailBite</button>
                  <div style="display:flex;justify-content:space-between;font-size:0.84rem;color:var(--dp-link-text);font-weight:600;">
                    <span>Forgot password?</span>
                    <span>Create account</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- MOCKUP 2: HOME DISCOVERY TOP -->
          <section aria-label="Mockup 2 Home Discovery Top">
            <div class="dp-section-head">
              <div>
                <p class="dp-eyebrow">SCREEN 02 · HOME DISCOVERY TOP</p>
                <h2 class="dp-display" style="font-size:1.45rem;">Warm broadsheet canvas &amp; contrasting <em>offer band</em></h2>
              </div>
            </div>
            <div class="${frameCls}">
              <header class="dp-home-topbar">
                <div style="display:flex;align-items:center;gap:10px;">
                  <span style="font-family:var(--dp-font-display);font-weight:700;font-size:1.2rem;">Trail<em style="font-style:italic;color:var(--dp-link-text);">Bite</em></span>
                  <button type="button" class="dp-pill-btn" style="min-height:44px;font-size:0.82rem;">
                    <span style="color:var(--dp-link-text);">${LINE_ICONS.pin}</span>
                    <span>Indiranagar 12th Main</span>
                    ${LINE_ICONS.chevronDown}
                  </button>
                </div>
                <div style="display:flex;align-items:center;gap:10px;flex:1;max-width:340px;">
                  <div style="position:relative;flex:1;">
                    <span style="position:absolute;left:12px;top:50%;transform:translateY(-50%);color:var(--dp-muted);">${LINE_ICONS.search}</span>
                    <input class="dp-input-box" type="search" placeholder="Search ghee roast, biryani…" style="padding-left:38px;min-height:44px;" readonly />
                  </div>
                  <span class="dp-pill-btn dp-tabular" style="min-height:44px;background:var(--dp-primary);color:#FFF;border-color:var(--dp-primary);">
                    ${LINE_ICONS.bag} <span>2</span>
                  </span>
                </div>
              </header>

              <div class="dp-home-hero">
                <div>
                  <p class="dp-eyebrow">BENGALURU · LUNCH &amp; TIFFIN</p>
                  <h2 class="dp-display" style="font-size:clamp(2rem,4vw,3.05rem);">
                    Neighbourhood pots,<br />served <em style="color:var(--dp-link-text);">steaming.</em>
                  </h2>
                  <p style="margin:12px 0 0;color:var(--dp-muted);font-size:0.96rem;max-width:44ch;">
                    Filter coffee from Ulsoor, dum handis from Koramangala — cooked fresh and routed street-by-street.
                  </p>
                </div>
                <div style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:12px;align-items:end;">
                  <div style="border-radius:18px;overflow:hidden;border:1px solid var(--dp-border);">
                    <img src="/assets/images/dish-dum-biryani.webp" alt="Chicken dum biryani" class="dp-photo-grade" style="width:100%;height:198px;" />
                  </div>
                  <div style="border-radius:18px;overflow:hidden;border:1px solid var(--dp-border);margin-bottom:14px;">
                    <img src="/assets/images/dish-masala-dosa.webp" alt="Masala dosa with chutney" class="dp-photo-grade" style="width:100%;height:152px;" />
                  </div>
                </div>
              </div>

              <div style="padding:0 20px 8px;display:flex;justify-content:space-between;align-items:baseline;">
                <p class="dp-eyebrow" style="margin:0;">TONIGHT'S PICKS</p>
                <span style="font-size:0.82rem;color:var(--dp-link-text);font-weight:600;">See all →</span>
              </div>
              <div class="dp-bleed-row">
                ${[
                  ["/assets/images/dish-smash-burger.webp", "Double Ember Smash", "Ember & Oak · 22 min", "₹319"],
                  ["/assets/images/dish-margherita-pizza.webp", "Sourdough Margherita", "Forno Vivo · 25 min", "₹349"],
                  ["/assets/images/dish-paneer-tikka.webp", "Smoky Paneer Tikka", "Saffron Hearth · 20 min", "₹279"],
                  ["/assets/images/dish-andhra-thali.webp", "Guntur Spice Bhojanam", "Rayalaseema Mess · 24 min", "₹289"],
                ]
                  .map(
                    ([src, title, meta, price]) => `
                  <article class="dp-bleed-card">
                    <img src="${src}" alt="${title}" class="dp-photo-grade" />
                    <div style="padding:12px;">
                      <strong style="display:block;font-size:0.95rem;">${title}</strong>
                      <span style="display:block;font-size:0.78rem;color:var(--dp-muted);margin:2px 0 8px;">${meta}</span>
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <span class="dp-tabular" style="font-weight:700;">${price}</span>
                        <span style="color:var(--dp-muted);">${LINE_ICONS.heart}</span>
                      </div>
                    </div>
                  </article>`
                  )
                  .join("")}
              </div>

              <hr class="dp-dotted-divider" />

              <div class="dp-cuisine-row">
                ${[
                  [LINE_ICONS.plate, "Tiffin & Dosa"],
                  [LINE_ICONS.flame, "Dum Biryani"],
                  [LINE_ICONS.cup, "Filter Kaapi"],
                  [LINE_ICONS.plate, "Wood Pizza"],
                  [LINE_ICONS.flame, "Andhra Meals"],
                ]
                  .map(
                    ([ico, label]) => `
                  <div class="dp-cuisine-item">
                    <span class="dp-cuisine-circle">${ico}</span>
                    <span>${label}</span>
                  </div>`
                  )
                  .join("")}
              </div>

              <div class="dp-contrast-strip">
                <div>
                  <span style="font-size:0.72rem;font-weight:700;letter-spacing:0.1em;color:${t.accent};">OFFER OF THE EVENING</span>
                  <p class="dp-display" style="font-size:1.35rem;margin-top:4px;color:${t.bandInk};">
                    First bite on us: <em style="color:${t.accent};">50% off</em> up to ₹100
                  </p>
                </div>
                <span class="dp-tabular" style="padding:8px 14px;border-radius:999px;background:${t.accent};color:${t.onAccent};font-weight:700;font-size:0.84rem;">
                  USE WELCOME50
                </span>
              </div>
            </div>
          </section>

          <!-- MOCKUP 3: RESTAURANT MENU SECTION -->
          <section aria-label="Mockup 3 Restaurant Menu Section">
            <div class="dp-section-head">
              <div>
                <p class="dp-eyebrow">SCREEN 03 · RESTAURANT &amp; MENU</p>
                <h2 class="dp-display" style="font-size:1.45rem;">Overlapping header, sticky tabs &amp; primary-action <em>Add stepper</em></h2>
              </div>
            </div>
            <div class="${frameCls}">
              <div class="dp-menu-banner">
                <img src="/assets/images/banner-02.webp" alt="Nizami Degchi kitchen handi spread" class="dp-photo-grade" />
                <button type="button" class="dp-menu-back" aria-label="Back">${LINE_ICONS.back}</button>
              </div>
              <div class="dp-menu-head-card">
                <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                  <div>
                    <p class="dp-eyebrow" style="margin-bottom:2px;">DUM BIRYANI · MUGHLAI</p>
                    <h3 class="dp-display" style="font-size:1.8rem;">Nizami <em style="color:var(--dp-link-text);">Degchi</em></h3>
                  </div>
                  <span class="dp-tabular" style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:${t.accent};color:${t.onAccent};font-weight:700;font-size:0.82rem;">
                    ${LINE_ICONS.star} 4.6
                  </span>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;color:var(--dp-muted);font-size:0.84rem;" class="dp-tabular">
                  <span style="display:inline-flex;align-items:center;gap:5px;">${LINE_ICONS.clock} 24–29 mins</span>
                  <span>· 100ft Rd, Indiranagar</span>
                  <span>· ₹560 for two</span>
                </div>
              </div>

              <div class="dp-cat-tabs">
                <button type="button" class="dp-pill-btn active" style="min-height:40px;">Bestsellers (4)</button>
                <button type="button" class="dp-pill-btn" style="min-height:40px;">Dum Handi</button>
                <button type="button" class="dp-pill-btn" style="min-height:40px;">Kebabs</button>
                <button type="button" class="dp-pill-btn" style="min-height:40px;">Desserts</button>
              </div>

              <div class="dp-dish-row">
                <div style="flex:1;">
                  <span style="display:inline-block;width:12px;height:12px;border:1.5px solid #B82A14;border-radius:3px;position:relative;margin-right:6px;">
                    <span style="position:absolute;inset:2px;background:#B82A14;border-radius:50%;"></span>
                  </span>
                  <span style="font-size:0.74rem;font-weight:700;color:var(--dp-link-text);">BESTSELLER</span>
                  <h4 style="margin:4px 0;font-size:1rem;">Hyderabadi Chicken Dum Biryani</h4>
                  <p class="dp-tabular" style="margin:0 0 4px;font-weight:700;">₹349</p>
                  <p style="margin:0;font-size:0.84rem;color:var(--dp-muted);">Saffron basmati slow-sealed over charcoal with burani raita.</p>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
                  <div class="dp-dish-thumb">
                    <img src="/assets/images/dish-dum-biryani.webp" alt="Hyderabadi Chicken Dum Biryani" class="dp-photo-grade" />
                  </div>
                  <div class="dp-stepper-pill">
                    <span>−</span><span>1</span><span>+</span>
                  </div>
                </div>
              </div>

              <div class="dp-dish-row" style="border-bottom:none;">
                <div style="flex:1;">
                  <span style="display:inline-block;width:12px;height:12px;border:1.5px solid var(--dp-fresh);border-radius:3px;position:relative;margin-right:6px;">
                    <span style="position:absolute;inset:2px;background:var(--dp-fresh);border-radius:50%;"></span>
                  </span>
                  <h4 style="margin:4px 0;font-size:1rem;">Subz Nizami Handi Pulao</h4>
                  <p class="dp-tabular" style="margin:0 0 4px;font-weight:700;">₹269</p>
                  <p style="margin:0;font-size:0.84rem;color:var(--dp-muted);">Fragrant aged rice layered with charred vegetables and rose water.</p>
                </div>
                <div style="display:flex;flex-direction:column;align-items:center;gap:8px;">
                  <div class="dp-dish-thumb">
                    <img src="/assets/images/dish-veg-pulao.webp" alt="Subz Nizami Handi Pulao" class="dp-photo-grade" />
                  </div>
                  <button type="button" class="dp-add-btn">ADD</button>
                </div>
              </div>

              <div class="dp-sticky-bag-bar">
                <div class="dp-tabular">
                  <strong style="color:${t.bandInk};">2 items · ₹618</strong>
                  <span style="display:block;font-size:0.76rem;color:${t.bandMuted};">Freshly packed · taxes calculated at checkout</span>
                </div>
                <span style="padding:10px 18px;border-radius:999px;background:var(--dp-primary);color:#FFFFFF;font-weight:700;font-size:0.88rem;">
                  View basket →
                </span>
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-dp-pal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activePalette = btn.getAttribute("data-dp-pal");
        render();
      });
    });
    root.querySelectorAll("[data-dp-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        previewTheme = btn.getAttribute("data-dp-theme");
        render();
      });
    });
    root.querySelectorAll("[data-dp-size]").forEach((btn) => {
      btn.addEventListener("click", () => {
        viewport = btn.getAttribute("data-dp-size");
        render();
      });
    });
  };

  render();
}
