import { calculateBalances } from "./engines/accounts.js";
import { buildBudgetLedger } from "./engines/budgets.js";
import { buildGoalLedger } from "./engines/goals.js";
import { buildInvestmentLedger } from "./engines/investments.js";
import { filterTransactionsByDrilldown, filterTransactionsByPeriod, totalsForTransactions } from "./engines/transactions.js";
import { monthKey } from "./utils.js";

export function selectFilteredTransactions(state) {
  return filterTransactionsByDrilldown(
    filterTransactionsByPeriod(state.transactions, state.filters),
    state.drilldown
  );
}

export function selectPeriodTransactions(state) {
  return filterTransactionsByPeriod(state.transactions, state.filters);
}

export function selectDerivedState(state) {
  const periodTransactions = selectPeriodTransactions(state);
  const filteredTransactions = selectFilteredTransactions(state);
  const investments = buildInvestmentLedger(state.investments, state.transactions);
  const balances = calculateBalances(state.accounts, state.transactions, investments, state.loans);
  const periodBalances = calculateBalances(state.accounts, periodTransactions, investments, state.loans);
  const totals = totalsForTransactions(periodTransactions);
  const filteredTotals = totalsForTransactions(filteredTransactions);
  const budgets = buildBudgetLedger(state.budgets, periodTransactions, state.transactions, state.filters);
  const goals = buildGoalLedger(state.goals || [], balances, totals);

  return {
    periodLabel: describeFilter(state.filters),
    periodTransactions,
    filteredTransactions,
    investments,
    balances,
    periodBalances,
    totals,
    filteredTotals,
    budgets,
    goals
  };
}

export function describeFilter(filter = {}) {
  if (filter.mode === "all") return "All dates";
  if (filter.mode === "year") return String(filter.year);
  if (filter.mode === "range") return `${filter.from || "Start"} to ${filter.to || "Today"}`;
  if (filter.mode === "quick") return filter.label || `${filter.from} to ${filter.to}`;
  return filter.month || monthKey();
}
