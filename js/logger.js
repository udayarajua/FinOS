/**
 * logger.js
 * Lightweight error/event logging with IndexedDB persistence.
 */

import { db } from "./db.js";

const MAX_LOGS = 200;
const KEY = "app_logs";

let _buffer = [];
let _flushTimer = null;

export const LogLevel = { INFO: "info", WARN: "warn", ERROR: "error" };

export function log(level, context, message, detail = null) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    context,
    message,
    detail: detail ? String(detail).slice(0, 500) : null
  };
  _buffer.push(entry);
  if (level === LogLevel.ERROR) console.error(`[${context}]`, message, detail || "");
  else if (level === LogLevel.WARN) console.warn(`[${context}]`, message);
  scheduleFlush();
}

export function logInfo(context, message, detail) { log(LogLevel.INFO, context, message, detail); }
export function logWarn(context, message, detail) { log(LogLevel.WARN, context, message, detail); }
export function logError(context, message, detail) { log(LogLevel.ERROR, context, message, detail); }

function scheduleFlush() {
  if (_flushTimer) return;
  _flushTimer = setTimeout(async () => {
    _flushTimer = null;
    await flush();
  }, 2000);
}

async function flush() {
  if (!_buffer.length) return;
  const toWrite = [..._buffer];
  _buffer = [];
  try {
    let existing = [];
    try {
      const entry = await db.get("settings", KEY);
      existing = entry?.logs || [];
    } catch (_) {}
    const combined = [...toWrite, ...existing].slice(0, MAX_LOGS);
    await db.put("settings", { id: KEY, logs: combined });
  } catch (err) {
    console.error("[logger] flush failed:", err);
  }
}

export async function getLogs() {
  await flush();
  try {
    const entry = await db.get("settings", KEY);
    return entry?.logs || [];
  } catch (_) {
    return [];
  }
}

export async function clearLogs() {
  _buffer = [];
  if (_flushTimer) {
    clearTimeout(_flushTimer);
    _flushTimer = null;
  }
  await db.put("settings", { id: KEY, logs: [] });
}
