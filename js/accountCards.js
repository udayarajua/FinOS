/**
 * accountCards.js
 * Phase 2.6.2 — Premium account card display system.
 * Modes: compact | detailed | premium
 * Layouts: vertical | horizontal
 * Hover balance animation with debounce.
 */

import { db } from "./db.js";
import { currency, escapeHtml } from "./utils.js";

// ── Settings persistence ─────────────────────────────────────────────────────
const SETTINGS_KEY = "card_display_settings";

export const DEFAULTS = { mode: "detailed", layout: "horizontal" };

export async function loadCardSettings() {
  try {
    const entry = await db.get("settings", SETTINGS_KEY);
    return { ...DEFAULTS, ...(entry?.value || {}) };
  } catch (_) {
    return { ...DEFAULTS };
  }
}

export async function saveCardSettings(settings) {
  await db.put("settings", { id: SETTINGS_KEY, value: settings });
}

// ── Bank logo watermark data (initials + brand colors) ───────────────────────
// Full logo images would need network; we use SVG text watermarks instead.
const BANK_BRANDS = {
  hdfc:    { abbr: "HDFC",   color: "#003366" },
  sbi:     { abbr: "SBI",    color: "#2255a4" },
  icici:   { abbr: "ICICI",  color: "#f06a25" },
  axis:    { abbr: "AXIS",   color: "#840000" },
  kotak:   { abbr: "KOTAK",  color: "#e12019" },
  pnb:     { abbr: "PNB",    color: "#b22234" },
  paytm:   { abbr: "Paytm",  color: "#002970" },
  phonepe: { abbr: "PhonePe",color: "#5f259f" },
  gpay:    { abbr: "GPay",   color: "#1a73e8" },
  cash:    { abbr: "CASH",   color: "#2d6a4f" },
  bitcoin: { abbr: "BTC",    color: "#f7931a" },
  crypto:  { abbr: "CRYPTO", color: "#627eea" },
};

function getBrand(name = "") {
  const lower = name.toLowerCase();
  for (const [key, brand] of Object.entries(BANK_BRANDS)) {
    if (lower.includes(key)) return brand;
  }
  // Fallback: use first letters
  const abbr = name.split(/\s+/).map(w => w[0]).join("").toUpperCase().slice(0, 5);
  return { abbr, color: "#1e3a5f" };
}

// ── Balance animation ────────────────────────────────────────────────────────
const animCooldowns = new WeakMap();

export function animateBalance(el, targetValue, durationMs = 900) {
  if (!el) return;
  if (animCooldowns.has(el) && Date.now() - animCooldowns.get(el) < 1500) return;
  animCooldowns.set(el, Date.now());

  const start = Date.now();
  const startVal = 0;
  const endVal = Math.abs(targetValue);
  const negative = targetValue < 0;
  const prefix = negative ? "-" : "";

  function tick() {
    const elapsed = Date.now() - start;
    const progress = Math.min(elapsed / durationMs, 1);
    // ease-out cubic
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = startVal + (endVal - startVal) * eased;
    el.textContent = prefix + currency(current);
    if (progress < 1) requestAnimationFrame(tick);
    else el.textContent = prefix + currency(targetValue < 0 ? -endVal : endVal);
  }

  requestAnimationFrame(tick);
}

// ── Card HTML generators ─────────────────────────────────────────────────────

function cardTypeIcon(type) {
  const icons = {
    "Bank": "🏦", "Credit Card": "💳", "Wallet": "👛",
    "Cash": "💵", "UPI": "📱", "Investment": "📈", "Crypto": "₿"
  };
  return icons[type] || "🏦";
}

function compactCard(account) {
  const pos = account.balance >= 0;
  return `
    <div class="acc-card acc-card--compact" data-account-id="${escapeHtml(account.id)}"
         data-balance="${account.balance}">
      <div class="acc-card__name">${escapeHtml(account.name)}</div>
      <div class="acc-card__balance acc-bal ${pos ? "positive" : "negative"}">${currency(account.balance)}</div>
    </div>`;
}

function detailedCard(account) {
  const pos = account.balance >= 0;
  return `
    <div class="acc-card acc-card--detailed" data-account-id="${escapeHtml(account.id)}"
         data-balance="${account.balance}">
      <div class="acc-card__header">
        <span class="acc-card__icon">${cardTypeIcon(account.type)}</span>
        <span class="acc-card__type">${escapeHtml(account.type)}</span>
      </div>
      <div class="acc-card__name">${escapeHtml(account.name)}</div>
      <div class="acc-card__row">
        <span>Opening</span>
        <span>${currency(account.openingBalance || 0)}</span>
      </div>
      <div class="acc-card__balance acc-bal ${pos ? "positive" : "negative"}">${currency(account.balance)}</div>
      ${account.type === "Credit Card" && account.creditLimit ? `
        <div class="acc-card__util-bar">
          <div class="acc-card__util-fill" style="width:${Math.min(account.utilization || 0, 100)}%"></div>
        </div>
        <div class="acc-card__util-label">${Math.round(account.utilization || 0)}% used of ${currency(account.creditLimit)}</div>
      ` : ""}
    </div>`;
}

function premiumCard(account) {
  const brand = getBrand(account.name);
  const pos = account.balance >= 0;
  const now = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `
    <div class="acc-card acc-card--premium" data-account-id="${escapeHtml(account.id)}"
         data-balance="${account.balance}" style="--brand-color:${brand.color};">
      <div class="acc-card__watermark">${escapeHtml(brand.abbr)}</div>
      <div class="acc-card__shine"></div>
      <div class="acc-card__header">
        <span class="acc-card__icon">${cardTypeIcon(account.type)}</span>
        <span class="acc-card__type">${escapeHtml(account.type)}</span>
      </div>
      <div class="acc-card__name">${escapeHtml(account.name)}</div>
      <div class="acc-card__balance-label">Current Balance</div>
      <div class="acc-card__balance acc-bal acc-card__balance--large ${pos ? "positive" : "negative"}">${currency(account.balance)}</div>
      <div class="acc-card__footer">
        <span>${currency(account.openingBalance || 0)} opening</span>
        <span>${now}</span>
      </div>
      ${account.type === "Credit Card" && account.creditLimit ? `
        <div class="acc-card__util-bar">
          <div class="acc-card__util-fill" style="width:${Math.min(account.utilization || 0, 100)}%"></div>
        </div>
        <div class="acc-card__util-label">${Math.round(account.utilization || 0)}% of ${currency(account.creditLimit)}</div>
      ` : ""}
    </div>`;
}

// ── Main renderer ────────────────────────────────────────────────────────────

export function renderAccountCards(containerId, ledger, settings = DEFAULTS) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const { mode, layout } = settings;
  container.className = `acc-cards-wrap acc-cards-wrap--${layout}`;

  const html = ledger.map((account) => {
    if (mode === "compact") return compactCard(account);
    if (mode === "premium") return premiumCard(account);
    return detailedCard(account);
  }).join("");

  container.innerHTML = html || `<p style="color:var(--text-muted);">No accounts found.</p>`;

  // Attach hover animation listeners
  container.querySelectorAll(".acc-card").forEach((card) => {
    const balEl = card.querySelector(".acc-bal");
    const balance = parseFloat(card.dataset.balance || 0);
    if (!balEl || !Number.isFinite(balance)) return;

    card.addEventListener("mouseenter", () => {
      animateBalance(balEl, balance);
    });
  });
}
