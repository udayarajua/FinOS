import { addMonths, endOfMonth, endOfYear, monthKey, startOfMonth, startOfYear, todayISO } from "../utils.js";

export function quickFilter(name) {
  const today = todayISO();
  const currentYear = new Date(today).getFullYear();

  if (name === "this-month") {
    return { mode: "month", month: monthKey(today), year: currentYear, from: "", to: "" };
  }

  if (name === "last-month") {
    const lastMonth = addMonths(startOfMonth(today), -1);
    return { mode: "month", month: monthKey(lastMonth), year: new Date(lastMonth).getFullYear(), from: "", to: "" };
  }

  if (name === "last-3-months") {
    const from = startOfMonth(addMonths(today, -2));
    return { mode: "range", month: monthKey(today), year: currentYear, from, to: endOfMonth(today) };
  }

  if (name === "this-year") {
    return { mode: "range", month: monthKey(today), year: currentYear, from: startOfYear(currentYear), to: endOfYear(currentYear) };
  }

  return { mode: "month", month: monthKey(today), year: currentYear, from: "", to: "" };
}
