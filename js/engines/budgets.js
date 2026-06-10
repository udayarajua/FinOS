export function buildBudgetLedger(budgets, transactions, allTransactions = transactions, filter = {}) {
  return budgets.map((budget) => {
    const periodTransactions = budget.period === "Yearly"
      ? allTransactions.filter((transaction) => transaction.date.startsWith(`${filter.year || new Date().getFullYear()}-`))
      : transactions;
    const spent = periodTransactions
      .filter((transaction) => transaction.amount < 0 && transaction.category === budget.category)
      .reduce((sum, transaction) => sum + Math.abs(Number(transaction.amount || 0)), 0);
    const amount = Number(budget.amount || 0);
    const remaining = amount - spent;
    const used = amount > 0 ? (spent / amount) * 100 : 0;

    return {
      ...budget,
      spent,
      remaining,
      used,
      exceeded: spent > amount
    };
  });
}
