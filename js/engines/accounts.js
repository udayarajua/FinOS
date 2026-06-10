export function buildAccountLedger(accounts, transactions) {
  return accounts.map((account) => {
    const accountTransactions = transactions.filter((transaction) => transaction.accountId === account.id);
    const activity = accountTransactions.reduce((total, transaction) => total + Number(transaction.amount || 0), 0);
    const creditLimit = Number(account.creditLimit || 0);
    const openingBalance = Number(account.openingBalance || 0);
    const openingOutstanding = Number(account.outstandingAmount ?? Math.abs(Math.min(openingBalance, 0)));
    const isCreditCard = account.type === "Credit Card";
    const creditActivity = accountTransactions.reduce((total, transaction) => {
      const amount = Number(transaction.amount || 0);
      return total + (amount < 0 ? Math.abs(amount) : -amount);
    }, 0);
    const balance = isCreditCard ? -Math.max(0, openingOutstanding + creditActivity) : openingBalance + activity;
    const outstandingAmount = isCreditCard ? Math.max(0, Math.abs(Math.min(balance, 0))) : 0;
    const utilization = isCreditCard && creditLimit > 0
      ? Math.min(100, Math.max(0, (outstandingAmount / creditLimit) * 100))
      : 0;

    return {
      ...account,
      transactionCount: accountTransactions.length,
      balance,
      openingBalanceDate: account.openingBalanceDate || "",
      outstandingAmount,
      utilization
    };
  });
}

export function accountName(accounts, id) {
  return accounts.find((account) => account.id === id)?.name || "Unassigned";
}

export function groupAccountsByType(ledger) {
  return ledger.reduce((groups, account) => {
    const type = account.type || "Other";
    groups[type] = groups[type] || [];
    groups[type].push(account);
    return groups;
  }, {});
}

export function calculateBalances(accounts, transactions, investments = [], loans = []) {
  const ledger = buildAccountLedger(accounts, transactions);
  const cashBalance = ledger
    .filter((account) => account.type !== "Credit Card")
    .reduce((total, account) => total + account.balance, 0);
  const creditDebt = ledger
    .filter((account) => account.type === "Credit Card")
    .reduce((total, account) => total + Math.abs(Math.min(account.balance, 0)), 0);
  const investmentValue = investments.reduce((total, item) => total + Number(item.currentValue || 0), 0);
  const borrowedDebt = loans
    .filter((loan) => loan.direction === "Borrowed")
    .reduce((total, loan) => total + Number(loan.outstanding || 0), 0);
  const lentAssets = loans
    .filter((loan) => loan.direction === "Lent")
    .reduce((total, loan) => total + Number(loan.outstanding || 0), 0);

  return {
    ledger,
    cashBalance,
    creditDebt,
    investmentValue,
    borrowedDebt,
    lentAssets,
    totalAssets: cashBalance + investmentValue + lentAssets,
    totalLiabilities: creditDebt + borrowedDebt,
    netWorth: cashBalance + investmentValue + lentAssets - creditDebt - borrowedDebt
  };
}
