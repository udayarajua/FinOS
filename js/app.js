import { db } from "./db.js";
import {
  seedAccounts, seedBills, seedBudgets, seedCategories,
  seedGoals, seedInvestments, seedLoans, seedTransactions
} from "./seed.js";
import { exportCSV, exportXLSX, importFinanceFile } from "./importExport.js";
import { renderCharts } from "./charts.js";
import { accountName, buildAccountLedger, groupAccountsByType } from "./engines/accounts.js";
import { buildBillCalendar } from "./engines/calendar.js";
import { categorySubcategories, findSimilarCategory, merchantSuggestion } from "./engines/categories.js";
import { quickFilter } from "./engines/dates.js";
import { dueSipInvestments, inferInvestmentId, sipSourceKey } from "./engines/investments.js";
import { createTransfer, hasDuplicateTransaction, normalizeTransaction, recentTransactions } from "./engines/transactions.js";
import { forecastMonthEnd, generateInsights, topCategories } from "./engines/analytics.js";
import { selectDerivedState } from "./selectors.js";
import {
  currency, dateLabel, dateToISO, daysUntil, escapeHtml,
  monthKey, normalizeDate, numberValue, percent, todayISO, uid
} from "./utils.js";

// Phase 2.5 modules
import { takeSnapshot, listSnapshots, restoreSnapshot, deleteSnapshot } from "./snapshots.js";
import { exportJSON, importJSON, recordBackupEvent } from "./backup.js";
import { logError, logInfo, logWarn, getLogs, clearLogs } from "./logger.js";
import { THEMES, loadSavedTheme, saveTheme } from "./themes.js";
import { confirmDelete, confirmDangerousAction, showConfirm } from "./confirm.js";
import { renderDBManager } from "./dbManager.js";

// Phase 2.6.2 modules
import { loadCardSettings, saveCardSettings, renderAccountCards, DEFAULTS as CARD_DEFAULTS } from "./accountCards.js";
import { applySmartForm, normalizeInvestmentFormData } from "./investmentForms.js";
import { renderCalendarDetailPanel } from "./calendarDetail.js";

const state = {
  accounts: [],
  transactions: [],
  investments: [],
  bills: [],
  loans: [],
  budgets: [],
  categories: [],
  goals: [],
  billDateFilter: "",
  filters: {
    mode: "month",
    month: monthKey(),
    year: new Date().getFullYear(),
    from: "",
    to: ""
  },
  drilldown: null,
  activeTab: "dashboard",
  expenseChartMode: "expense", // or "income"
  cardSettings: { ...CARD_DEFAULTS },
  visualMode: "professional" // or "advanced"
};

document.addEventListener("DOMContentLoaded", init);

async function init() {
  await loadSavedTheme();
  await seedIfEmpty();
  await loadState();
  // Load card display settings
  state.cardSettings = await loadCardSettings();
  // Load visual mode
  try {
    const vs = await db.get("settings", "visual_mode");
    state.visualMode = vs?.value || "professional";
  } catch (_) {}
  applyVisualMode(state.visualMode);
  bindEvents();
  // Wire smart investment form
  applySmartForm("investmentForm");
  render();
}

async function seedIfEmpty() {
  const meta = await db.get("settings", "meta");
  const accounts = await db.getAll("accounts");
  if (!meta?.seededAt) {
    await Promise.all([
      db.bulkPut("accounts", seedAccounts),
      db.bulkPut("transactions", seedTransactions),
      db.bulkPut("investments", seedInvestments),
      db.bulkPut("bills", seedBills),
      db.bulkPut("loans", seedLoans),
      db.bulkPut("budgets", seedBudgets),
      db.bulkPut("categories", seedCategories),
      db.bulkPut("goals", seedGoals),
      db.put("settings", { id: "meta", seededAt: new Date().toISOString() })
    ]);
    return;
  }

  const [budgets, categories, goals] = await Promise.all([
    db.getAll("budgets"),
    db.getAll("categories"),
    db.getAll("goals")
  ]);

  const legacyCash = accounts.filter((a) => a.type === "Cash");

  await Promise.all([
    budgets.length ? Promise.resolve() : db.bulkPut("budgets", seedBudgets),
    categories.length ? Promise.resolve() : db.bulkPut("categories", seedCategories),
    goals.length ? Promise.resolve() : db.bulkPut("goals", seedGoals),
    legacyCash.length
      ? db.bulkPut("accounts", legacyCash.map((a) => ({ ...a, type: "Wallet" })))
      : Promise.resolve()
  ]);
}

async function loadState() {
  const [accounts, transactions, investments, bills, loans, budgets, categories, goals] = await Promise.all([
    db.getAll("accounts"),
    db.getAll("transactions"),
    db.getAll("investments"),
    db.getAll("bills"),
    db.getAll("loans"),
    db.getAll("budgets"),
    db.getAll("categories"),
    db.getAll("goals")
  ]);

  state.accounts = accounts;
  const linkedTransactions = transactions.map((t) => {
    if (t.investmentId) return t;
    const investmentId = inferInvestmentId(investments, t);
    return investmentId ? { ...t, investmentId } : t;
  });
  const changedLinks = linkedTransactions.filter((t, i) => t.investmentId !== transactions[i].investmentId);
  if (changedLinks.length) await db.bulkPut("transactions", changedLinks);
  state.transactions = linkedTransactions;
  state.investments = investments;
  state.bills = bills;
  state.loans = loans;
  state.budgets = budgets;
  state.categories = categories;
  state.goals = goals;
}

