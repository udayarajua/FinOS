import { categoryBreakdown, isIncome } from "./engines/transactions.js";
import { investmentAllocation, monthlySeries } from "./engines/analytics.js";
import { shortINR } from "./utils.js";

const palette = ["#3b82f6", "#06b6d4", "#8b5cf6", "#f59e0b", "#22c55e", "#f43f5e", "#14b8a6", "#fb923c", "#a78bfa"];

let charts = {};

function axisOptions() {
  const theme = chartTheme();
  return {
    ticks: { color: theme.secondary, callback: (v) => shortINR.format(v) },
    grid: { color: theme.grid }
  };
}

function destroy(id) {
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

export function renderCharts({ transactions, investments, balances, expenseChartMode = "expense" }) {
  renderIncomeExpense(transactions);
  renderExpenseBreakdown(transactions, expenseChartMode);
  renderNetWorth(transactions, balances);
  renderInvestmentAllocation(investments);
}

function renderIncomeExpense(transactions) {
  if (!document.getElementById("incomeExpenseChart")) return;
  destroy("incomeExpenseChart");
  const series = monthlySeries(transactions, 6);
  const theme = chartTheme();
  charts.incomeExpenseChart = new Chart(document.getElementById("incomeExpenseChart"), {
    type: "line",
    data: {
      labels: series.map((item) => item.label),
      datasets: [
        {
          label: "Income",
          data: series.map((item) => item.income),
          borderColor: theme.positive,
          backgroundColor: transparent(theme.positive, 0.16),
          tension: 0.4, fill: true
        },
        {
          label: "Expense",
          data: series.map((item) => item.expense),
          borderColor: theme.negative,
          backgroundColor: transparent(theme.negative, 0.16),
          tension: 0.4, fill: true
        }
      ]
    },
    options: commonLineOptions()
  });
}

function renderExpenseBreakdown(transactions, mode = "expense") {
  if (!document.getElementById("expenseChart")) return;
  destroy("expenseChart");

  // Support income breakdown toggle
  let breakdown;
  if (mode === "income") {
    const incomeByCategory = {};
    transactions
      .filter(isIncome)
      .forEach((t) => {
        const cat = t.category || "Income";
        incomeByCategory[cat] = (incomeByCategory[cat] || 0) + Number(t.amount);
      });
    breakdown = Object.entries(incomeByCategory)
      .sort(([, a], [, b]) => b - a)
      .map(([category, amount]) => ({ category, amount }));
  } else {
    breakdown = categoryBreakdown(transactions, null);
  }

  const label = mode === "income" ? "Income Breakdown" : "Expense Breakdown";
  const theme = chartTheme();

  charts.expenseChart = new Chart(document.getElementById("expenseChart"), {
    type: "doughnut",
    data: {
      labels: breakdown.length ? breakdown.map((item) => item.category) : [`No ${mode}`],
      datasets: [{
        data: breakdown.length ? breakdown.map((item) => item.amount) : [1],
        backgroundColor: breakdown.length ? palette : ["rgba(148,163,184,0.25)"]
      }]
    },
    options: {
      animation: chartAnimation(),
      plugins: {
        legend: { labels: { color: theme.primary } },
        title: { display: false }
      },
      cutout: "62%"
    }
  });
}

function renderNetWorth(transactions, balances) {
  if (!document.getElementById("netWorthChart")) return;
  destroy("netWorthChart");
  const theme = chartTheme();
  const series = monthlySeries(transactions, 6);
  let running = (balances?.netWorth || 0) - series.reduce((sum, item) => sum + item.savings, 0);
  const values = series.map((item) => { running += item.savings; return running; });

  charts.netWorthChart = new Chart(document.getElementById("netWorthChart"), {
    type: "bar",
    data: {
      labels: series.map((item) => item.label),
      datasets: [{
        label: "Net Worth",
        data: values,
        borderColor: theme.accent,
        backgroundColor: transparent(theme.accent, 0.28),
        borderWidth: 1
      }]
    },
    options: commonLineOptions()
  });
}

function renderInvestmentAllocation(investments) {
  if (!document.getElementById("investmentChart")) return;
  destroy("investmentChart");
  const theme = chartTheme();
  const allocation = investmentAllocation(investments);
  charts.investmentChart = new Chart(document.getElementById("investmentChart"), {
    type: "doughnut",
    data: {
      labels: allocation.length ? allocation.map((item) => item.label) : ["No holdings"],
      datasets: [{
        data: allocation.length ? allocation.map((item) => item.value) : [1],
        backgroundColor: allocation.length ? palette : ["rgba(148,163,184,0.25)"]
      }]
    },
    options: {
      animation: chartAnimation(),
      plugins: { legend: { labels: { color: theme.primary } } },
      cutout: "62%"
    }
  });
}

function commonLineOptions() {
  const theme = chartTheme();
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: chartAnimation(),
    plugins: { legend: { labels: { color: theme.primary } } },
    scales: {
      x: { ticks: { color: theme.secondary }, grid: { color: theme.grid } },
      y: axisOptions()
    }
  };
}

function chartTheme() {
  const style = getComputedStyle(document.documentElement);
  return {
    primary: cssVar(style, "--text-primary", "#e6edf7"),
    secondary: cssVar(style, "--text-secondary", cssVar(style, "--text-muted", "#94a3b8")),
    grid: cssVar(style, "--grid-color", "rgba(148,163,184,0.12)"),
    accent: cssVar(style, "--accent", "#7dd3fc"),
    positive: cssVar(style, "--positive", "#4ade80"),
    negative: cssVar(style, "--negative", "#f87171")
  };
}

function cssVar(style, name, fallback) {
  return style.getPropertyValue(name).trim() || fallback;
}

function transparent(color, alpha) {
  if (!color.startsWith("#")) return color;
  const hex = color.length === 4
    ? color.slice(1).split("").map((c) => c + c).join("")
    : color.slice(1);
  const int = Number.parseInt(hex, 16);
  if (!Number.isFinite(int)) return color;
  const r = (int >> 16) & 255;
  const g = (int >> 8) & 255;
  const b = int & 255;
  return `rgba(${r},${g},${b},${alpha})`;
}

function chartAnimation() {
  return document.body?.dataset.visualMode === "advanced"
    ? { duration: 700, easing: "easeOutQuart" }
    : { duration: 0 };
}
