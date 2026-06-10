import { addMonths, currency, todayISO } from "../utils.js";

export function buildGoalLedger(goals, balances, totals) {
  const monthlyAvailable = Math.max(0, Number(totals.savings || 0));

  return goals.map((goal) => {
    const target = Number(goal.target || 0);
    const current = Number(goal.current || 0);
    const monthlyContribution = Number(goal.monthlyContribution || 0) || monthlyAvailable * (Number(goal.allocationPercent || 0) / 100);
    const remaining = Math.max(0, target - current);
    const progress = target > 0 ? (current / target) * 100 : 0;
    const monthsRemaining = monthlyContribution > 0 ? Math.ceil(remaining / monthlyContribution) : null;
    const projectedDate = monthsRemaining === null ? "No projection" : addMonths(todayISO(), monthsRemaining);

    return {
      ...goal,
      target,
      current,
      monthlyContribution,
      remaining,
      progress,
      projectedDate,
      complete: progress >= 100,
      summary: `${currency(current)} of ${currency(target)}`
    };
  });
}