function bindEvents() {
  document.querySelectorAll("[data-tab]").forEach((item) => {
    item.addEventListener("click", () => showTab(item.dataset.tab));
  });

  document.getElementById("applyFilterButton").addEventListener("click", applyGlobalFilter);
  document.getElementById("clearDrilldownButton").addEventListener("click", clearDrilldown);
  document.getElementById("filterMode").addEventListener("change", updateFilterVisibility);
  document.querySelectorAll("[data-quick-filter]").forEach((button) => {
    button.addEventListener("click", () => applyQuickFilter(button.dataset.quickFilter));
  });

  document.getElementById("importButton").addEventListener("click", importSelectedFile);
  document.getElementById("exportCsvButton").addEventListener("click", exportCSV);
  document.getElementById("exportXlsxButton").addEventListener("click", exportXLSX);

  // Phase 2.5: JSON backup
  document.getElementById("exportJsonButton")?.addEventListener("click", async () => {
    try {
      const meta = await exportJSON();
      await recordBackupEvent(meta);
      logInfo("backup", "JSON export completed", JSON.stringify(meta.recordCounts));
      alert("JSON backup exported successfully.");
      renderBackupHistory();
    } catch (err) {
      logError("backup", "JSON export failed", err.message);
      alert("Export failed: " + err.message);
    }
  });

  document.getElementById("importJsonButton")?.addEventListener("click", () => {
    document.getElementById("jsonFile")?.click();
  });

  document.getElementById("jsonFile")?.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const confirmed = await showConfirm({
      title: "Restore from JSON Backup?",
      message: "This will OVERWRITE all current data with the backup contents. A safety snapshot will be taken first.",
      confirmLabel: "Restore"
    });
    if (!confirmed) { e.target.value = ""; return; }
    try {
      const result = await importJSON(file);
      logInfo("backup", "JSON import completed", JSON.stringify(result.counts));
      await refresh();
      alert(`Backup restored! Records: ${Object.values(result.counts).join(", ")}`);
    } catch (err) {
      logError("backup", "JSON import failed", err.message);
      alert("Import failed: " + err.message);
    }
    e.target.value = "";
  });

  document.getElementById("generateBillsButton").addEventListener("click", generateDueBills);
  document.getElementById("generateSipsButton").addEventListener("click", generateDueSips);

  document.getElementById("transactionForm").addEventListener("submit", saveTransaction);
  document.getElementById("transferForm").addEventListener("submit", saveTransfer);
  document.getElementById("accountForm").addEventListener("submit", saveAccount);
  document.getElementById("billForm").addEventListener("submit", saveBill);
  document.getElementById("investmentForm").addEventListener("submit", saveInvestment);
  document.getElementById("loanForm").addEventListener("submit", saveLoan);
  document.getElementById("budgetForm").addEventListener("submit", saveBudget);
  document.getElementById("categoryForm").addEventListener("submit", saveCategory);
  document.getElementById("goalForm").addEventListener("submit", saveGoal);
  document.getElementById("mergeCategoryForm").addEventListener("submit", mergeCategories);
  document.getElementById("transactionSearch").addEventListener("input", render);
  document.getElementById("quickAddButton").addEventListener("click", openQuickAdd);
  document.getElementById("closeQuickAddButton").addEventListener("click", closeQuickAdd);
  document.getElementById("quickTransactionForm").addEventListener("submit", saveQuickTransaction);

  document.querySelectorAll("[data-merchant-description]").forEach((input) => {
    input.addEventListener("blur", () => autofillMerchant(input.form));
  });
  document.querySelectorAll("[data-category-input]").forEach((input) => {
    input.addEventListener("input", () => populateSubcategoryOptions(input.value));
  });
  document.addEventListener("keydown", handleKeyboardShortcuts);
  document.body.addEventListener("click", handleGlobalAction);

  // Theme selector
  document.getElementById("themeSelect")?.addEventListener("change", async (e) => {
    await saveTheme(e.target.value);
  });

  // Dashboard chart toggle
  document.getElementById("chartToggleExpense")?.addEventListener("click", () => {
    state.expenseChartMode = "expense";
    updateChartToggleUI();
    renderCharts(chartContext());
  });
  document.getElementById("chartToggleIncome")?.addEventListener("click", () => {
    state.expenseChartMode = "income";
    updateChartToggleUI();
    renderCharts(chartContext());
  });

  // Snapshots
  document.getElementById("takeSnapshotBtn")?.addEventListener("click", async () => {
    const id = await takeSnapshot("manual");
    logInfo("snapshot", "Manual snapshot taken", id);
    await renderSnapshotList();
    alert("Snapshot saved.");
  });

  // Logs
  document.getElementById("clearLogsBtn")?.addEventListener("click", async () => {
    await clearLogs();
    await renderLogsPanel();
  });

  // ── Phase 2.6.2 ────────────────────────────────────────────────────────────

  // Account card display mode (dashboard inline selects)
  document.getElementById("cardModeSelect")?.addEventListener("change", async (e) => {
    state.cardSettings.mode = e.target.value;
    await saveCardSettings(state.cardSettings);
    renderDashboardAccountCards();
    syncCardSettingsUI();
  });
  document.getElementById("cardLayoutSelect")?.addEventListener("change", async (e) => {
    state.cardSettings.layout = e.target.value;
    await saveCardSettings(state.cardSettings);
    renderDashboardAccountCards();
    syncCardSettingsUI();
  });

  // Account card settings in Settings tab
  document.getElementById("saveCardSettingsBtn")?.addEventListener("click", async () => {
    const mode = document.getElementById("settingsCardMode")?.value || "detailed";
    const layout = document.getElementById("settingsCardLayout")?.value || "horizontal";
    state.cardSettings = { mode, layout };
    await saveCardSettings(state.cardSettings);
    renderDashboardAccountCards();
    syncCardSettingsUI();
    alert("Card settings saved.");
  });

  // Visual mode (dashboard panel buttons)
  document.getElementById("visualModeProBtn")?.addEventListener("click", async () => {
    state.visualMode = "professional";
    applyVisualMode("professional");
    await db.put("settings", { id: "visual_mode", value: "professional" });
    updateVisualModeUI();
  });
  document.getElementById("visualModeAdvBtn")?.addEventListener("click", async () => {
    state.visualMode = "advanced";
    applyVisualMode("advanced");
    await db.put("settings", { id: "visual_mode", value: "advanced" });
    updateVisualModeUI();
  });

  // Visual mode in Settings select
  document.getElementById("visualModeSelect")?.addEventListener("change", async (e) => {
    state.visualMode = e.target.value;
    applyVisualMode(e.target.value);
    await db.put("settings", { id: "visual_mode", value: e.target.value });
    updateVisualModeUI();
  });

  // Filter chip drilldown removal
  document.getElementById("filterChipDrilldown")?.addEventListener("click", () => {
    state.drilldown = null;
    render();
  });
}

function applyVisualMode(mode) {
  document.body.setAttribute("data-visual", mode === "advanced" ? "advanced" : "");
}

function updateVisualModeUI() {
  const adv = state.visualMode === "advanced";
  document.getElementById("visualModeProBtn")?.classList.toggle("ghost", adv);
  document.getElementById("visualModeAdvBtn")?.classList.toggle("ghost", !adv);
  const sel = document.getElementById("visualModeSelect");
  if (sel) sel.value = state.visualMode;
}

function syncCardSettingsUI() {
  const modeEl = document.getElementById("cardModeSelect");
  const layoutEl = document.getElementById("cardLayoutSelect");
  const settingsModeEl = document.getElementById("settingsCardMode");
  const settingsLayoutEl = document.getElementById("settingsCardLayout");
  if (modeEl) modeEl.value = state.cardSettings.mode;
  if (layoutEl) layoutEl.value = state.cardSettings.layout;
  if (settingsModeEl) settingsModeEl.value = state.cardSettings.mode;
  if (settingsLayoutEl) settingsLayoutEl.value = state.cardSettings.layout;
}

