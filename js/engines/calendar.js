import { daysUntil, normalizeDate } from "../utils.js";

export function buildBillCalendar(bills, monthKey) {
  const [year, month] = monthKey.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const daysInMonth = new Date(year, month, 0).getDate();
  const leading = first.getDay();
  const cells = [];

  for (let index = 0; index < leading; index += 1) {
    cells.push({ date: "", day: "", bills: [], status: "" });
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const dayBills = bills.filter((bill) => normalizeDate(bill.dueDate) === date);
    const overdue = dayBills.some((bill) => bill.status !== "Paid" && daysUntil(bill.dueDate) < 0);
    const pending = dayBills.some((bill) => bill.status !== "Paid");
    cells.push({
      date,
      day,
      bills: dayBills,
      status: overdue ? "overdue" : pending ? "due" : dayBills.length ? "paid" : ""
    });
  }

  while (cells.length % 7 !== 0) cells.push({ date: "", day: "", bills: [], status: "" });
  return cells;
}
