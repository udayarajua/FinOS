import { categoryBreakdown, monthlyTotals, totalsForTransactions } from "./transactions.js";
import { monthKey, monthLabel } from "../utils.js";

export function rollingMonths(count = 6) {
  const months = [];
  const date = new Date();
  date.setDate(1);

  for (let index = count - 1; index >= 0; index -= 1) {
    const item = new Date(date.getFullYear(), date.getMonth() - index, 1);
    months.push(`${item.getFullYear()}-${String(item.getMonth() + 1).padStart(2, "0")}`);
  }

  return months;
}

export function monthlySeries(transactions, count = 6) {
  return rollingMonths(count).map((key) => {
    const totals = monthlyTotals(transactions, key);
    return {
      key,
      label: monthLabel(key),
      ...totals
    };
  });
}

export function investmentAllocation(investments) {
  return investments.map((investment) => ({
    label: investment.name,
    value: Number(investment.currentValue || 0)
  }));
}

export function topCategories(transactions, count = 5, key = monthKey()) {
  return categoryBreakdown(transactions, key).slice(0, count);
}

export function forecastMonthEnd(transactions, key = monthKey()) {
  const totals = key ? monthlyTotals(transactions, key) : totalsForTransactions(transactions);
  const today = new Date();
  const day = today.getDate();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const projectedExpense = day > 0 ? (totals.expense / day) * daysInMonth : totals.expense;

  return {
    projectedExpense,
    projectedSavings: totals.income - projectedExpense
  };
}

export function generateInsights({ transactions, bills, balances, loans }) {
  const totals = monthlyTotals(transactions);
  const categories = topCategories(transactions, 3);
  const forecast = forecastMonthEnd(transactions);
  const dueSoon = bills.filter((bill) => {
    const days = Math.ceil((new Date(bill.dueDate) - new Date()) / 86400000);
    return days >= 0 && days <= 7 && bill.status !== "Paid";
  });
  const creditUsage = balances.ledger
    .filter((account) => account.type === "Credit Card")
    .sort((a, b) => b.utilization - a.utilization)[0];
  const borrowed = loans.filter((loan) => loan.direction === "Borrowed").reduce((sum, loan) => sum + Number(loan.outstanding || 0), 0);

  const insights = [
    `Savings rate is ${Math.round(totals.savingsRate)}% for the current month.`,
    `Projected month-end spend is ${Math.round(forecast.projectedExpense).toLocaleString("en-IN")}.`,
    categories[0] ? `${categories[0].category} is the largest expense category this month.` : "No expense categories yet this month.",
    dueSoon.length ? `${dueSoon.length} bill${dueSoon.length > 1 ? "s are" : " is"} due in the next 7 days.` : "No bills due in the next 7 days.",
    creditUsage ? `${creditUsage.name} utilization is ${Math.round(creditUsage.utilization)}%.` : "No credit card accounts configured.",
    borrowed > 0 ? `Borrowed loan outstanding is ${Math.round(borrowed).toLocaleString("en-IN")}.` : "No borrowed loans are outstanding."
  ];

  return insights;
}