function renderDashboardAccountCards() {
  const data = derived();
  renderAccountCards("accountCardsContainer", data.balances.ledger, state.cardSettings);
}

function renderFilterChips() {
  const data = derived();
  // Period chip
  const chipPeriod = document.getElementById("filterChipPeriod");
  if (chipPeriod) chipPeriod.textContent = data.periodLabel;
  // Drilldown chip
  const chipDrill = document.getElementById("filterChipDrilldown");
  const chipDrillLabel = document.getElementById("filterChipDrilldownLabel");
  if (chipDrill) {
    if (state.drilldown) {
      chipDrill.style.display = "";
      if (chipDrillLabel) chipDrillLabel.textContent = drilldownLabel();
    } else {
      chipDrill.style.display = "none";
    }
  }
}

function updateChartToggleUI() {
  document.getElementById("chartToggleExpense")?.classList.toggle("ghost", state.expenseChartMode !== "expense");
  document.getElementById("chartToggleIncome")?.classList.toggle("ghost", state.expenseChartMode !== "income");
}

function showTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll("[data-tab]").forEach((item) => item.classList.toggle("active", item.dataset.tab === tab));
  document.querySelectorAll(".tab-page").forEach((page) => page.classList.toggle("active", page.id === `${tab}Page`));
  document.querySelector(".main").scrollTo({ top: 0, behavior: "smooth" });

  if (tab === "settings") {
    renderSnapshotList();
    renderBackupHistory();
    renderLogsPanel();
    renderDBManager("dbManagerContainer");
    hydrateThemeSelect();
    syncCardSettingsUI();
    updateVisualModeUI();
  }

  if (tab === "investments") {
    // Re-apply smart form in case it wasn't ready on first load
    applySmartForm("investmentForm");
  }

  renderCharts(chartContext());
}

function render() {
  hydrateControls();
  renderSummary();
  renderDashboardAccountCards();
  renderFilterChips();
  renderTransactionTables();
  renderAccounts();
  renderBills();
  renderInvestments();
  renderLoans();
  renderBudgets();
  renderAnalytics();
  renderCategories();
  renderGoals();
  renderRecentSuggestions();
  renderCharts(chartContext());
  updateChartToggleUI();
  updateVisualModeUI();
  syncCardSettingsUI();
}

function derived() {
  return selectDerivedState(state);
}

function chartContext() {
  const data = derived();
  return {
    transactions: data.periodTransactions,
    investments: data.investments,
    balances: data.balances,
    expenseChartMode: state.expenseChartMode
  };
}

// ── Render functions (same as original, preserved) ──────────────────────────

function renderSummary() {
  const data = derived();
  const upcomingBills = state.bills.filter((bill) => bill.status !== "Paid" && daysUntil(bill.dueDate) >= 0).length;

  setText("activeFilterLabel", data.periodLabel);
  setText("drilldownLabel", state.drilldown ? drilldownLabel() : "No drilldown filter");
  setText("totalBalance", currency(data.balances.cashBalance));
  setText("monthlyIncome", currency(data.totals.income));
  setText("monthlyExpense", currency(data.totals.expense));
  setText("savingsRate", percent(data.totals.savingsRate));
  setText("netWorth", currency(data.balances.netWorth));
  setText("upcomingBills", upcomingBills);
  const creditCards = data.balances.ledger.filter((a) => a.type === "Credit Card");
  const creditUsage = creditCards.length ? creditCards.reduce((s, a) => s + a.utilization, 0) / creditCards.length : 0;
  setText("creditUsageCard", percent(creditUsage));
  setText("investmentValueCard", currency(data.balances.investmentValue));

  const grouped = groupAccountsByType(data.balances.ledger);
  document.getElementById("accountSummaryTable").innerHTML =
    Object.entries(grouped)
      .map(([type, accounts]) => `
        <tr><th colspan="3">${escapeHtml(type)}</th></tr>
        ${accounts
          .sort((a, b) => Math.abs(b.balance) - Math.abs(a.balance))
          .map((account) => `
            <tr data-action="drill-account" data-id="${escapeHtml(account.id)}">
              <td>${escapeHtml(account.name)}</td>
              <td>${account.type === "Credit Card" ? "Used" : "Balance"}</td>
              <td class="${account.balance >= 0 ? "positive" : "negative"}">${account.type === "Credit Card" ? currency(Math.abs(Math.min(account.balance, 0))) : currency(account.balance)}</td>
            </tr>
          `).join("")}
      `).join("") +
    data.investments
      .filter((inv) => ["Fixed Deposit", "Crypto"].includes(inv.type))
      .map((inv) => `
        <tr data-action="drill-investment" data-id="${escapeHtml(inv.id)}">
          <td>${escapeHtml(inv.name)}</td>
          <td>${escapeHtml(inv.type)}</td>
          <td class="positive">${currency(inv.currentValue)}</td>
        </tr>
      `).join("");
}

function renderTransactionTables() {
  const data = derived();
  const query = document.getElementById("transactionSearch")?.value?.toLowerCase() || "";
  const filtered = data.filteredTransactions.filter((t) =>
    [t.date, t.description, t.category, accountName(state.accounts, t.accountId), investmentName(t.investmentId), t.tags]
      .join(" ").toLowerCase().includes(query)
  );

  const rows = (items, actions = false) =>
    items.map((t) => {
      const positive = Number(t.amount) >= 0;
      return `
        <tr>
          <td>${escapeHtml(t.date)}</td>
          <td>${escapeHtml(t.category)}</td>
          <td>${escapeHtml(accountName(state.accounts, t.accountId))}</td>
          <td>${escapeHtml(investmentName(t.investmentId))}</td>
          <td class="${positive ? "positive" : "negative"}">${positive ? "+" : "-"} ${currency(Math.abs(t.amount))}</td>
          <td><span class="status ${t.status === "Upcoming" || t.status === "Pending" ? "pending" : "paid"}">${escapeHtml(t.status)}</span></td>
          ${actions ? `<td class="actions">${actionButton("edit-transaction", t.id, "Edit")}${actionButton("delete-transaction", t.id, "Delete", "ghost")}</td>` : ""}
        </tr>
      `;
    }).join("");

  document.getElementById("transactionTable").innerHTML = rows(recentTransactions(filtered, 6));
  document.getElementById("transactionsFullTable").innerHTML = rows(recentTransactions(filtered, 80), true);
  setText("transactionsPageTitle", state.drilldown ? `Transactions: ${drilldownLabel()}` : "Transactions");
}

