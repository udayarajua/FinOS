export function buildInvestmentLedger(investments, transactions) {
  const enriched = investments.map((investment) => enrichInvestment(investment, transactions));
  const totalCurrentValue = enriched.reduce((sum, investment) => sum + Number(investment.currentValue || 0), 0);
  return enriched.map((investment) => {
    const linkedTransactions = transactions.filter((transaction) => transaction.investmentId === investment.id);
    const linkedInvested = linkedTransactions
      .filter((transaction) => transaction.amount < 0)
      .reduce((sum, transaction) => sum + Math.abs(Number(transaction.amount || 0)), 0);
    const investedTotal = Number(investment.invested || 0) + linkedInvested;
    const currentValue = Number(investment.currentValue || 0);
    const profit = currentValue - investedTotal;
    const monthlyContribution = linkedTransactions
      .filter((transaction) => transaction.date.slice(0, 7) === new Date().toISOString().slice(0, 7))
      .reduce((sum, transaction) => sum + Math.abs(Number(transaction.amount || 0)), 0);

    return {
      ...investment,
      linkedInvested,
      investedTotal,
      currentValue,
      profit,
      allocation: totalCurrentValue > 0 ? (currentValue / totalCurrentValue) * 100 : 0,
      monthlyContribution,
      linkedTransactionCount: linkedTransactions.length
    };
  });
}

function enrichInvestment(investment, transactions) {
  const type = investment.investmentType || investment.type || "";
  if (/fixed deposit|recurring deposit|fd|rd/i.test(type)) {
    return enrichFixedDeposit(investment);
  }
  if (/gold|sovereign/i.test(type) || investment.goldKind) {
    const purchaseValue = Number(investment.purchaseValue || investment.invested || 0);
    const currentValue = Number(investment.currentValue || purchaseValue);
    return {
      ...investment,
      investmentType: type || "Gold",
      invested: purchaseValue,
      currentValue,
      profit: currentValue - purchaseValue
    };
  }
  if (/lending/i.test(type)) {
    const principal = Number(investment.principal || investment.invested || 0);
    const rate = Number(investment.interestRate || 0);
    const years = yearsBetween(investment.startDate, new Date().toISOString().slice(0, 10));
    const accruedInterest = principal * (rate / 100) * years;
    return {
      ...investment,
      invested: principal,
      accruedInterest,
      currentValue: Number(investment.currentValue || principal + accruedInterest),
      expectedReturn: principal + accruedInterest
    };
  }
  return investment;
}

function enrichFixedDeposit(investment) {
  const principal = Number(investment.principal || investment.invested || 0);
  const rate = Number(investment.interestRate || 0) / 100;
  const elapsedYears = yearsBetween(investment.startDate, new Date().toISOString().slice(0, 10));
  const maturityYears = yearsBetween(investment.startDate, investment.maturityDate) || Number(investment.tenureMonths || 0) / 12;
  const periods = compoundingPeriods(investment.compoundingFrequency);
  const currentValue = compound(principal, rate, periods, elapsedYears);
  const maturityValue = compound(principal, rate, periods, maturityYears || elapsedYears);
  return {
    ...investment,
    investmentType: investment.investmentType || "Fixed Deposits",
    invested: principal,
    currentValue: Number(investment.currentValue || currentValue),
    accruedInterest: Math.max(0, currentValue - principal),
    maturityValue
  };
}

function compound(principal, annualRate, periods, years) {
  if (!principal || !annualRate || !years) return principal;
  return principal * Math.pow(1 + annualRate / periods, periods * years);
}

function compoundingPeriods(frequency = "Quarterly") {
  if (frequency === "Monthly") return 12;
  if (frequency === "Half Yearly") return 2;
  if (frequency === "Yearly") return 1;
  return 4;
}

function yearsBetween(start, end) {
  if (!start || !end) return 0;
  const startDate = new Date(start);
  const endDate = new Date(end);
  if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) return 0;
  return (endDate - startDate) / 31557600000;
}

export function dueSipInvestments(investments, transactions, date) {
  const today = new Date(date);
  return investments.filter((investment) => {
    if (!investment.recurringSip || !investment.sipAmount || !investment.sipAccountId) return false;
    const frequency = investment.sipFrequency || "Monthly";
    const day = Number(investment.sipDay || 1);
    if (frequency === "Weekly") {
      const weekKey = weekSourceKey(date);
      return today.getDay() === (day % 7) && !transactions.some((transaction) =>
        transaction.sourceId === `sip:${investment.id}:${weekKey}` ||
        (transaction.investmentId === investment.id && weekSourceKey(transaction.date) === weekKey)
      );
    }
    if (frequency === "Yearly") {
      const yearKey = date.slice(0, 4);
      return today.getDate() >= day && !transactions.some((transaction) =>
        transaction.sourceId === `sip:${investment.id}:${yearKey}` ||
        (transaction.investmentId === investment.id && transaction.date.slice(0, 4) === yearKey)
      );
    }
    const monthPrefix = date.slice(0, 7);
    return today.getDate() >= day && !transactions.some((transaction) =>
      transaction.sourceId === `sip:${investment.id}:${monthPrefix}` ||
      (transaction.investmentId === investment.id && transaction.date.slice(0, 7) === monthPrefix)
    );
  });
}

export function sipSourceKey(investment, date) {
  const frequency = investment.sipFrequency || "Monthly";
  if (frequency === "Weekly") return weekSourceKey(date);
  if (frequency === "Yearly") return date.slice(0, 4);
  return date.slice(0, 7);
}

export function inferInvestmentId(investments, transaction) {
  if (transaction.investmentId) return transaction.investmentId;
  if (!/invest|sip|mutual|fund|crypto|fd/i.test(`${transaction.category} ${transaction.subcategory} ${transaction.description}`)) return "";
  const text = `${transaction.description} ${transaction.subcategory}`.toLowerCase();
  return investments.find((investment) => text.includes(investment.name.toLowerCase()) || text.includes(investment.type.toLowerCase()))?.id || investments[0]?.id || "";
}

function weekSourceKey(dateValue) {
  const date = new Date(dateValue);
  const first = new Date(date.getFullYear(), 0, 1);
  const week = Math.ceil((((date - first) / 86400000) + first.getDay() + 1) / 7);
  return `${date.getFullYear()}-W${String(week).padStart(2, "0")}`;
}
