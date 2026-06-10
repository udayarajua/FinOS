import { db } from "./db.js";
import { fallbackTransactionFromRow } from "./seed.js";
import { downloadBlob, parseCSV, rowsToObjects, toCSV, uid } from "./utils.js";
import { hasDuplicateTransaction, normalizeTransaction } from "./engines/transactions.js";

export async function importFinanceFile(file, accounts, existingTransactions = []) {
  const extension = file.name.split(".").pop().toLowerCase();

  if (extension === "csv") {
    const text = await file.text();
    return importRows(rowsToObjects(parseCSV(text)), accounts, existingTransactions);
  }

  if (extension === "xlsx" || extension === "xls") {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array" });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    return importRows(rows, accounts, existingTransactions);
  }

  throw new Error("Use a CSV, XLS, or XLSX file.");
}

export async function importRows(rows, accounts, existingTransactions = []) {
  const existingNames = new Set(accounts.map((account) => account.name.trim().toLowerCase()));
  const importedAccounts = [];

  rows.forEach((row) => {
    const accountName = String(row.Account || row.account || "").trim();
    if (!accountName || existingNames.has(accountName.toLowerCase())) return;
    existingNames.add(accountName.toLowerCase());
    importedAccounts.push({
      id: uid("acc"),
      name: accountName,
      type: /card|cc/i.test(accountName) ? "Credit Card" : /wallet|cash|paytm|payzapp/i.test(accountName) ? "Wallet" : "Bank",
      openingBalance: 0,
      creditLimit: /card|cc/i.test(accountName) ? 100000 : 0,
      currency: "INR"
    });
  });

  const mergedAccounts = [...accounts, ...importedAccounts];
  const transactions = rows
    .map((row) => fallbackTransactionFromRow(row, mergedAccounts))
    .map(normalizeTransaction)
    .filter((transaction) => transaction.accountId && Number.isFinite(Number(transaction.amount)))
    .reduce((unique, transaction) => {
      const known = [...existingTransactions, ...unique];
      return hasDuplicateTransaction(known, transaction) ? unique : [...unique, transaction];
    }, []);

  await Promise.all([db.bulkPut("accounts", importedAccounts), db.bulkPut("transactions", transactions)]);
  return transactions;
}

export async function exportCSV() {
  const snapshot = await db.snapshot();
  const transactions = snapshot.transactions || [];
  const accounts = snapshot.accounts || [];
  const accountById = Object.fromEntries(accounts.map((account) => [account.id, account.name]));
  const rows = [
    ["Date", "Description", "Amount", "Type", "Category", "Subcategory", "Account", "Status", "Payment Method", "Note", "Tags"],
    ...transactions.map((transaction) => [
      transaction.date,
      transaction.description,
      Math.abs(Number(transaction.amount || 0)),
      transaction.type,
      transaction.category,
      transaction.subcategory,
      accountById[transaction.accountId] || "",
      transaction.status,
      transaction.paymentMethod,
      transaction.note,
      transaction.tags
    ])
  ];

  downloadBlob(`fintrack-transactions-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([toCSV(rows)], { type: "text/csv" }));
}

export async function exportXLSX() {
  const snapshot = await db.snapshot();
  const workbook = XLSX.utils.book_new();

  Object.entries(snapshot).forEach(([storeName, rows]) => {
    const sheet = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(workbook, sheet, storeName.slice(0, 31));
  });

  XLSX.writeFile(workbook, `fintrack-backup-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function downloadImportTemplate() {
  const rows = [
    {
      Date: "2026-06-01",
      Type: "Expense",
      Account: "HDFC Bank",
      Category: "Food",
      SubCategory: "Groceries",
      Amount: 1250,
      Direction: "Debit",
      Merchant: "Local Store",
      Notes: "Sample expense",
      Recurring: "No"
    },
    {
      Date: "2026-06-01",
      Type: "Income",
      Account: "SBI",
      Category: "Salary",
      SubCategory: "",
      Amount: 145000,
      Direction: "Credit",
      Merchant: "Employer",
      Notes: "Sample income",
      Recurring: "Yes"
    }
  ];
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.json_to_sheet(rows, {
    header: ["Date", "Type", "Account", "Category", "SubCategory", "Amount", "Direction", "Merchant", "Notes", "Recurring"]
  });
  XLSX.utils.book_append_sheet(workbook, sheet, "Import Template");
  XLSX.writeFile(workbook, "fintrack-import-template.xlsx");
}