function renderAccounts() {
  const data = derived();
  const ledger = buildAccountLedger(state.accounts, state.transactions)
    .filter((a) => state.drilldown?.type === "credit-cards" ? a.type === "Credit Card" : true);

  document.getElementById("accountsTable").innerHTML = ledger.map((account) => `
    <tr>
      <td>${escapeHtml(account.name)}</td>
      <td>${escapeHtml(account.type)}</td>
      <td class="${account.balance >= 0 ? "positive" : "negative"}">${currency(account.balance)}</td>
      <td>${account.transactionCount}</td>
      <td class="actions">${actionButton("drill-account", account.id, "Drilldown")}${actionButton("edit-account", account.id, "Edit")}${actionButton("delete-account", account.id, "Delete", "ghost")}</td>
    </tr>
  `).join("");

  const creditCards = data.balances.ledger.filter((a) => a.type === "Credit Card");
  document.getElementById("creditCardsTable").innerHTML = creditCards.length
    ? creditCards.map((a) => `
        <tr>
          <td>${escapeHtml(a.name)}</td>
          <td>${currency(Math.abs(Math.min(a.balance, 0)))}</td>
          <td>${currency(a.creditLimit || 0)}</td>
          <td>
            <div class="progress"><span style="width:${Math.min(a.utilization, 100)}%"></span></div>
            ${percent(a.utilization)}
          </td>
        </tr>
      `).join("")
    : `<tr><td colspan="4">No credit cards added yet.</td></tr>`;
}

function renderBills() {
  const month = state.filters.month || monthKey();
  const sortedBills = [...state.bills]
    .filter((bill) => !state.billDateFilter || normalizeDate(bill.dueDate) === state.billDateFilter)
    .sort((a, b) => new Date(a.dueDate) - new Date(b.dueDate));

  const billRows = (items, actions = false) =>
    items.map((bill) => {
      const days = daysUntil(bill.dueDate);
      const status = bill.status === "Paid" ? "Paid" : days < 0 ? "Overdue" : bill.status;
      return `
        <tr>
          <td>${escapeHtml(bill.name)}</td>
          <td>${escapeHtml(formatDueDate(bill.dueDate))}</td>
          <td>${days < 0 ? `${Math.abs(days)} Days Late` : `${days} Days`}</td>
          ${actions ? `<td>${currency(bill.amount)}</td><td><span class="status ${status === "Paid" ? "paid" : "pending"}">${status}</span></td><td class="actions">${actionButton("pay-bill", bill.id, "Pay")}${actionButton("edit-bill", bill.id, "Edit")}${actionButton("delete-bill", bill.id, "Delete", "ghost")}</td>` : ""}
        </tr>
      `;
    }).join("");

  document.getElementById("upcomingBillsDashboard").innerHTML = billRows(sortedBills.slice(0, 5));
  document.getElementById("billsTable").innerHTML = billRows(sortedBills, true);
  document.getElementById("billCalendar").innerHTML = buildBillCalendar(state.bills, month)
    .map((cell) => `
      <button class="calendar-day ${cell.status}" type="button" data-action="filter-bill-date" data-id="${cell.date}" title="${escapeHtml(cell.bills.map((b) => b.name).join("\n"))}">
        <span>${cell.day || ""}</span>
        ${cell.bills.length ? `<strong>${cell.bills.length}</strong>` : ""}
      </button>
    `).join("");
  setText("billDateFilterLabel", state.billDateFilter ? `Bills due on ${dateLabel(state.billDateFilter)}` : "All bills");

  // Wire calendar detail panel
  document.getElementById("billCalendar")?.querySelectorAll("[data-action='filter-bill-date']").forEach((btn) => {
    btn.addEventListener("click", () => {
      const date = btn.dataset.id;
      if (!date) return;
      renderCalendarDetailPanel("calendarDetailPanel", date, {
        bills: state.bills,
        transactions: state.transactions,
        investments: state.investments.filter((inv) => inv.recurringSip),
        accounts: state.accounts
      });
    });
  });
}

function renderInvestments() {
  const data = derived();
  document.getElementById("investmentsTable").innerHTML = data.investments.map((inv) => `
    <tr>
      <td>${escapeHtml(inv.name)}</td>
      <td>${escapeHtml(inv.type)}</td>
      <td>${currency(inv.investedTotal)}</td>
      <td>${currency(inv.currentValue)}</td>
      <td class="${inv.profit >= 0 ? "positive" : "negative"}">${inv.profit >= 0 ? "+" : "-"} ${currency(Math.abs(inv.profit))}</td>
      <td>${currency(inv.monthlyContribution)}</td>
      <td>${percent(inv.allocation)}</td>
      <td>${inv.linkedTransactionCount}</td>
      <td class="actions">${actionButton("drill-investment", inv.id, "Drilldown")}${actionButton("edit-investment", inv.id, "Edit")}${actionButton("delete-investment", inv.id, "Delete", "ghost")}</td>
    </tr>
  `).join("");
}

function renderLoans() {
  document.getElementById("loansTable").innerHTML = state.loans.map((loan) => {
    const paid = Number(loan.principal || 0) - Number(loan.outstanding || 0);
    const progress = Number(loan.principal) > 0 ? (paid / Number(loan.principal)) * 100 : 0;
    return `
      <tr>
        <td>${escapeHtml(loan.name)}</td>
        <td>${escapeHtml(loan.direction)}</td>
        <td>${escapeHtml(loan.counterparty)}</td>
        <td>${currency(loan.outstanding)}</td>
        <td>${currency(loan.emi)}</td>
        <td>
          <div class="progress"><span style="width:${Math.max(0, Math.min(progress, 100))}%"></span></div>
          ${percent(progress)}
        </td>
        <td class="actions">${actionButton("edit-loan", loan.id, "Edit")}${actionButton("delete-loan", loan.id, "Delete", "ghost")}</td>
      </tr>
    `;
  }).join("");
}

function renderBudgets() {
  const data = derived();
  document.getElementById("budgetsTable").innerHTML = data.budgets.map((budget) => `
    <tr>
      <td>${escapeHtml(budget.category)}</td>
      <td>${escapeHtml(budget.period)}</td>
      <td>${currency(budget.amount)}</td>
      <td>${currency(budget.spent)}</td>
      <td class="${budget.exceeded ? "negative" : "positive"}">${currency(budget.remaining)}</td>
      <td>
        <div class="progress"><span style="width:${Math.min(budget.used, 100)}%"></span></div>
        ${percent(budget.used)}
      </td>
      <td class="actions">${actionButton("drill-category", budget.category, "Drilldown")}${actionButton("edit-budget", budget.id, "Edit")}${actionButton("delete-budget", budget.id, "Delete", "ghost")}</td>
    </tr>
  `).join("");
}

