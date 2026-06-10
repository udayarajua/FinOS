export const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0
});

export const shortINR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 1,
  notation: "compact"
});

export function currency(value) {
  return INR.format(Number(value || 0));
}

export function percent(value) {
  if (!Number.isFinite(value)) return "0%";
  return `${Math.round(value)}%`;
}

export function uid(prefix = "id") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function todayISO() {
  return new Date().toISOString().slice(0, 10);
}

function localISO(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function dateToISO(date) {
  return localISO(date);
}

export function addMonths(dateValue, offset) {
  const date = new Date(normalizeDate(dateValue));
  date.setMonth(date.getMonth() + offset);
  return localISO(date);
}

export function startOfMonth(dateValue = todayISO()) {
  const date = new Date(normalizeDate(dateValue));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-01`;
}

export function endOfMonth(dateValue = todayISO()) {
  const date = new Date(normalizeDate(dateValue));
  return localISO(new Date(date.getFullYear(), date.getMonth() + 1, 0));
}

export function startOfYear(year = new Date().getFullYear()) {
  return `${year}-01-01`;
}

export function endOfYear(year = new Date().getFullYear()) {
  return `${year}-12-31`;
}

export function monthKey(dateValue = todayISO()) {
  const date = new Date(normalizeDate(dateValue));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key) {
  const [year, month] = key.split("-").map(Number);
  return new Date(year, month - 1, 1).toLocaleDateString("en-IN", {
    month: "short",
    year: "2-digit"
  });
}

export function dateLabel(dateValue) {
  return new Date(normalizeDate(dateValue)).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric"
  });
}

export function normalizeDate(value) {
  if (!value) return todayISO();
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const match = raw.match(/^(\d{1,2})[-/ ]([A-Za-z]{3,}|\d{1,2})[-/ ](\d{2,4})$/);
  if (match) {
    const [, dayRaw, monthRaw, yearRaw] = match;
    const monthNames = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const monthIndex = Number.isNaN(Number(monthRaw))
      ? monthNames.indexOf(monthRaw.slice(0, 3).toLowerCase())
      : Number(monthRaw) - 1;
    const year = Number(yearRaw.length === 2 ? `20${yearRaw}` : yearRaw);
    if (monthIndex >= 0) {
      return `${year}-${String(monthIndex + 1).padStart(2, "0")}-${String(Number(dayRaw)).padStart(2, "0")}`;
    }
  }

  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);
  return todayISO();
}

export function daysUntil(dateValue) {
  const start = new Date(todayISO());
  const end = new Date(normalizeDate(dateValue));
  return Math.ceil((end - start) / 86400000);
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function numberValue(value) {
  const cleaned = String(value ?? "0").replace(/[₹,\s+]/g, "");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function signedAmount(type, amount) {
  const absolute = Math.abs(numberValue(amount));
  return String(type).toLowerCase() === "income" ? absolute : -absolute;
}

export function groupBy(items, keyFn) {
  return items.reduce((groups, item) => {
    const key = keyFn(item);
    groups[key] = groups[key] || [];
    groups[key].push(item);
    return groups;
  }, {});
}

export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];

    if (char === '"' && quoted && next === '"') {
      field += '"';
      index += 1;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      row.push(field);
      field = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(field);
      if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  row.push(field);
  if (row.some((cell) => String(cell).trim() !== "")) rows.push(row);
  return rows;
}

export function rowsToObjects(rows) {
  const [headers = [], ...body] = rows;
  return body.map((row) =>
    headers.reduce((object, header, index) => {
      object[String(header).trim()] = row[index] ?? "";
      return object;
    }, {})
  );
}

export function toCSV(rows) {
  return rows
    .map((row) =>
      row
        .map((cell) => {
          const text = String(cell ?? "");
          return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
        })
        .join(",")
    )
    .join("\n");
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
