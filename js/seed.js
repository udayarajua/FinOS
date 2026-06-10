import { uid } from "./utils.js";

export const seedAccounts = [
  { id: "acc_hdfc", name: "HDFC Bank", type: "Bank", openingBalance: 220000, openingBalanceDate: "2026-05-01", currency: "INR" },
  { id: "acc_sbi", name: "SBI", type: "Bank", openingBalance: 180000, openingBalanceDate: "2026-05-01", currency: "INR" },
  { id: "acc_wallet", name: "Cash Wallet", type: "Wallet", openingBalance: 12000, openingBalanceDate: "2026-05-01", currency: "INR" },
  { id: "acc_phonepe", name: "PhonePe Wallet", type: "Wallet", openingBalance: 1200, openingBalanceDate: "2026-05-01", currency: "INR" },
  { id: "acc_icici_card", name: "ICICI Card", type: "Credit Card", openingBalance: 0, openingBalanceDate: "2026-05-01", outstandingAmount: 24500, creditLimit: 180000, currency: "INR" },
  { id: "acc_hdfc_card", name: "HDFC CC", type: "Credit Card", openingBalance: 0, openingBalanceDate: "2026-05-01", outstandingAmount: 16800, creditLimit: 150000, currency: "INR" }
];

export const seedTransactions = [
  {
    id: "txn_food_1",
    date: "2026-05-20",
    description: "Dinner and groceries",
    category: "Food",
    subcategory: "Dining",
    accountId: "acc_hdfc",
    amount: -1250,
    type: "Expense",
    status: "Paid",
    paymentMethod: "UPI",
    note: "Existing sample transaction",
    tags: "food"
  },
  {
    id: "txn_salary_1",
    date: "2026-05-19",
    description: "Salary",
    category: "Salary",
    subcategory: "",
    accountId: "acc_sbi",
    amount: 145000,
    type: "Income",
    status: "Received",
    paymentMethod: "Bank Transfer",
    note: "Monthly income",
    tags: "income"
  },
  {
    id: "txn_netflix_1",
    date: "2026-05-18",
    description: "Netflix",
    category: "Bills",
    subcategory: "Subscription",
    accountId: "acc_icici_card",
    amount: -649,
    type: "Expense",
    status: "Upcoming",
    paymentMethod: "Card",
    note: "Recurring subscription",
    recurring: true,
    tags: "subscription"
  },
  {
    id: "txn_rent_1",
    date: "2026-05-01",
    description: "Rent",
    category: "Housing",
    subcategory: "Rent",
    accountId: "acc_hdfc",
    amount: -42000,
    type: "Expense",
    status: "Paid",
    paymentMethod: "Bank Transfer",
    tags: "rent"
  },
  {
    id: "txn_sip_1",
    date: "2026-05-05",
    description: "Nifty 50 SIP",
    category: "Investments",
    subcategory: "Mutual Fund",
    accountId: "acc_sbi",
    amount: -15000,
    type: "Expense",
    status: "Paid",
    paymentMethod: "Auto Debit",
    investmentId: "inv_nifty",
    recurring: true,
    tags: "sip"
  }
];

export const seedInvestments = [
  { id: "inv_nifty", name: "Nifty 50 SIP", type: "Mutual Fund", invested: 120000, currentValue: 146000, recurringSip: true, sipFrequency: "Monthly", sipAmount: 15000, sipDay: 5, sipAccountId: "acc_sbi" },
  { id: "inv_btc", name: "Bitcoin", type: "Crypto", invested: 75000, currentValue: 91000 },
  { id: "inv_fd", name: "HDFC FD", type: "Fixed Deposit", invested: 200000, currentValue: 218000 }
];

export const seedBills = [
  { id: "bill_card", name: "Credit Card", amount: 24500, dueDate: "2026-05-28", frequency: "Monthly", accountId: "acc_icici_card", status: "Pending" },
  { id: "bill_internet", name: "Internet", amount: 1499, dueDate: "2026-05-30", frequency: "Monthly", accountId: "acc_hdfc", status: "Pending" },
  { id: "bill_rent", name: "Rent", amount: 42000, dueDate: "2026-06-01", frequency: "Monthly", accountId: "acc_hdfc", status: "Pending" }
];

export const seedLoans = [
  { id: "loan_home", name: "Home Loan", counterparty: "Bank", principal: 1800000, outstanding: 1545000, rate: 8.4, emi: 24500, dueDate: "2026-06-05", direction: "Borrowed" },
  { id: "loan_friend", name: "Personal Lending", counterparty: "A Share", principal: 30000, outstanding: 18500, rate: 0, emi: 5000, dueDate: "2026-06-12", direction: "Lent" }
];

export const seedBudgets = [
  { id: "budget_food", category: "Food", amount: 18000, period: "Monthly" },
  { id: "budget_bills", category: "Bills", amount: 32000, period: "Monthly" },
  { id: "budget_housing", category: "Housing", amount: 45000, period: "Monthly" },
  { id: "budget_investments", category: "Investments", amount: 25000, period: "Monthly" }
];

export const seedCategories = [
  { id: "cat_food", name: "Food", type: "Expense", subcategories: ["Dining", "Swiggy"] },
  { id: "cat_salary", name: "Salary", type: "Income", subcategories: [] },
  { id: "cat_bills", name: "Bills", type: "Expense", subcategories: ["Subscription", "Utility"] },
  { id: "cat_housing", name: "Housing", type: "Expense", subcategories: ["Rent"] },
  { id: "cat_investments", name: "Investments", type: "Expense", subcategories: ["Mutual Fund", "SIP"] },
  { id: "cat_transfer", name: "Transfer", type: "Expense", subcategories: [] },
  { id: "cat_misc", name: "Miscellaneous", type: "Expense", subcategories: [] }
];

export const seedGoals = [
  { id: "goal_emergency", name: "Emergency Fund", type: "Emergency", target: 600000, current: 185000, monthlyContribution: 25000, allocationPercent: 20 },
  { id: "goal_sip", name: "Yearly SIP Target", type: "Investment", target: 300000, current: 120000, monthlyContribution: 15000, allocationPercent: 25 },
  { id: "goal_vacation", name: "Vacation Fund", type: "Lifestyle", target: 180000, current: 42000, monthlyContribution: 12000, allocationPercent: 10 },
  { id: "goal_card_debt", name: "Close Credit Card Debt", type: "Debt", target: 50000, current: 24500, monthlyContribution: 8000, allocationPercent: 8 }
];

export function fallbackTransactionFromRow(row, accounts) {
  const accountName = row.Account || row.account || "Cash Wallet";
  const matchedAccount =
    accounts.find((account) => account.name.toLowerCase() === String(accountName).trim().toLowerCase()) ||
    accounts[0];

  const type = row.Type || row.type || (Number(row.Amount) >= 0 ? "Income" : "Expense");
  const amount = Math.abs(Number(row.Amount || row.amount || 0));

  return {
    id: uid("txn"),
    date: row.Date || row.date,
    description: row.Description || row.description || row.Comments || "Imported transaction",
    category: row.Category || row.category || (type === "Income" ? "Income" : "Miscellaneous"),
    subcategory: row.Subcategory || row.subcategory || "",
    accountId: matchedAccount?.id,
    amount: type.toLowerCase() === "income" ? amount : -amount,
    type,
    status: row.Status || "Paid",
    paymentMethod: row["Payment Method"] || "",
    note: row.Comments || row.Note || "",
    tags: row.Tags || ""
  };
}
