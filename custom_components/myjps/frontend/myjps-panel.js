/**
 * Built-in MyJPS Sidebar Panel for Home Assistant (v1.9.7)
 *
 * Automatically discovers every MyJPS account from `hass.states` and renders
 * a responsive dashboard grid of <myjps-card> components with 21 grouped themes
 * via a `>` popout submenu, Lucide icons, live outage & clickable unread alerts.
 */

import "./myjps-card.js?v=1.9.7";

const THEME_GROUPS = [
  {
    id: "moody",
    label: "Dark & Moody",
    themes: ["midnight", "crimson", "violet", "obsidianRose", "royalPlum", "charcoal"],
  },
  {
    id: "nature",
    label: "Nature & Energy",
    themes: ["emerald", "forestSage", "solar", "sunsetCoral", "arcticPine"],
  },
  {
    id: "ocean",
    label: "Ocean & Sky",
    themes: ["ocean", "nordic", "abyssalCyan", "indigoNight", "stormSlate"],
  },
  {
    id: "vibrant",
    label: "Vibrant & Light",
    themes: ["cyber", "synthwave", "mono", "warmSand", "light"],
  },
];

const THEMES = {
  midnight: {
    label: "Midnight Teal",
    bg: "#0d1117", header: "#161b22", card: "#161d26", text: "#e6edf3", muted: "#8b9bb0",
    border: "rgba(148, 163, 184, 0.16)", accent1: "#3cd2a5", accent2: "#4e9cff",
    ok: "#3cd2a5", okBg: "rgba(60, 210, 165, 0.14)", okBd: "rgba(60, 210, 165, 0.32)",
    btnBg: "rgba(78, 156, 255, 0.14)", btnBd: "rgba(78, 156, 255, 0.4)",
  },
  crimson: {
    label: "Crimson Pulse",
    bg: "#140b0e", header: "#1e1116", card: "#26141b", text: "#ffeff2", muted: "#ba94a0",
    border: "rgba(244, 63, 94, 0.22)", accent1: "#fb7185", accent2: "#f43f5e",
    ok: "#3cd2a5", okBg: "rgba(60, 210, 165, 0.14)", okBd: "rgba(60, 210, 165, 0.32)",
    btnBg: "rgba(244, 63, 94, 0.16)", btnBd: "rgba(244, 63, 94, 0.42)",
  },
  violet: {
    label: "Violet Dusk",
    bg: "#110d1b", header: "#191328", card: "#1f1731", text: "#f3efff", muted: "#a296be",
    border: "rgba(167, 139, 250, 0.2)", accent1: "#a78bfa", accent2: "#ec4899",
    ok: "#a78bfa", okBg: "rgba(167, 139, 250, 0.15)", okBd: "rgba(167, 139, 250, 0.36)",
    btnBg: "rgba(236, 72, 153, 0.16)", btnBd: "rgba(236, 72, 153, 0.42)",
  },
  obsidianRose: {
    label: "Obsidian Rose",
    bg: "#0f0d10", header: "#17131a", card: "#1e1822", text: "#f9eef4", muted: "#aa96a3",
    border: "rgba(232, 121, 249, 0.2)", accent1: "#f472b6", accent2: "#e879f9",
    ok: "#34d399", okBg: "rgba(52, 211, 153, 0.14)", okBd: "rgba(52, 211, 153, 0.32)",
    btnBg: "rgba(244, 114, 182, 0.16)", btnBd: "rgba(244, 114, 182, 0.42)",
  },
  royalPlum: {
    label: "Royal Plum",
    bg: "#130b19", header: "#1c1124", card: "#24162f", text: "#f7ecff", muted: "#b29bc5",
    border: "rgba(192, 132, 252, 0.22)", accent1: "#c084fc", accent2: "#fbbf24",
    ok: "#c084fc", okBg: "rgba(192, 132, 252, 0.15)", okBd: "rgba(192, 132, 252, 0.35)",
    btnBg: "rgba(192, 132, 252, 0.18)", btnBd: "rgba(192, 132, 252, 0.42)",
  },
  charcoal: {
    label: "Deep Charcoal",
    bg: "#121212", header: "#1a1a1a", card: "#212121", text: "#f3f4f6", muted: "#9ca3af",
    border: "rgba(255, 255, 255, 0.11)", accent1: "#60a5fa", accent2: "#34d399",
    ok: "#34d399", okBg: "rgba(52, 211, 153, 0.14)", okBd: "rgba(52, 211, 153, 0.32)",
    btnBg: "rgba(96, 165, 250, 0.15)", btnBd: "rgba(96, 165, 250, 0.4)",
  },
  emerald: {
    label: "Emerald Energy",
    bg: "#07140f", header: "#0b1f17", card: "#0e261d", text: "#e7f7f0", muted: "#87b0a0",
    border: "rgba(16, 185, 129, 0.2)", accent1: "#34d399", accent2: "#10b981",
    ok: "#34d399", okBg: "rgba(52, 211, 153, 0.14)", okBd: "rgba(52, 211, 153, 0.34)",
    btnBg: "rgba(16, 185, 129, 0.18)", btnBd: "rgba(16, 185, 129, 0.42)",
  },
  forestSage: {
    label: "Forest Sage",
    bg: "#0f1512", header: "#151d19", card: "#1b2620", text: "#e9f2ed", muted: "#92a99d",
    border: "rgba(134, 239, 172, 0.16)", accent1: "#86efac", accent2: "#4ade80",
    ok: "#86efac", okBg: "rgba(134, 239, 172, 0.13)", okBd: "rgba(134, 239, 172, 0.3)",
    btnBg: "rgba(74, 222, 128, 0.14)", btnBd: "rgba(74, 222, 128, 0.36)",
  },
  solar: {
    label: "Solar Amber",
    bg: "#14100a", header: "#1e170e", card: "#241c12", text: "#fdf4e3", muted: "#b8a382",
    border: "rgba(245, 158, 11, 0.2)", accent1: "#fbbf24", accent2: "#f97316",
    ok: "#fbbf24", okBg: "rgba(251, 191, 36, 0.14)", okBd: "rgba(251, 191, 36, 0.34)",
    btnBg: "rgba(249, 115, 22, 0.18)", btnBd: "rgba(249, 115, 22, 0.45)",
  },
  sunsetCoral: {
    label: "Sunset Coral",
    bg: "#170e0d", header: "#211413", card: "#2a1917", text: "#fff1ee", muted: "#bf9d96",
    border: "rgba(251, 113, 133, 0.2)", accent1: "#fb923c", accent2: "#f43f5e",
    ok: "#fb923c", okBg: "rgba(251, 146, 60, 0.14)", okBd: "rgba(251, 146, 60, 0.34)",
    btnBg: "rgba(244, 63, 94, 0.16)", btnBd: "rgba(244, 63, 94, 0.4)",
  },
  arcticPine: {
    label: "Arctic Pine",
    bg: "#081414", header: "#0c1d1d", card: "#102626", text: "#e4f7f7", muted: "#7faaaa",
    border: "rgba(45, 212, 191, 0.2)", accent1: "#2dd4bf", accent2: "#14b8a6",
    ok: "#2dd4bf", okBg: "rgba(45, 212, 191, 0.14)", okBd: "rgba(45, 212, 191, 0.34)",
    btnBg: "rgba(20, 184, 166, 0.16)", btnBd: "rgba(20, 184, 166, 0.4)",
  },
  ocean: {
    label: "Ocean Blue",
    bg: "#07101f", header: "#0c182c", card: "#0f1e36", text: "#e8f1ff", muted: "#8aa4c8",
    border: "rgba(56, 189, 248, 0.18)", accent1: "#38bdf8", accent2: "#6366f1",
    ok: "#38bdf8", okBg: "rgba(56, 189, 248, 0.14)", okBd: "rgba(56, 189, 248, 0.32)",
    btnBg: "rgba(99, 102, 241, 0.18)", btnBd: "rgba(99, 102, 241, 0.45)",
  },
  nordic: {
    label: "Nordic Frost",
    bg: "#242933", header: "#2e3440", card: "#343b49", text: "#eceff4", muted: "#aeb7c6",
    border: "rgba(136, 192, 208, 0.22)", accent1: "#88c0d0", accent2: "#5e81ac",
    ok: "#a3be8c", okBg: "rgba(163, 190, 140, 0.16)", okBd: "rgba(163, 190, 140, 0.36)",
    btnBg: "rgba(136, 192, 208, 0.16)", btnBd: "rgba(136, 192, 208, 0.4)",
  },
  abyssalCyan: {
    label: "Abyssal Cyan",
    bg: "#06131a", header: "#091c26", card: "#0c2533", text: "#e2f6ff", muted: "#7aa5b8",
    border: "rgba(34, 211, 238, 0.2)", accent1: "#22d3ee", accent2: "#0ea5e9",
    ok: "#22d3ee", okBg: "rgba(34, 211, 238, 0.14)", okBd: "rgba(34, 211, 238, 0.32)",
    btnBg: "rgba(14, 165, 233, 0.18)", btnBd: "rgba(14, 165, 233, 0.42)",
  },
  indigoNight: {
    label: "Indigo Night",
    bg: "#0b0d1f", header: "#11142e", card: "#161a3b", text: "#eceeff", muted: "#9298c4",
    border: "rgba(129, 140, 248, 0.2)", accent1: "#818cf8", accent2: "#38bdf8",
    ok: "#818cf8", okBg: "rgba(129, 140, 248, 0.15)", okBd: "rgba(129, 140, 248, 0.35)",
    btnBg: "rgba(129, 140, 248, 0.18)", btnBd: "rgba(129, 140, 248, 0.42)",
  },
  stormSlate: {
    label: "Storm Slate",
    bg: "#0f172a", header: "#162036", card: "#1e293b", text: "#f1f5f9", muted: "#94a3b8",
    border: "rgba(148, 163, 184, 0.18)", accent1: "#38bdf8", accent2: "#818cf8",
    ok: "#34d399", okBg: "rgba(52, 211, 153, 0.14)", okBd: "rgba(52, 211, 153, 0.32)",
    btnBg: "rgba(56, 189, 248, 0.14)", btnBd: "rgba(56, 189, 248, 0.38)",
  },
  cyber: {
    label: "Cyber Lime",
    bg: "#0b0f0c", header: "#111813", card: "#151f18", text: "#f0fdf4", muted: "#8ea894",
    border: "rgba(132, 204, 22, 0.2)", accent1: "#a3e635", accent2: "#22d3ee",
    ok: "#a3e635", okBg: "rgba(163, 230, 53, 0.14)", okBd: "rgba(163, 230, 53, 0.34)",
    btnBg: "rgba(34, 211, 238, 0.15)", btnBd: "rgba(34, 211, 238, 0.4)",
  },
  synthwave: {
    label: "Synthwave Neon",
    bg: "#120921", header: "#1b0e30", card: "#22123d", text: "#f8e8ff", muted: "#b392c7",
    border: "rgba(244, 114, 182, 0.24)", accent1: "#f472b6", accent2: "#22d3ee",
    ok: "#22d3ee", okBg: "rgba(34, 211, 238, 0.14)", okBd: "rgba(34, 211, 238, 0.36)",
    btnBg: "rgba(244, 114, 182, 0.18)", btnBd: "rgba(244, 114, 182, 0.45)",
  },
  mono: {
    label: "Monochrome Pro",
    bg: "#0a0a0b", header: "#121214", card: "#18181b", text: "#fafafa", muted: "#a1a1aa",
    border: "rgba(255, 255, 255, 0.12)", accent1: "#e4e4e7", accent2: "#71717a",
    ok: "#e4e4e7", okBg: "rgba(228, 228, 231, 0.12)", okBd: "rgba(228, 228, 231, 0.28)",
    btnBg: "rgba(228, 228, 231, 0.12)", btnBd: "rgba(228, 228, 231, 0.3)",
  },
  warmSand: {
    label: "Warm Sand",
    bg: "#f5f0e8", header: "#fbf8f3", card: "#ffffff", text: "#2c241b", muted: "#7c6b57",
    border: "rgba(44, 36, 27, 0.12)", accent1: "#d97706", accent2: "#ea580c",
    ok: "#059669", okBg: "rgba(16, 185, 129, 0.12)", okBd: "rgba(16, 185, 129, 0.28)",
    btnBg: "rgba(217, 119, 6, 0.1)", btnBd: "rgba(217, 119, 6, 0.35)",
  },
  light: {
    label: "Clean Light",
    bg: "#f1f5f9", header: "#ffffff", card: "#ffffff", text: "#0f172a", muted: "#64748b",
    border: "rgba(15, 23, 42, 0.12)", accent1: "#10b981", accent2: "#0284c7",
    ok: "#059669", okBg: "rgba(16, 185, 129, 0.12)", okBd: "rgba(16, 185, 129, 0.3)",
    btnBg: "rgba(2, 132, 199, 0.1)", btnBd: "rgba(2, 132, 199, 0.35)",
  },
};

class MyJPSPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cards = new Map();
    this._initialized = false;
    this._lastChipsHtml = "";
    this._alertsOpen = false;
    this._themeMenuOpen = false;
    this._activeGroup = null;
    try {
      const saved = localStorage.getItem("myjps_theme");
      this._themeId = saved && THEMES[saved] ? saved : "midnight";
    } catch (_e) {
      this._themeId = "midnight";
    }
  }

  _icon(name, size = 15) {
    const paths = {
      zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
      shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/><path d="m9 12 2 2 4-4"/>',
      alertTriangle: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
      bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
      palette: '<circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      chevRight: '<polyline points="9 18 15 12 9 6"/>',
      menu: '<line x1="4" y1="6" x2="20" y2="6"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="18" x2="20" y2="18"/>',
      refresh: '<path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/>',
      x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    };
    return `<svg class="lucide" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || ""}</svg>`;
  }

  _applyTheme(id) {
    const t = THEMES[id] || THEMES.midnight;
    this._themeId = THEMES[id] ? id : "midnight";
    try {
      localStorage.setItem("myjps_theme", this._themeId);
    } catch (_e) {
      // ignore storage errors
    }
    const vars = {
      "--primary-background-color": t.bg,
      "--app-header-background-color": t.header,
      "--card-background-color": t.card,
      "--ha-card-background": t.card,
      "--primary-text-color": t.text,
      "--secondary-text-color": t.muted,
      "--divider-color": t.border,
      "--mj-accent-1": t.accent1,
      "--mj-accent-2": t.accent2,
      "--mj-ok": t.ok,
      "--mj-ok-bg": t.okBg,
      "--mj-ok-bd": t.okBd,
      "--mj-btn-bg": t.btnBg,
      "--mj-btn-bd": t.btnBd,
    };
    for (const [k, v] of Object.entries(vars)) {
      this.style.setProperty(k, v);
    }
    this.shadowRoot.querySelectorAll(".theme-opt").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.theme === this._themeId);
    });
    const activeLabel = this.shadowRoot.getElementById("activeThemeLabel");
    if (activeLabel) activeLabel.textContent = t.label;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._initialized) {
      this._initLayout();
      this._applyTheme(this._themeId);
      this._initialized = true;
    }
    this._updateSummary();
    this._syncCards();
  }

  set narrow(narrow) {
    this._narrow = Boolean(narrow);
    this.toggleAttribute("narrow", this._narrow);
  }

  _discoverAccounts() {
    const found = [];
    const states = this._hass?.states || {};
    for (const [eid, st] of Object.entries(states)) {
      if (
        eid.startsWith("sensor.") &&
        eid.endsWith("_service_status") &&
        st?.attributes?.account_number
      ) {
        const prefix = eid.replace(/_service_status$/, "");
        const acctNum = String(st.attributes.account_number);
        const meterNum = st.attributes.meter_number ? `Meter ${st.attributes.meter_number}` : "";
        const friendly = (st.attributes.friendly_name || "").replace(/\s*Service Status$/i, "").trim();
        found.push({
          prefix,
          accountNumber: acctNum,
          title: friendly || `JPS Account ${acctNum}`,
          subtitle: meterNum,
        });
      }
    }
    found.sort((a, b) => a.accountNumber.localeCompare(b.accountNumber));
    return found;
  }

  _initLayout() {
    const groupsHtml = THEME_GROUPS.map((g) => {
      const sample = THEMES[g.themes[0]];
      const sample2 = THEMES[g.themes[1]] || sample;
      const itemsHtml = g.themes
        .map((id) => {
          const t = THEMES[id];
          return `
            <button class="theme-opt ${id === this._themeId ? "active" : ""}" data-theme="${id}">
              <span class="swatch" style="background:linear-gradient(135deg, ${t.accent1}, ${t.accent2})"></span>
              <span class="theme-name">${t.label}</span>
              <span class="theme-check">${this._icon("check", 13)}</span>
            </button>`;
        })
        .join("");
      return `
        <div class="group-row" data-group="${g.id}">
          <span class="group-dots">
            <span class="dot-sm" style="background:${sample.accent1}"></span>
            <span class="dot-sm" style="background:${sample2.accent2}"></span>
          </span>
          <span class="group-label">${g.label}</span>
          <span class="group-count">${g.themes.length}</span>
          ${this._icon("chevRight", 13)}
          <div class="submenu">${itemsHtml}</div>
        </div>
      `;
    }).join("");

    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          min-height: 100vh;
          background: var(--primary-background-color, #0d1117);
          color: var(--primary-text-color, #e6edf3);
          font-family: var(--paper-font-body1_-_font-family, system-ui, sans-serif);
          transition: background 0.25s ease, color 0.25s ease;
        }
        .lucide { flex-shrink: 0; vertical-align: middle; }
        @keyframes modalFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes modalPop {
          from { opacity: 0; transform: translateY(-10px) scale(0.97); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        .topbar {
          position: sticky; top: 0; z-index: 20;
          display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
          gap: 12px;
          padding: 16px 36px;
          background: var(--app-header-background-color, var(--card-background-color, #161b22));
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          transition: background 0.25s ease;
        }
        .brand { display: flex; align-items: center; gap: 12px; }
        .menu-btn {
          display: none;
          align-items: center; justify-content: center;
          width: 38px; height: 38px; border-radius: 10px;
          background: rgba(148,163,184,0.1);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          color: var(--primary-text-color);
          cursor: pointer; flex-shrink: 0;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .menu-btn:hover { background: rgba(148,163,184,0.2); }
        .menu-btn:active { transform: scale(0.94); }
        :host([narrow]) .menu-btn { display: inline-flex; }
        @media (max-width: 1024px) {
          .menu-btn { display: inline-flex; }
        }
        .brand-logo {
          width: 38px; height: 38px; border-radius: 10px;
          object-fit: cover; flex-shrink: 0;
          box-shadow: 0 4px 14px rgba(0, 0, 0, 0.28);
        }
        .brand h1 { margin: 0; font-size: 1.32rem; font-weight: 700; letter-spacing: -0.02em; }
        .brand .sub { font-size: 0.82rem; color: var(--secondary-text-color); }
        .right-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
        .chips { display: flex; flex-wrap: wrap; gap: 10px; }
        .chip {
          display: inline-flex; align-items: center; gap: 6px;
          padding: 7px 14px; border-radius: 999px;
          background: rgba(148,163,184,0.1);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          font-size: 0.8rem; font-weight: 600;
          color: var(--primary-text-color);
        }
        button.chip { cursor: pointer; font-family: inherit; transition: filter 0.14s ease, transform 0.1s ease; }
        button.chip:hover { filter: brightness(1.16); }
        button.chip:active { transform: scale(0.96); }
        button.chip:disabled { opacity: 0.65; cursor: wait; }
        @keyframes spin { to { transform: rotate(360deg); } }
        .spinning svg { animation: spin 0.8s linear infinite; }
        .chip strong { color: var(--primary-text-color); }
        .chip.warn { background: rgba(255,176,32,0.14); border-color: rgba(255,176,32,0.35); color: #ffb020; }
        .chip.ok { background: var(--mj-ok-bg, rgba(60,210,165,0.14)); border-color: var(--mj-ok-bd, rgba(60,210,165,0.35)); color: var(--mj-ok, #3cd2a5); }

        .theme-wrap { position: relative; }
        .theme-menu {
          position: absolute; right: 0; top: calc(100% + 8px); z-index: 50;
          width: 224px; padding: 6px;
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          border-radius: 14px;
          box-shadow: 0 18px 42px rgba(0, 0, 0, 0.35);
          animation: modalPop 0.16s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .theme-menu[hidden] { display: none; }
        .theme-menu-head {
          padding: 6px 10px 8px; font-size: 0.7rem; font-weight: 700;
          text-transform: uppercase; letter-spacing: 0.05em;
          color: var(--secondary-text-color);
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.14));
          margin-bottom: 4px;
          display: flex; justify-content: space-between;
        }
        .group-row {
          position: relative; display: flex; align-items: center; gap: 9px;
          padding: 9px 10px; border-radius: 9px; cursor: pointer;
          font-size: 0.82rem; font-weight: 600;
          color: var(--primary-text-color);
          transition: background 0.12s ease;
        }
        .group-row:hover, .group-row.open { background: rgba(148,163,184,0.14); }
        .group-dots { display: inline-flex; align-items: center; }
        .dot-sm { width: 10px; height: 10px; border-radius: 50%; border: 1px solid rgba(255,255,255,0.25); }
        .dot-sm + .dot-sm { margin-left: -4px; }
        .group-label { flex: 1; }
        .group-count { font-size: 0.7rem; color: var(--secondary-text-color); font-weight: 500; }
        .submenu {
          display: none; position: absolute; right: calc(100% + 8px); top: -6px;
          width: 214px; padding: 6px;
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          border-radius: 14px;
          box-shadow: 0 18px 42px rgba(0, 0, 0, 0.4);
          animation: modalPop 0.14s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .group-row:hover > .submenu, .group-row.open > .submenu { display: block; }
        @media (max-width: 640px) {
          .submenu { position: static; width: 100%; margin-top: 6px; box-shadow: none; }
          .group-row { flex-wrap: wrap; }
        }
        .theme-opt {
          width: 100%; display: flex; align-items: center; gap: 10px;
          padding: 8px 10px; border: none; border-radius: 9px;
          background: transparent; color: var(--primary-text-color);
          font-size: 0.8rem; font-weight: 600; font-family: inherit;
          cursor: pointer; text-align: left;
          transition: background 0.12s ease;
        }
        .theme-opt:hover { background: rgba(148,163,184,0.12); }
        .theme-opt.active { background: rgba(148,163,184,0.16); }
        .swatch { width: 16px; height: 16px; border-radius: 50%; flex-shrink: 0; border: 1px solid rgba(255,255,255,0.22); }
        .theme-name { flex: 1; }
        .theme-check { opacity: 0; color: var(--mj-accent-1, #3cd2a5); display: inline-flex; }
        .theme-opt.active .theme-check { opacity: 1; }

        .alerts-backdrop {
          position: fixed; inset: 0; z-index: 100;
          background: rgba(0, 0, 0, 0.55);
          backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
          display: flex; align-items: flex-start; justify-content: center;
          padding: 72px 16px 24px;
          animation: modalFadeIn 0.18s ease both;
        }
        .alerts-backdrop[hidden] { display: none; }
        .alerts-modal {
          width: 100%; max-width: 560px; max-height: 75vh;
          display: flex; flex-direction: column;
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.22));
          border-radius: 16px;
          box-shadow: 0 20px 50px rgba(0, 0, 0, 0.45);
          overflow: hidden;
          animation: modalPop 0.22s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .alerts-head {
          display: flex; justify-content: space-between; align-items: center;
          padding: 14px 18px;
          border-bottom: 1px solid var(--divider-color, rgba(148,163,184,0.16));
        }
        .alerts-head h2 { display: inline-flex; align-items: center; gap: 8px; margin: 0; font-size: 1rem; font-weight: 700; }
        .alerts-close {
          display: inline-flex; align-items: center; gap: 4px;
          background: rgba(148,163,184,0.12); color: var(--primary-text-color);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.2));
          border-radius: 8px; padding: 5px 10px; font-size: 0.78rem; font-weight: 600;
          cursor: pointer;
        }
        .alerts-close:hover { background: rgba(148,163,184,0.22); }
        .alerts-list { overflow-y: auto; padding: 8px 18px 16px; }
        .alert-item {
          padding: 11px 12px; margin-top: 8px; border-radius: 12px;
          background: rgba(148,163,184,0.06);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.14));
        }
        .alert-item.unread {
          background: rgba(255,176,32,0.08);
          border-color: rgba(255,176,32,0.35);
          cursor: pointer;
        }
        .alert-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
        .alert-title { font-size: 0.84rem; font-weight: 700; }
        .alert-badge {
          font-size: 0.66rem; font-weight: 700; padding: 2px 7px; border-radius: 999px;
          background: rgba(255,176,32,0.18); color: #ffb020; white-space: nowrap;
        }
        .alert-msg { font-size: 0.79rem; color: var(--secondary-text-color); margin-top: 4px; line-height: 1.4; }
        .alert-foot { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-top: 7px; }
        .alert-date { font-size: 0.7rem; color: var(--secondary-text-color); opacity: 0.8; font-variant-numeric: tabular-nums; }
        .mark-read-btn {
          display: inline-flex; align-items: center; gap: 4px;
          background: rgba(255,176,32,0.14); color: #ffb020;
          border: 1px solid rgba(255,176,32,0.38);
          border-radius: 999px; padding: 3px 10px;
          font-size: 0.7rem; font-weight: 600; cursor: pointer;
          transition: background 0.14s ease, transform 0.1s ease;
        }
        .mark-read-btn:hover { background: rgba(255,176,32,0.24); }
        .mark-read-btn:active { transform: scale(0.95); }
        .mark-read-btn:disabled { opacity: 0.55; cursor: wait; }

        .wrap { max-width: 1840px; margin: 0 auto; padding: 28px 36px; }
        .grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(460px, 1fr));
          gap: 28px;
          align-items: start;
        }
        @media (max-width: 900px) {
          .topbar { padding: 14px 18px; }
          .wrap { padding: 18px; }
          .grid { grid-template-columns: 1fr; gap: 18px; }
        }
        .empty {
          padding: 40px 20px; text-align: center;
          color: var(--secondary-text-color);
          background: var(--card-background-color, #161d26);
          border: 1px solid var(--divider-color, rgba(148,163,184,0.16));
          border-radius: 14px;
        }
        .panel-footer {
          text-align: center;
          padding: 6px 20px 28px;
          font-size: 0.76rem;
          color: var(--secondary-text-color);
          opacity: 0.8;
        }
        .panel-footer a {
          color: var(--mj-accent-2, #4e9cff);
          text-decoration: none;
          font-weight: 600;
        }
        .panel-footer a:hover { text-decoration: underline; }
      </style>
      <div class="topbar">
        <div class="brand">
          <button class="menu-btn" id="btnMenu" aria-label="Open menu" title="Toggle sidebar">
            ${this._icon("menu", 20)}
          </button>
          <img class="brand-logo" src="/myjps_static/icon.png?v=1.9.7" alt="MyJPS" />
          <div>
            <h1>MyJPS Energy Dashboard</h1>
            <div class="sub">Auto-discovered accounts, live usage, billing &amp; meter checks</div>
          </div>
        </div>
        <div class="right-bar">
          <div class="chips" id="chips"></div>
          <button class="chip" id="btnRefresh" title="Refresh all MyJPS sensors now">${this._icon("refresh", 14)}<span>Refresh</span></button>
          <div class="theme-wrap">
            <button class="chip" id="btnTheme" title="Switch theme">${this._icon("palette", 14)}<span id="activeThemeLabel">Theme</span></button>
            <div class="theme-menu" id="themeMenu" hidden>
              <div class="theme-menu-head"><span>Themes</span><span>${Object.keys(THEMES).length}</span></div>
              ${groupsHtml}
            </div>
          </div>
        </div>
      </div>
      <div class="wrap">
        <div class="grid" id="grid"></div>
      </div>
      <footer class="panel-footer">
        Made by <strong>D. Poyser</strong> &middot; <a href="https://poyser.me" target="_blank" rel="noopener">poyser.me</a>
      </footer>
      <div class="alerts-backdrop" id="alertsBackdrop" hidden>
        <div class="alerts-modal" role="dialog" aria-label="MyJPS Alerts">
          <div class="alerts-head">
            <h2>${this._icon("bell", 16)}MyJPS Alerts</h2>
            <button class="alerts-close" id="alertsClose">${this._icon("x", 13)}Close</button>
          </div>
          <div class="alerts-list" id="alertsList"></div>
        </div>
      </div>
    `;

    const btnMenu = this.shadowRoot.getElementById("btnMenu");
    if (btnMenu) {
      btnMenu.addEventListener("click", () => {
        this.dispatchEvent(
          new CustomEvent("hass-toggle-menu", {
            bubbles: true,
            composed: true,
          })
        );
      });
    }

    const btnRefresh = this.shadowRoot.getElementById("btnRefresh");
    if (btnRefresh) {
      btnRefresh.addEventListener("click", async () => {
        if (btnRefresh.disabled || !this._hass) return;
        btnRefresh.disabled = true;
        btnRefresh.classList.add("spinning");
        const label = btnRefresh.querySelector("span");
        if (label) label.textContent = "Refreshing…";
        try {
          await this._hass.callService("myjps", "refresh", {});
          for (const card of this._cards.values()) {
            if (typeof card._refreshLiveChart === "function") {
              card._refreshLiveChart();
            }
          }
        } catch (_err) {
          // ignore transient refresh errors
        } finally {
          btnRefresh.disabled = false;
          btnRefresh.classList.remove("spinning");
          if (label) label.textContent = "Refresh";
        }
      });
    }

    const btnTheme = this.shadowRoot.getElementById("btnTheme");
    const themeMenu = this.shadowRoot.getElementById("themeMenu");
    if (btnTheme && themeMenu) {
      btnTheme.addEventListener("click", (e) => {
        e.stopPropagation();
        this._themeMenuOpen = !this._themeMenuOpen;
        themeMenu.hidden = !this._themeMenuOpen;
      });
      themeMenu.querySelectorAll(".group-row").forEach((row) => {
        row.addEventListener("click", (e) => {
          if (e.target.closest(".theme-opt")) return;
          e.stopPropagation();
          const wasOpen = row.classList.contains("open");
          themeMenu.querySelectorAll(".group-row").forEach((r) => r.classList.remove("open"));
          if (!wasOpen) row.classList.add("open");
        });
      });
      themeMenu.querySelectorAll(".theme-opt").forEach((opt) => {
        opt.addEventListener("click", (e) => {
          e.stopPropagation();
          this._applyTheme(opt.dataset.theme);
          this._themeMenuOpen = false;
          themeMenu.hidden = true;
          themeMenu.querySelectorAll(".group-row").forEach((r) => r.classList.remove("open"));
        });
      });
      this.shadowRoot.addEventListener("click", () => {
        if (this._themeMenuOpen) {
          this._themeMenuOpen = false;
          themeMenu.hidden = true;
          themeMenu.querySelectorAll(".group-row").forEach((r) => r.classList.remove("open"));
        }
      });
    }

    const backdrop = this.shadowRoot.getElementById("alertsBackdrop");
    const closeBtn = this.shadowRoot.getElementById("alertsClose");
    if (backdrop) {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) this._toggleAlerts(false);
      });
    }
    if (closeBtn) {
      closeBtn.addEventListener("click", () => this._toggleAlerts(false));
    }
  }

  _esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  _fmtAlertDate(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return `${d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })} · ${d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    })}`;
  }

  _toggleAlerts(open) {
    this._alertsOpen = open;
    const backdrop = this.shadowRoot.getElementById("alertsBackdrop");
    if (!backdrop) return;
    if (open) {
      this._renderAlertsList();
      backdrop.hidden = false;
    } else {
      backdrop.hidden = true;
    }
  }

  _renderAlertsList() {
    const listEl = this.shadowRoot.getElementById("alertsList");
    if (!listEl) return;
    const unreadEntity = this._hass?.states?.["sensor.jps_notifications_unread_notifications"];
    const items = unreadEntity?.attributes?.notifications || [];
    if (!items.length) {
      listEl.innerHTML = `<div class="alert-msg" style="padding:18px 0;text-align:center;">No notifications found.</div>`;
      return;
    }
    listEl.innerHTML = items
      .map((n) => {
        const isUnread = String(n.state || "").toLowerCase() === "unread";
        const key = n.notificationKey || "";
        return `
          <div class="alert-item ${isUnread ? "unread" : ""}" ${isUnread && key ? `data-notif-key="${this._esc(key)}" title="Click to mark as read"` : ""}>
            <div class="alert-top">
              <span class="alert-title">${this._esc(n.title || "Notification")}</span>
              ${isUnread ? `<span class="alert-badge">Unread</span>` : ""}
            </div>
            <div class="alert-msg">${this._esc(n.message || "")}</div>
            <div class="alert-foot">
              <span class="alert-date">${this._fmtAlertDate(n.dateSent)}</span>
              ${isUnread && key ? `<button class="mark-read-btn" data-mark-key="${this._esc(key)}">${this._icon("check", 12)}Mark as read</button>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    const markRead = async (key, btn) => {
      if (!key || !this._hass) return;
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Marking…";
      }
      try {
        await this._hass.callService("myjps", "mark_notification_read", {
          notification_key: key,
        });
        const card = listEl.querySelector(`[data-notif-key="${key}"]`);
        if (card) {
          card.classList.remove("unread");
          card.removeAttribute("data-notif-key");
          card.removeAttribute("title");
          card.querySelector(".alert-badge")?.remove();
          card.querySelector(".mark-read-btn")?.remove();
        }
      } catch (_err) {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Retry";
        }
      }
    };

    listEl.querySelectorAll(".mark-read-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        markRead(btn.getAttribute("data-mark-key"), btn);
      });
    });
    listEl.querySelectorAll(".alert-item.unread[data-notif-key]").forEach((row) => {
      row.addEventListener("click", () => {
        const key = row.getAttribute("data-notif-key");
        const btn = row.querySelector(".mark-read-btn");
        markRead(key, btn);
      });
    });
  }

  _updateSummary() {
    const chipsEl = this.shadowRoot.getElementById("chips");
    if (!chipsEl) return;
    const states = this._hass?.states || {};
    const outages = states["sensor.jps_grid_outages_active_outages"];
    const affected = states["sensor.jps_grid_outages_customers_affected"];
    const unread = states["sensor.jps_notifications_unread_notifications"];

    const parts = [];
    if (outages && outages.state !== "unknown") {
      const cnt = Number(outages.state || 0);
      parts.push(
        `<button class="chip ${cnt > 0 ? "warn" : "ok"}" id="btnOutages" title="View outage history">${this._icon(cnt > 0 ? "alertTriangle" : "shieldCheck", 14)}Grid Outages: <strong>${cnt}</strong>${affected && affected.state !== "unknown" ? ` (${Number(affected.state).toLocaleString()} affected)` : ""}</button>`
      );
    }
    if (unread && unread.state !== "unknown") {
      const u = Number(unread.state || 0);
      parts.push(
        `<button class="chip ${u > 0 ? "warn" : ""}" id="btnAlerts" title="View notifications">${this._icon("bell", 14)}Unread Alerts: <strong>${u}</strong></button>`
      );
    }
    const html = parts.join("");
    if (html === this._lastChipsHtml) return;
    this._lastChipsHtml = html;
    chipsEl.innerHTML = html;
    const btnOutages = this.shadowRoot.getElementById("btnOutages");
    if (btnOutages) {
      btnOutages.addEventListener("click", () => {
        this.dispatchEvent(
          new CustomEvent("hass-more-info", {
            detail: { entityId: "sensor.jps_grid_outages_active_outages" },
            bubbles: true,
            composed: true,
          })
        );
      });
    }
    const btnAlerts = this.shadowRoot.getElementById("btnAlerts");
    if (btnAlerts) {
      btnAlerts.addEventListener("click", () => this._toggleAlerts(true));
    }
    if (this._alertsOpen) this._renderAlertsList();
  }

  _syncCards() {
    const grid = this.shadowRoot.getElementById("grid");
    if (!grid) return;
    const accounts = this._discoverAccounts();

    if (!accounts.length) {
      grid.innerHTML = `<div class="empty">No MyJPS accounts found yet. Make sure the integration is configured under <strong>Settings → Devices &amp; Services</strong>.</div>`;
      return;
    }

    const activeKeys = new Set(accounts.map((a) => a.prefix));
    for (const [k, el] of this._cards.entries()) {
      if (!activeKeys.has(k)) {
        el.remove();
        this._cards.delete(k);
      }
    }

    if (grid.querySelector(".empty")) {
      grid.innerHTML = "";
    }

    for (const acct of accounts) {
      let card = this._cards.get(acct.prefix);
      if (!card) {
        card = document.createElement("myjps-card");
        card.setConfig({
          title: acct.title,
          account_prefix: acct.prefix,
          account_number: acct.accountNumber,
          show_bills: true,
        });
        this._cards.set(acct.prefix, card);
        grid.appendChild(card);
      }
      card.hass = this._hass;
    }
  }
}

if (!customElements.get("myjps-panel")) {
  customElements.define("myjps-panel", MyJPSPanel);
}
