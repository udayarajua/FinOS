/**
 * investmentForms.js
 * Phase 2.6.2 — Smart conditional investment form.
 * Shows only relevant fields per investment type.
 * Also handles Indian FD (Cumulative / Non-Cumulative) calculations.
 */

import { currency } from "./utils.js";

// ── Field visibility map per type ────────────────────────────────────────────
const TYPE_FIELDS = {
  "SIP": [
    "name", "investedType", "sipAmount", "sipFrequency", "sipDay", "sipAccountId", "recurringSip", "startDate", "endDate"
  ],
  "Mutual Fund": [
    "name", "investedType", "fundUnits", "fundNav", "invested", "currentValue", "sipAmount", "sipFrequency", "sipDay", "sipAccountId", "recurringSip"
  ],
  "Stock": [
    "name", "investedType", "ticker", "quantity", "avgCost", "currentValue", "broker"
  ],
  "Crypto": [
    "name", "investedType", "coinName", "quantity", "purchasePrice", "currentValue", "wallet"
  ],
  "Gold": [
    "name", "investedType", "goldType", "quantity", "purchasePrice", "currentValue"
  ],
  "Fixed Deposit": [
    "name", "investedType", "invested", "currentValue", "fdRate", "fdStart", "fdTenure", "fdCompounding", "fdType", "fdPayoutFreq"
  ],
  "ETF": [
    "name", "investedType", "ticker", "quantity", "avgCost", "currentValue", "broker"
  ],
  "Retirement": [
    "name", "investedType", "invested", "currentValue", "sipAmount", "sipFrequency", "sipAccountId"
  ],
};

// Fallback: show base fields for unknown types
const BASE_FIELDS = ["name", "investedType", "invested", "currentValue"];

// All known extra field ids in the smart form
const ALL_EXTRA_FIELDS = [
  "sipAmount", "sipFrequency", "sipDay", "sipAccountId", "recurringSip",
  "startDate", "endDate",
  "fundUnits", "fundNav",
  "ticker", "quantity", "avgCost", "broker",
  "coinName", "purchasePrice", "wallet",
  "goldType",
  "fdRate", "fdStart", "fdTenure", "fdCompounding", "fdType", "fdPayoutFreq",
  "fdCalcResult",
];

export function applySmartForm(formId) {
  const form = document.getElementById(formId);
  if (!form) return;

  const typeInput = form.querySelector("[name='investedType']");
  if (!typeInput) return;

  function update() {
    const type = typeInput.value || "Mutual Fund";
    const allowed = new Set(TYPE_FIELDS[type] || BASE_FIELDS);

    ALL_EXTRA_FIELDS.forEach((fieldName) => {
      const wrap = form.querySelector(`[data-inv-field="${fieldName}"]`);
      if (wrap) wrap.style.display = allowed.has(fieldName) ? "" : "none";
    });

    // FD payout frequency: only show for Non-Cumulative
    const fdPayoutWrap = form.querySelector(`[data-inv-field="fdPayoutFreq"]`);
    if (fdPayoutWrap) {
      const fdTypeEl = form.querySelector("[name='fdType']");
      fdPayoutWrap.style.display = (type === "Fixed Deposit" && fdTypeEl?.value === "Non-Cumulative") ? "" : "none";
    }

    updateFdCalc(form, type);
  }

  typeInput.addEventListener("change", update);
  form.querySelector("[name='fdType']")?.addEventListener("change", update);
  form.querySelector("[name='fdRate']")?.addEventListener("input", () => updateFdCalc(form, typeInput.value));
  form.querySelector("[name='invested']")?.addEventListener("input", () => updateFdCalc(form, typeInput.value));
  form.querySelector("[name='fdTenure']")?.addEventListener("input", () => updateFdCalc(form, typeInput.value));
  form.querySelector("[name='fdCompounding']")?.addEventListener("change", () => updateFdCalc(form, typeInput.value));

  update(); // initial apply
}

function updateFdCalc(form, type) {
  if (type !== "Fixed Deposit") return;
  const result = form.querySelector("#fdCalcResult");
  if (!result) return;

  const principal = parseFloat(form.querySelector("[name='invested']")?.value || 0);
  const rate = parseFloat(form.querySelector("[name='fdRate']")?.value || 0);
  const tenure = parseFloat(form.querySelector("[name='fdTenure']")?.value || 0); // months
  const compounding = form.querySelector("[name='fdCompounding']")?.value || "Quarterly";
  const fdType = form.querySelector("[name='fdType']")?.value || "Cumulative";

  if (!principal || !rate || !tenure) { result.textContent = ""; return; }

  const n = { "Monthly": 12, "Quarterly": 4, "Half-Yearly": 2, "Yearly": 1 }[compounding] || 4;
  const t = tenure / 12; // years
  const r = rate / 100;

  let maturity, accrued;

  if (fdType === "Cumulative") {
    // A = P(1 + r/n)^(n*t)
    maturity = principal * Math.pow(1 + r / n, n * t);
    accrued = maturity - principal;
    result.innerHTML = `
      <div class="fd-calc">
        <span>Maturity Value: <strong class="positive">${currency(maturity)}</strong></span>
        <span>Accrued Interest: <strong class="positive">${currency(accrued)}</strong></span>
      </div>`;
  } else {
    // Non-Cumulative: simple periodic interest
    const payoutFreq = form.querySelector("[name='fdPayoutFreq']")?.value || "Quarterly";
    const payoutsPerYear = { "Monthly": 12, "Quarterly": 4, "Half-Yearly": 2, "Yearly": 1 }[payoutFreq] || 4;
    const payoutPerPeriod = (principal * r) / payoutsPerYear;
    const totalPayouts = Math.round(payoutsPerYear * t);
    const totalInterest = payoutPerPeriod * totalPayouts;
    result.innerHTML = `
      <div class="fd-calc">
        <span>Per Payout: <strong class="positive">${currency(payoutPerPeriod)}</strong></span>
        <span>Total Payouts: <strong>${totalPayouts}</strong></span>
        <span>Total Interest: <strong class="positive">${currency(totalInterest)}</strong></span>
        <span>Principal Returned: <strong>${currency(principal)}</strong> at maturity</span>
      </div>`;
  }
}

/**
 * Returns initial field values when editing an existing investment
 * Maps legacy "type" field to the new investedType field.
 */
export function normalizeInvestmentFormData(inv) {
  return {
    ...inv,
    investedType: inv.type || inv.investedType || "Mutual Fund",
  };
}
