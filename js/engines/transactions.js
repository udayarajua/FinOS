import { monthKey, signedAmount, uid, normalizeDate } from "../utils.js";

export function transactionFingerprint(input) {
  return [
    normalizeDate(input.date),
    input.accountId || "",
    String(input.description || "").trim().toLowerCase(),
    Number(input.amount || 0).toFixed(2),
    String(input.type || "").trim().toLowerCase()
  ].join("|");
}

export function hasDuplicateTransaction(transactions, candidate) {
  const fingerprint = transactionFingerprint(candidate);
  return transactions.some((transaction) => transaction.id !== candidate.id && transactionFingerprint(transaction) === fingerprint);
}

export function normalizeTransaction(input) {
  const rawType = String(input.type || "").trim();
  const normalizedType = rawType || "Expense";
  const lowerType = normalizedType.toLowerCase();
  let amount = signedAmount(normalizedType, input.amount);
  if (lowerType === "transfer") {
    amount = Number(input.amount || 0);
  } else if (lowerType === "credit card payment") {
    amount = Math.abs(Number(input.amount || 0));
  }
  return {
    id: input.id || uid("txn"),
    date: normalizeDate(input.date),
    description: input.description || "Manual transaction",
    category: input.category || (amount >= 0 ? "Income" : "Miscellaneous"),
    subcategory: input.subcategory || "",
    accountId: input.accountId,
    amount,
    type: normalizedType,
    status: input.status || "Paid",
    paymentMethod: input.paymentMethod || "",
    note: input.note || "",
    recurring: Boolean(input.recurring),
    investmentId: input.investmentId || "",
    sourceId: input.sourceId || "",
    tags: input.tags || ""
  };
}

export function filterTransactionsByPeriod(transactions, filter = {}) {
  if (!filter || filter.mode === "all") return transactions;

  return transactions.filter((transaction) => {
    const date = normalizeDate(transaction.date);
    if (filter.mode === "month") return monthKey(date) === filter.month;
    if (filter.mode === "year") return date.startsWith(`${filter.year}-`);
    if (filter.mode === "range") {
      const from = filter.from || "0000-01-01";
      const to = filter.to || "9999-12-31";
      return date >= from && date <= to;
    }
    if (filter.mode === "quick") {
      const from = filter.from || "0000-01-01";
      const to = filter.to || "9999-12-31";
      return date >= from && date <= to;
    }
    return true;
  });
}

export function filterTransactionsByDrilldown(transactions, drilldown = null) {
  if (!drilldown) return transactions;
  return transactions.filter((transaction) => {
    if (drilldown.type === "income") return isIncome(transaction);
    if (drilldown.type === "expense") return isExpense(transaction);
    if (drilldown.type === "category") return transaction.category === drilldown.value;
    if (drilldown.type === "account") return transaction.accountId === drilldown.value;
    if (drilldown.type === "investment") return transaction.investmentId === drilldown.value;
    if (drilldown.type === "credit-cards") return drilldown.accountIds?.includes(transaction.accountId);
    return true;
  });
}

export function monthlyTotals(transactions, key = monthKey()) {
  const monthTransactions = transactions.filter((transaction) => monthKey(transaction.date) === key);
  const income = monthTransactions
    .filter(isIncome)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
  const expense = Math.abs(
    monthTransactions
      .filter(isExpense)
      .reduce((total, transaction) => total + Number(transaction.amount), 0)
  );

  return {
    income,
    expense,
    savings: income - expense,
    savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0
  };
}

export function totalsForTransactions(transactions) {
  const income = transactions
    .filter(isIncome)
    .reduce((total, transaction) => total + Number(transaction.amount), 0);
  const expense = Math.abs(
    transactions
      .filter(isExpense)
      .reduce((total, transaction) => total + Number(transaction.amount), 0)
  );

  return {
    income,
    expense,
    savings: income - expense,
    savingsRate: income > 0 ? ((income - expense) / income) * 100 : 0
  };
}

export function recentTransactions(transactions, count = 8) {
  return [...transactions]
    .sort((a, b) => new Date(b.date) - new Date(a.date))
    .slice(0, count);
}

export function categoryBreakdown(transactions, key = monthKey()) {
  const categories = {};
  transactions
    .filter((transaction) => isExpense(transaction) && (!key || monthKey(transaction.date) === key))
    .forEach((transaction) => {
      const category = transaction.category || "Miscellaneous";
      categories[category] = (categories[category] || 0) + Math.abs(Number(transaction.amount));
    });

  return Object.entries(categories)
    .sort(([, a], [, b]) => b - a)
    .map(([category, amount]) => ({ category, amount }));
}

export function createTransfer({ fromAccountId, toAccountId, amount, date, note }) {
  const transferId = uid("xfer");
  const base = {
    date: normalizeDate(date),
    category: "Transfer",
    subcategory: "",
    status: "Paid",
    paymentMethod: "Internal",
    note: note || "Account transfer",
    tags: "transfer",
    transferId
  };

  return [
    normalizeTransaction({
      ...base,
      id: uid("txn"),
      accountId: fromAccountId,
      description: "Transfer out",
      amount: -Math.abs(Number(amount || 0)),
      type: "Transfer"
    }),
    normalizeTransaction({
      ...base,
      id: uid("txn"),
      accountId: toAccountId,
      description: "Transfer in",
      amount: Math.abs(Number(amount || 0)),
      type: "Transfer"
    })
  ];
}

export function isTransfer(transaction) {
  return String(transaction.type || "").toLowerCase() === "transfer" ||
    String(transaction.category || "").toLowerCase() === "transfer" ||
    Boolean(transaction.transferId);
}

export function isInvestmentPurchase(transaction) {
  return Boolean(transaction.investmentId) ||
    String(transaction.category || "").toLowerCase() === "investments" ||
    String(transaction.type || "").toLowerCase() === "investment";
}

export function isCreditCardPayment(transaction) {
  const text = [
    transaction.type,
    transaction.category,
    transaction.description,
    transaction.note,
    transaction.tags
  ].join(" ").toLowerCase();
  return text.includes("credit card payment") || text.includes("card payment") || text.includes("cc payment");
}

export function isIncome(transaction) {
  if (isTransfer(transaction) || isCreditCardPayment(transaction)) return false;
  return String(transaction.type || "").toLowerCase() === "income" || Number(transaction.amount) > 0;
}

export function isExpense(transaction) {
  if (isTransfer(transaction) || isInvestmentPurchase(transaction) || isCreditCardPayment(transaction)) return false;
  return String(transaction.type || "").toLowerCase() === "expense" || Number(transaction.amount) < 0;
}
