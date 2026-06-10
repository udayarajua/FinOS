/**
 * themes.js
 * CSS-variable-based theme engine. Persists selection in IndexedDB.
 */

import { db } from "./db.js";

export const THEMES = {
  "dark-fintech": {
    label: "Dark Fintech",
    vars: {
      "--bg-root": "#0b1020",
      "--bg-surface": "rgba(17,24,39,0.85)",
      "--bg-sidebar": "rgba(15,23,42,0.95)",
      "--bg-input": "#111827",
      "--border": "rgba(255,255,255,0.06)",
      "--border-hover": "rgba(125,211,252,0.5)",
      "--text-primary": "#e6edf7",
      "--text-muted": "#94a3b8",
      "--text-nav": "#cbd5e1",
      "--accent": "#7dd3fc",
      "--accent-glow": "rgba(125,211,252,0.12)",
      "--positive": "#4ade80",
      "--negative": "#f87171",
      "--btn-gradient": "linear-gradient(135deg,#2563eb,#06b6d4)",
      "--btn-ghost": "rgba(148,163,184,0.14)",
      "--card-hover-shadow": "0 20px 45px rgba(0,0,0,0.35)",
      "--progress-gradient": "linear-gradient(135deg,#22c55e,#06b6d4)",
      "--grid-color": "rgba(148,163,184,0.12)"
    }
  },
  "cyber-ops": {
    label: "Cyber IT Ops",
    vars: {
      "--bg-root": "#050a0f",
      "--bg-surface": "rgba(5,15,25,0.92)",
      "--bg-sidebar": "rgba(4,12,24,0.98)",
      "--bg-input": "#060e18",
      "--border": "rgba(0,255,200,0.08)",
      "--border-hover": "rgba(0,255,200,0.6)",
      "--text-primary": "#cffafe",
      "--text-muted": "#67e8f9",
      "--text-nav": "#a5f3fc",
      "--accent": "#00ffc8",
      "--accent-glow": "rgba(0,255,200,0.15)",
      "--positive": "#00ff9d",
      "--negative": "#ff4d6d",
      "--btn-gradient": "linear-gradient(135deg,#0d4f3c,#00ffc8)",
      "--btn-ghost": "rgba(0,255,200,0.1)",
      "--card-hover-shadow": "0 0 35px rgba(0,255,200,0.2)",
      "--progress-gradient": "linear-gradient(135deg,#00ffc8,#00b4d8)",
      "--grid-color": "rgba(0,255,200,0.06)"
    }
  },
  "amoled": {
    label: "AMOLED",
    vars: {
      "--bg-root": "#000000",
      "--bg-surface": "rgba(10,10,10,0.95)",
      "--bg-sidebar": "rgba(6,6,6,0.99)",
      "--bg-input": "#0a0a0a",
      "--border": "rgba(255,255,255,0.04)",
      "--border-hover": "rgba(168,85,247,0.6)",
      "--text-primary": "#f5f5f5",
      "--text-muted": "#737373",
      "--text-nav": "#a3a3a3",
      "--accent": "#a855f7",
      "--accent-glow": "rgba(168,85,247,0.1)",
      "--positive": "#22c55e",
      "--negative": "#ef4444",
      "--btn-gradient": "linear-gradient(135deg,#6b21a8,#a855f7)",
      "--btn-ghost": "rgba(168,85,247,0.1)",
      "--card-hover-shadow": "0 0 40px rgba(168,85,247,0.15)",
      "--progress-gradient": "linear-gradient(135deg,#a855f7,#6366f1)",
      "--grid-color": "rgba(255,255,255,0.05)"
    }
  },
  "light-pro": {
    label: "Light Professional",
    vars: {
      "--bg-root": "#f8fafc",
      "--bg-surface": "rgba(255,255,255,0.95)",
      "--bg-sidebar": "rgba(241,245,249,0.98)",
      "--bg-input": "#f1f5f9",
      "--border": "rgba(0,0,0,0.08)",
      "--border-hover": "rgba(37,99,235,0.4)",
      "--text-primary": "#0f172a",
      "--text-muted": "#64748b",
      "--text-nav": "#475569",
      "--accent": "#2563eb",
      "--accent-glow": "rgba(37,99,235,0.08)",
      "--positive": "#16a34a",
      "--negative": "#dc2626",
      "--btn-gradient": "linear-gradient(135deg,#1d4ed8,#0891b2)",
      "--btn-ghost": "rgba(100,116,139,0.12)",
      "--card-hover-shadow": "0 12px 30px rgba(0,0,0,0.08)",
      "--progress-gradient": "linear-gradient(135deg,#16a34a,#0891b2)",
      "--grid-color": "rgba(0,0,0,0.06)"
    }
  },
  "minimal-corp": {
    label: "Minimal Corporate",
    vars: {
      "--bg-root": "#1a1a2e",
      "--bg-surface": "rgba(22,22,50,0.88)",
      "--bg-sidebar": "rgba(16,16,40,0.96)",
      "--bg-input": "#16213e",
      "--border": "rgba(255,255,255,0.07)",
      "--border-hover": "rgba(230,179,90,0.55)",
      "--text-primary": "#e8e8f0",
      "--text-muted": "#9090b0",
      "--text-nav": "#c0c0d8",
      "--accent": "#e6b35a",
      "--accent-glow": "rgba(230,179,90,0.1)",
      "--positive": "#56cf8e",
      "--negative": "#e05c6d",
      "--btn-gradient": "linear-gradient(135deg,#2d2d6b,#e6b35a)",
      "--btn-ghost": "rgba(230,179,90,0.1)",
      "--card-hover-shadow": "0 16px 40px rgba(0,0,0,0.4)",
      "--progress-gradient": "linear-gradient(135deg,#e6b35a,#56cf8e)",
      "--grid-color": "rgba(255,255,255,0.07)"
    }
  }
};

export function applyTheme(themeId) {
  // military-v2 is handled entirely via CSS [data-theme="military-v2"] selectors
  // Just set the body attribute; no need to inject CSS vars
  if (themeId === "military-v2") {
    document.body.setAttribute("data-theme", "military-v2");
    return;
  }
  const theme = THEMES[themeId] || THEMES["dark-fintech"];
  const root = document.documentElement;
  Object.entries(theme.vars).forEach(([key, val]) => root.style.setProperty(key, val));
  document.body.setAttribute("data-theme", themeId);
}

export async function loadSavedTheme() {
  try {
    const setting = await db.get("settings", "theme");
    const themeId = setting?.value || "dark-fintech";
    applyTheme(themeId);
    return themeId;
  } catch (_) {
    applyTheme("dark-fintech");
    return "dark-fintech";
  }
}

export async function saveTheme(themeId) {
  await db.put("settings", { id: "theme", value: themeId });
  applyTheme(themeId);
}
