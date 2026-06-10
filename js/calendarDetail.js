/**
 * calendarDetail.js
 * Phase 2.6.2 — Calendar date detail panel with tabbed sections.
 * Bills | Transactions | Investments | Reminders
 */

import { currency, dateLabel, daysUntil, escapeHtml, normalizeDate } from "./utils.js";

let _activeDate = null;
let _activeDetailTab = "bills";

export function renderCalendarDetailPanel(containerId, date, { bills, transactions, investments, accounts }) {
  const container = document.getElementById(containerId);
  if (!container) return;

  _activeDate = date;
  const dateStr = date ? dateLabel(date) : "No date selected";

  const dayBills = date ? bills.filter((b) => normalizeDate(b.dueDate) === date) : [];
  const dayTxns = date ? transactions.filter((t) => normalizeDate(t.date) === date) : [];
  const dayInvs = date ? investments.filter((inv) => inv.sipDay && new Date(date).getDate() >= inv.sipDay) : [];

  const tabLabels = [
    { id: "bills", label: `Bills (${dayBills.length})` },
    { id: "txns", label: `Transactions (${dayTxns.length})` },
    { id: "inv", label: `Investments (${dayInvs.length})` },
    { id: "reminders", label: "Reminders" },
  ];

  container.innerHTML = `
    <div class="cal-detail">
      <div class="cal-detail__header">
        <strong>${escapeHtml(dateStr)}</strong>
        <button class="small ghost" id="calDetailCloseBtn" type="button">✕</button>
      </div>
      <div class="cal-detail__tabs">
        ${tabLabels.map((t) => `
          <button class="small ${t.id === _activeDetailTab ? "" : "ghost"}"
            data-cal-tab="${t.id}" type="button">${escapeHtml(t.label)}</button>
        `).join("")}
      </div>
      <div class="cal-detail__body" id="calDetailBody"></div>
    </div>
  `;

  renderDetailTab({ bills: dayBills, transactions: dayTxns, investments: dayInvs, accounts });

  container.querySelectorAll("[data-cal-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      _activeDetailTab = btn.dataset.calTab;
      container.querySelectorAll("[data-cal-tab]").forEach((b) => b.classList.toggle("ghost", b !== btn));
      renderDetailTab({ bills: dayBills, transactions: dayTxns, investments: dayInvs, accounts });
    });
  });

  document.getElementById("calDetailCloseBtn")?.addEventListener("click", () => {
    container.innerHTML = "";
    _activeDate = null;
  });
}

function renderDetailTab({ bills, transactions, investments, accounts }) {
  const body = document.getElementById("calDetailBody");
  if (!body) return;

  if (_activeDetailTab === "bills") {
    if (!bills.length) { body.innerHTML = `<p style="color:var(--text-muted);padding:12px 0;">No bills on this date.</p>`; return; }
    body.innerHTML = `<table><thead><tr><th>Bill</th><th>Amount</th><th>Status</th><th>Days</th></tr></thead><tbody>
      ${bills.map((b) => {
        const days = daysUntil(b.dueDate);
        return `<tr>
          <td>${escapeHtml(b.name)}</td>
          <td>${currency(b.amount)}</td>
          <td><span class="status ${b.status === "Paid" ? "paid" : "pending"}">${escapeHtml(b.status)}</span></td>
          <td>${days < 0 ? `${Math.abs(days)}d late` : `${days}d`}</td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
    return;
  }

  if (_activeDetailTab === "txns") {
    if (!transactions.length) { body.innerHTML = `<p style="color:var(--text-muted);padding:12px 0;">No transactions on this date.</p>`; return; }
    const accById = Object.fromEntries((accounts || []).map((a) => [a.id, a.name]));
    body.innerHTML = `<table><thead><tr><th>Description</th><th>Category</th><th>Account</th><th>Amount</th></tr></thead><tbody>
      ${transactions.map((t) => {
        const pos = Number(t.amount) >= 0;
        return `<tr>
          <td>${escapeHtml(t.description || "")}</td>
          <td>${escapeHtml(t.category || "")}</td>
          <td>${escapeHtml(accById[t.accountId] || "")}</td>
          <td class="${pos ? "positive" : "negative"}">${pos ? "+" : "-"}${currency(Math.abs(t.amount))}</td>
        </tr>`;
      }).join("")}
    </tbody></table>`;
    return;
  }

  if (_activeDetailTab === "inv") {
    if (!investments.length) { body.innerHTML = `<p style="color:var(--text-muted);padding:12px 0;">No SIPs due around this date.</p>`; return; }
    body.innerHTML = `<table><thead><tr><th>Investment</th><th>Type</th><th>SIP Amount</th></tr></thead><tbody>
      ${investments.map((inv) => `<tr>
        <td>${escapeHtml(inv.name)}</td>
        <td>${escapeHtml(inv.type)}</td>
        <td>${currency(inv.sipAmount || 0)}</td>
      </tr>`).join("")}
    </tbody></table>`;
    return;
  }

  if (_activeDetailTab === "reminders") {
    body.innerHTML = `<p style="color:var(--text-muted);padding:12px 0;">Reminder system — coming soon. Bills and SIPs on this date are shown above.</p>`;
  }
}