function renderAnalytics() {
  const data = derived();
  const forecast = forecastMonthEnd(data.periodTransactions, state.filters.mode === "month" ? state.filters.month : null);
  const categories = topCategories(data.periodTransactions, 5, null);
  const insights = generateInsights({ transactions: data.periodTransactions, bills: state.bills, balances: data.balances, loans: state.loans });

  setText("projectedExpense", currency(forecast.projectedExpense));
  setText("projectedSavings", currency(forecast.projectedSavings));
  setText("assetTotal", currency(data.balances.totalAssets));
  setText("liabilityTotal", currency(data.balances.totalLiabilities));

  document.getElementById("categoryInsights").innerHTML = categories
    .map((c) => `<li><span>${escapeHtml(c.category)}</span><strong>${currency(c.amount)}</strong></li>`).join("");
  document.getElementById("insightList").innerHTML = insights.map((i) => `<li>${escapeHtml(i)}</li>`).join("");
}

function renderCategories() {
  document.getElementById("categoryList").innerHTML = state.categories
    .slice().sort((a, b) => a.name.localeCompare(b.name))
    .map((cat) => `
      <tr>
        <td>${escapeHtml(cat.name)}</td>
        <td>${escapeHtml(cat.type)}</td>
        <td>${escapeHtml((cat.subcategories || []).join(", "))}</td>
        <td class="actions">${actionButton("edit-category", cat.id, "Edit")}${actionButton("delete-category", cat.id, "Delete", "ghost")}</td>
      </tr>
    `).join("");
}

function renderGoals() {
  const data = derived();
  document.getElementById("goalsTable").innerHTML = data.goals.map((goal) => `
    <tr>
      <td>${escapeHtml(goal.name)}</td>
      <td>${escapeHtml(goal.type)}</td>
      <td>${goal.summary}</td>
      <td>${currency(goal.monthlyContribution)}</td>
      <td>
        <div class="progress"><span style="width:${Math.min(goal.progress, 100)}%"></span></div>
        ${percent(goal.progress)}
      </td>
      <td>${goal.complete ? "Complete" : escapeHtml(goal.projectedDate)}</td>
      <td class="actions">${actionButton("edit-goal", goal.id, "Edit")}${actionButton("delete-goal", goal.id, "Delete", "ghost")}</td>
    </tr>
  `).join("");

  const allocation = state.goals.reduce((sum, g) => sum + Number(g.allocationPercent || 0), 0);
  setText("salaryAllocationLabel", `${allocation}% planned`);
}

function renderRecentSuggestions() {
  const unique = [];
  recentTransactions(state.transactions, 12).forEach((t) => {
    if (!unique.some((u) => u.description.toLowerCase() === t.description.toLowerCase())) unique.push(t);
  });
  document.getElementById("recentSuggestions").innerHTML = unique.slice(0, 6).map((t) => `
    <button class="small ghost" type="button" data-action="use-suggestion" data-id="${t.id}">
      ${escapeHtml(t.description)}
    </button>
  `).join("");
}

// ── Phase 2.5 render helpers ─────────────────────────────────────────────────

async function renderSnapshotList() {
  const container = document.getElementById("snapshotList");
  if (!container) return;
  const snapshots = await listSnapshots();
  if (!snapshots.length) {
    container.innerHTML = `<p style="color:var(--text-muted);">No snapshots yet. Take one before a risky action.</p>`;
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>Timestamp</th><th>Label</th><th>Actions</th></tr></thead>
      <tbody>
        ${snapshots.map((s) => `
          <tr>
            <td>${escapeHtml(new Date(s.timestamp).toLocaleString("en-IN"))}</td>
            <td>${escapeHtml(s.label)}</td>
            <td class="actions">
              <button class="small" data-action="restore-snapshot" data-id="${s.id}" type="button">Restore</button>
              <button class="small ghost" data-action="delete-snapshot" data-id="${s.id}" type="button">Delete</button>
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

async function renderBackupHistory() {
  const container = document.getElementById("backupHistory");
  if (!container) return;
  let history = [];
  try {
    const entry = await db.get("settings", "backup_history");
    history = entry?.history || [];
  } catch (_) {}
  if (!history.length) {
    container.innerHTML = `<p style="color:var(--text-muted);">No backup history yet.</p>`;
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>Exported At</th><th>App Version</th><th>Records</th></tr></thead>
      <tbody>
        ${history.slice(0, 10).map((h) => `
          <tr>
            <td>${escapeHtml(new Date(h.exportedAt).toLocaleString("en-IN"))}</td>
            <td>${escapeHtml(h.appVersion || "-")}</td>
            <td>${escapeHtml(Object.values(h.recordCounts || {}).join(", "))}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

async function renderLogsPanel() {
  const container = document.getElementById("logsContainer");
  if (!container) return;
  const logs = await getLogs();
  if (!logs.length) {
    container.innerHTML = `<p style="color:var(--text-muted);">No logs recorded yet.</p>`;
    return;
  }
  container.innerHTML = `
    <table>
      <thead><tr><th>Time</th><th>Level</th><th>Context</th><th>Message</th></tr></thead>
      <tbody>
        ${logs.slice(0, 50).map((log) => `
          <tr>
            <td style="font-size:12px;">${escapeHtml(new Date(log.ts).toLocaleTimeString("en-IN"))}</td>
            <td><span class="status ${log.level === "error" ? "pending" : "paid"}">${escapeHtml(log.level)}</span></td>
            <td>${escapeHtml(log.context)}</td>
            <td>${escapeHtml(log.message)}${log.detail ? `<br><small style="color:var(--text-muted);">${escapeHtml(log.detail)}</small>` : ""}</td>
          </tr>
        `).join("")}
      </tbody>
    </table>
  `;
}

function hydrateThemeSelect() {
  const select = document.getElementById("themeSelect");
  if (!select) return;
  select.innerHTML = Object.entries(THEMES)
    .map(([id, theme]) => `<option value="${id}">${theme.label}</option>`).join("")
    + `<option value="military-v2">Military Command V2</option>`;
  const saved = document.body.getAttribute("data-theme") || "dark-fintech";
  select.value = saved;
  // Also sync visual mode select
  const vsel = document.getElementById("visualModeSelect");
  if (vsel) vsel.value = state.visualMode;
}

// ── Save handlers ─────────────────────────────────────────────────────────────

async function saveTransaction(event) {
  event.preventDefault();
  const data = formData(event.target);
  let transaction = normalizeTransaction(data);
  transaction = { ...transaction, investmentId: inferInvestmentId(state.investments, transaction) };
  if (hasDuplicateTransaction(state.transactions, transaction)) {
    alert("Duplicate transaction prevented.");
    return;
  }
  const canonicalCategory = await ensureCategory(transaction.category, transaction.type, transaction.subcategory);
  await db.put("transactions", { ...transaction, category: canonicalCategory || transaction.category });
  logInfo("transactions", "Saved transaction", transaction.description);
  event.target.reset();
  await refresh();
}

async function saveTransfer(event) {
  event.preventDefault();
  const data = formData(event.target);
  if (data.fromAccountId === data.toAccountId) { alert("Transfer accounts must be different."); return; }
  const transactions = createTransfer({
    fromAccountId: data.fromAccountId,
    toAccountId: data.toAccountId,
    amount: data.amount, date: data.date, note: data.note
  }).filter((t) => !hasDuplicateTransaction(state.transactions, t));
  await db.bulkPut("transactions", transactions);
  event.target.reset();
  await refresh();
}

async function saveAccount(event) {
  event.preventDefault();
  const data = formData(event.target);
  await db.put("accounts", {
    id: data.id || uid("acc"),
    name: data.name, type: data.type,
    openingBalance: numberValue(data.openingBalance),
    openingBalanceDate: data.openingBalanceDate || todayISO(),
    creditLimit: numberValue(data.creditLimit),
    currency: "INR"
  });
  event.target.reset();
  await refresh();
}

async function saveBill(event) {
  event.preventDefault();
  const data = formData(event.target);
  await db.put("bills", {
    id: data.id || uid("bill"),
    name: data.name, amount: numberValue(data.amount),
    dueDate: normalizeDate(data.dueDate),
    frequency: data.frequency, accountId: data.accountId, status: data.status || "Pending"
  });
  event.target.reset();
  await refresh();
}

async function saveInvestment(event) {
  event.preventDefault();
  const data = formData(event.target);
  // investedType is the new field; "type" is what the engines use
  const investedType = data.investedType || data.type || "Mutual Fund";
  await db.put("investments", {
    id: data.id || uid("inv"),
    name: data.name,
    type: investedType,         // engines key off "type"
    investedType,               // keep new field too
    invested: numberValue(data.invested),
    currentValue: numberValue(data.currentValue),
    recurringSip: Boolean(data.recurringSip),
    sipFrequency: data.sipFrequency || "Monthly",
    sipAmount: numberValue(data.sipAmount),
    sipDay: numberValue(data.sipDay) || 1,
    sipAccountId: data.sipAccountId || "",
    // Extra smart fields
    ticker: data.ticker || "",
    quantity: numberValue(data.quantity),
    avgCost: numberValue(data.avgCost),
    broker: data.broker || "",
    coinName: data.coinName || "",
    purchasePrice: numberValue(data.purchasePrice),
    wallet: data.wallet || "",
    goldType: data.goldType || "",
    fundUnits: numberValue(data.fundUnits),
    fundNav: numberValue(data.fundNav),
    fdRate: numberValue(data.fdRate),
    fdStart: data.fdStart || "",
    fdTenure: numberValue(data.fdTenure),
    fdCompounding: data.fdCompounding || "Quarterly",
    fdType: data.fdType || "Cumulative",
    fdPayoutFreq: data.fdPayoutFreq || "Quarterly",
    startDate: data.startDate || "",
    endDate: data.endDate || "",
  });
  event.target.reset();
  // Re-apply smart form after reset
  applySmartForm("investmentForm");
  await refresh();
}

async function saveGoal(event) {
  event.preventDefault();
  const data = formData(event.target);
  await db.put("goals", {
    id: data.id || uid("goal"),
    name: data.name, type: data.type,
    target: numberValue(data.target), current: numberValue(data.current),
    monthlyContribution: numberValue(data.monthlyContribution),
    allocationPercent: numberValue(data.allocationPercent)
  });
  event.target.reset();
  await refresh();
}

async function saveLoan(event) {
  event.preventDefault();
  const data = formData(event.target);
  await db.put("loans", {
    id: data.id || uid("loan"),
    name: data.name, counterparty: data.counterparty, direction: data.direction,
    principal: numberValue(data.principal), outstanding: numberValue(data.outstanding),
    rate: numberValue(data.rate), emi: numberValue(data.emi), dueDate: normalizeDate(data.dueDate)
  });
  event.target.reset();
  await refresh();
}

async function saveBudget(event) {
  event.preventDefault();
  const data = formData(event.target);
  await db.put("budgets", {
    id: data.id || uid("budget"),
    category: data.category, amount: numberValue(data.amount), period: data.period || "Monthly"
  });
  await ensureCategory(data.category, "Expense");
  event.target.reset();
  await refresh();
}

async function saveCategory(event) {
  event.preventDefault();
  const data = formData(event.target);
  const similar = findSimilarCategory(state.categories.filter((c) => c.id !== data.id), data.name);
  if (similar) { alert(`Similar category already exists: ${similar.name}`); return; }
  const existing = state.categories.find((c) => c.id === data.id);
  await db.put("categories", {
    id: data.id || uid("cat"), name: data.name, type: data.type || "Expense",
    subcategories: data.subcategories ? data.subcategories.split(",").map((s) => s.trim()).filter(Boolean) : []
  });
  if (existing && existing.name !== data.name) {
    await db.bulkPut("transactions", state.transactions
      .filter((t) => t.category === existing.name)
      .map((t) => ({ ...t, category: data.name })));
  }
  event.target.reset();
  await refresh();
}

async function importSelectedFile() {
  const file = document.getElementById("excelFile").files[0];
  if (!file) { alert("Please select a CSV, XLS, or XLSX file."); return; }
  try {
    const imported = await importFinanceFile(file, state.accounts, state.transactions);
    const linked = imported.map((t) => ({ ...t, investmentId: inferInvestmentId(state.investments, t) }));
    await Promise.all([
      db.bulkPut("transactions", linked),
      ...linked.map((t) => ensureCategory(t.category, t.type, t.subcategory))
    ]);
    await refresh();
    logInfo("import", `${linked.length} transactions imported`, file.name);
    alert(`${linked.length} new transactions imported.`);
  } catch (err) {
    logError("import", "Import failed", err.message);
    alert(err.message);
  }
}

async function generateDueBills() {
  const dueBills = state.bills.filter((bill) => bill.status !== "Paid" && new Date(bill.dueDate) <= new Date(todayISO()));
  const transactions = dueBills
    .map((bill) => normalizeTransaction({
      date: bill.dueDate, description: bill.name, category: "Bills",
      subcategory: bill.frequency, accountId: bill.accountId, amount: bill.amount,
      type: "Expense", status: "Paid", paymentMethod: "Auto",
      note: "Generated from recurring bill", recurring: true,
      sourceId: `bill:${bill.id}:${monthKey(bill.dueDate)}`, tags: "bill"
    }))
    .filter((t) => !state.transactions.some((s) => s.sourceId && s.sourceId === t.sourceId));

  const updatedBills = dueBills.map((bill) => ({ ...bill, dueDate: nextDueDate(bill.dueDate, bill.frequency), status: "Pending" }));
  await Promise.all([db.bulkPut("transactions", transactions), db.bulkPut("bills", updatedBills)]);
  await refresh();
  logInfo("bills", `${transactions.length} bill transactions generated`);
  alert(`${transactions.length} recurring bill transaction${transactions.length === 1 ? "" : "s"} generated.`);
}

async function generateDueSips() {
  const due = dueSipInvestments(state.investments, state.transactions, todayISO());
  const transactions = due.map((inv) => normalizeTransaction({
    date: todayISO(), description: `${inv.name} SIP`, category: "Investments",
    subcategory: inv.type, accountId: inv.sipAccountId, investmentId: inv.id,
    amount: inv.sipAmount, type: "Expense", status: "Paid", paymentMethod: "Auto Debit",
    note: "Generated from recurring SIP", recurring: true,
    sourceId: `sip:${inv.id}:${sipSourceKey(inv, todayISO())}`, tags: "sip"
  }));
  await db.bulkPut("transactions", transactions);
  await ensureCategory("Investments", "Expense");
  await refresh();
  logInfo("sip", `${transactions.length} SIP transactions generated`);
  alert(`${transactions.length} SIP transaction${transactions.length === 1 ? "" : "s"} generated.`);
}

// ── Global action handler with confirmation ──────────────────────────────────

async function handleGlobalAction(event) {
  const card = event.target.closest("[data-card-drilldown]");
  if (card) { applyCardDrilldown(card.dataset.cardDrilldown); return; }

  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;

  // Snapshot restore/delete
  if (action === "restore-snapshot") {
    const confirmed = await showConfirm({
      title: "Restore Snapshot?",
      message: "This will overwrite ALL current data with this snapshot. A safety snapshot of current data will be taken first.",
      confirmLabel: "Restore"
    });
    if (!confirmed) return;
    try {
      await takeSnapshot("pre-restore");
      const ts = await restoreSnapshot(id);
      logInfo("snapshot", "Restored snapshot", ts);
      await refresh();
      await renderSnapshotList();
      alert(`Restored to snapshot from ${new Date(ts).toLocaleString("en-IN")}.`);
    } catch (err) {
      logError("snapshot", "Restore failed", err.message);
      alert("Restore failed: " + err.message);
    }
    return;
  }

  if (action === "delete-snapshot") {
    const confirmed = await showConfirm({ title: "Delete Snapshot?", message: "Remove this snapshot permanently?", confirmLabel: "Delete" });
    if (!confirmed) return;
    await deleteSnapshot(id);
    await renderSnapshotList();
    return;
  }

  if (action === "pay-bill") { await payBill(id); return; }

  if (action === "filter-bill-date") { state.billDateFilter = id || ""; renderBills(); return; }
  if (action === "clear-bill-date") { state.billDateFilter = ""; renderBills(); return; }

  if (action === "use-suggestion") {
    const t = state.transactions.find((item) => item.id === id);
    if (t) fillForm(document.getElementById("transactionForm"), { ...t, id: "", amount: Math.abs(t.amount) });
    return;
  }

  if (action === "drill-account") { state.drilldown = { type: "account", value: id }; showTab("transactions"); render(); return; }
  if (action === "drill-investment") { state.drilldown = { type: "investment", value: id }; showTab("transactions"); render(); return; }
  if (action === "drill-category") { state.drilldown = { type: "category", value: id }; showTab("transactions"); render(); return; }

  // Delete actions with confirmation
  const maps = {
    transaction: ["transactions", "transactionForm"],
    account: ["accounts", "accountForm"],
    bill: ["bills", "billForm"],
    investment: ["investments", "investmentForm"],
    loan: ["loans", "loanForm"],
    budget: ["budgets", "budgetForm"],
    category: ["categories", "categoryForm"],
    goal: ["goals", "goalForm"]
  };

  const match = action.match(/^(edit|delete)-(.+)$/);
  if (!match) return;
  const [, verb, model] = match;
  if (!maps[model]) return;
  const [storeName, formId] = maps[model];
  const item = state[storeName].find((e) => e.id === id);

  if (verb === "edit" && item) {
    fillForm(document.getElementById(formId), item);
    return;
  }

  if (verb === "delete") {
    if (model === "category") {
      const cat = state.categories.find((c) => c.id === id);
      const used = cat && state.transactions.some((t) => t.category === cat.name);
      if (used) { alert("Category is in use. Merge it before deleting."); return; }
    }

    const confirmed = await confirmDelete(model.charAt(0).toUpperCase() + model.slice(1));
    if (!confirmed) return;

    await takeSnapshot(`pre-delete-${model}`);
    await db.delete(storeName, id);
    logInfo("delete", `Deleted ${model}`, id);
    await refresh();
  }
}

async function payBill(id) {
  const bill = state.bills.find((b) => b.id === id);
  if (!bill) return;
  const transaction = normalizeTransaction({
    date: todayISO(), description: bill.name, category: "Bills",
    subcategory: bill.frequency, accountId: bill.accountId, amount: bill.amount,
    type: "Expense", status: "Paid", paymentMethod: "Manual",
    note: "Bill marked paid", sourceId: `bill:${bill.id}:${monthKey()}`
  });
  if (!hasDuplicateTransaction(state.transactions, transaction)) {
    await db.put("transactions", transaction);
  }
  await db.put("bills", { ...bill, status: "Paid" });
  await refresh();
}

function applyCardDrilldown(type) {
  if (type === "income" || type === "expense") { state.drilldown = { type }; showTab("transactions"); }
  else if (type === "recent") { state.drilldown = null; showTab("transactions"); }
  else if (type === "credit-cards") {
    const ids = state.accounts.filter((a) => a.type === "Credit Card").map((a) => a.id);
    state.drilldown = { type: "credit-cards", accountIds: ids };
    showTab("accounts");
  }
  else if (type === "accounts") showTab("accounts");
  else if (type === "bills") showTab("bills");
  else if (type === "investments") showTab("investments");
  else if (type === "netWorth") showTab("analytics");
  else if (type === "budgets") showTab("budgets");
  render();
}

function applyGlobalFilter() {
  state.filters = {
    mode: document.getElementById("filterMode").value,
    month: document.getElementById("filterMonth").value || monthKey(),
    year: Number(document.getElementById("filterYear").value || new Date().getFullYear()),
    from: document.getElementById("filterFrom").value,
    to: document.getElementById("filterTo").value
  };
  render();
}

function applyQuickFilter(name) {
  state.filters = quickFilter(name);
  render();
}

function clearDrilldown() { state.drilldown = null; render(); }

async function refresh() { await loadState(); render(); }

function hydrateControls() {
  document.getElementById("filterMode").value = state.filters.mode;
  document.getElementById("filterMonth").value = state.filters.month;
  document.getElementById("filterYear").value = state.filters.year;
  document.getElementById("filterFrom").value = state.filters.from;
  document.getElementById("filterTo").value = state.filters.to;
  updateFilterVisibility();
  populateOptions();
}

function updateFilterVisibility() {
  const mode = document.getElementById("filterMode").value;
  document.querySelectorAll("[data-filter-field]").forEach((field) => {
    field.style.display = field.dataset.filterField === mode ? "grid" : "none";
  });
}

function populateOptions() {
  const accountOptions = state.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join("");
  const investmentOptions = `<option value="">None</option>${state.investments.map((inv) => `<option value="${inv.id}">${escapeHtml(inv.name)}</option>`).join("")}`;
  const categoryOptions = state.categories.map((c) => `<option value="${escapeHtml(c.name)}"></option>`).join("");
  const categorySelectOptions = state.categories.map((c) => `<option value="${escapeHtml(c.name)}">${escapeHtml(c.name)}</option>`).join("");

  document.querySelectorAll("[data-account-options]").forEach((s) => replaceOptions(s, accountOptions));
  document.querySelectorAll("[data-investment-options]").forEach((s) => replaceOptions(s, investmentOptions));
  document.querySelectorAll("[data-category-select]").forEach((s) => replaceOptions(s, categorySelectOptions));
  document.getElementById("categoryOptions").innerHTML = categoryOptions;
  populateSubcategoryOptions(document.querySelector("[data-category-input]")?.value || "");
  document.querySelectorAll("[data-today]").forEach((input) => { if (!input.value) input.value = todayISO(); });
}

function replaceOptions(select, options) {
  const current = select.value;
  select.innerHTML = options;
  if (current) select.value = current;
}

function fillForm(form, item) {
  Object.entries(item).forEach(([key, value]) => {
    const field = form.elements[key];
    if (!field) return;
    if (field.type === "checkbox") field.checked = Boolean(value);
    else field.value = Array.isArray(value) ? value.join(", ") : value;
  });
  form.scrollIntoView({ behavior: "smooth", block: "center" });
}

function formData(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  form.querySelectorAll("input[type=checkbox]").forEach((input) => { data[input.name] = input.checked; });
  return data;
}

async function ensureCategory(name, type = "Expense", subcategory = "") {
  const normalizedName = String(name || "").trim();
  if (!normalizedName) return;
  const similar = findSimilarCategory(state.categories, normalizedName);
  if (similar) {
    if (subcategory && !similar.subcategories?.includes(subcategory)) {
      const updated = { ...similar, subcategories: [...(similar.subcategories || []), subcategory] };
      state.categories = state.categories.map((c) => c.id === updated.id ? updated : c);
      await db.put("categories", updated);
    }
    return similar.name;
  }
  const category = { id: uid("cat"), name: normalizedName, type, subcategories: subcategory ? [subcategory] : [] };
  state.categories.push(category);
  await db.put("categories", category);
  return category.name;
}

function populateSubcategoryOptions(categoryName) {
  const options = categorySubcategories(state.categories, state.transactions, categoryName)
    .map((s) => `<option value="${escapeHtml(s)}"></option>`).join("");
  document.getElementById("subcategoryOptions").innerHTML = options;
}

function autofillMerchant(form) {
  const description = form.elements.description?.value;
  const suggestion = merchantSuggestion(state.transactions, description);
  if (!suggestion) return;
  ["category", "subcategory", "accountId", "paymentMethod", "investmentId"].forEach((field) => {
    if (form.elements[field] && !form.elements[field].value) form.elements[field].value = suggestion[field] || "";
  });
  populateSubcategoryOptions(form.elements.category?.value || "");
}

function openQuickAdd() {
  document.getElementById("quickAddModal").classList.add("active");
  document.querySelector("#quickTransactionForm [name=description]")?.focus();
}

function closeQuickAdd() {
  document.getElementById("quickAddModal").classList.remove("active");
}

async function saveQuickTransaction(event) {
  await saveTransaction(event);
  closeQuickAdd();
}

function handleKeyboardShortcuts(event) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openQuickAdd(); }
  if (event.key === "Escape") closeQuickAdd();
}

async function mergeCategories(event) {
  event.preventDefault();
  const data = formData(event.target);
  if (!data.fromCategory || !data.toCategory || data.fromCategory === data.toCategory) return;
  const updates = state.transactions
    .filter((t) => t.category === data.fromCategory)
    .map((t) => ({ ...t, category: data.toCategory }));
  await db.bulkPut("transactions", updates);
  const oldCat = state.categories.find((c) => c.name === data.fromCategory);
  if (oldCat) await db.delete("categories", oldCat.id);
  event.target.reset();
  await refresh();
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function drilldownLabel() {
  const { type, value } = state.drilldown || {};
  if (type === "income") return "Income";
  if (type === "expense") return "Expenses";
  if (type === "category") return value;
  if (type === "account") return accountName(state.accounts, value);
  if (type === "investment") return investmentName(value);
  return "Filtered";
}

function investmentName(id) {
  if (!id) return "";
  return state.investments.find((inv) => inv.id === id)?.name || "";
}

function actionButton(action, id, label, variant = "") {
  return `<button class="small ${variant}" data-action="${action}" data-id="${escapeHtml(id)}" type="button">${label}</button>`;
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

function formatDueDate(dateValue) {
  return new Date(normalizeDate(dateValue)).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function nextDueDate(dateValue, frequency) {
  const date = new Date(normalizeDate(dateValue));
  const f = String(frequency).toLowerCase();
  if (f === "weekly") date.setDate(date.getDate() + 7);
  else if (f === "yearly") date.setFullYear(date.getFullYear() + 1);
  else date.setMonth(date.getMonth() + 1);
  return dateToISO(date);
}
