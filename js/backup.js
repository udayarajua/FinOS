/**
 * backup.js
 * Full JSON backup export and safe import with validation.
 */

import { db } from "./db.js";
import { downloadBlob } from "./utils.js";
import { takeSnapshot } from "./snapshots.js";

const APP_VERSION = "2.5.0";
const SCHEMA_VERSION = 3;
const BACKUP_STORES = ["accounts", "transactions", "investments", "bills", "loans", "budgets", "categories", "goals", "settings"];

export async function exportJSON() {
  const snapshot = await db.snapshot();
  const payload = {
    meta: {
      appVersion: APP_VERSION,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      recordCounts: Object.fromEntries(
        Object.entries(snapshot).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0])
      )
    },
    data: snapshot
  };

  const json = JSON.stringify(payload, null, 2);
  downloadBlob(
    `fintrack-backup-${new Date().toISOString().slice(0, 10)}.json`,
    new Blob([json], { type: "application/json" })
  );
  return payload.meta;
}

export async function importJSON(file) {
  const text = await file.text();
  let payload;
  try {
    payload = JSON.parse(text);
  } catch (_) {
    throw new Error("Invalid JSON file. Cannot parse.");
  }

  if (!payload?.data || !payload?.meta) {
    throw new Error("Backup file is missing required fields (data / meta).");
  }
  if (!payload.meta.schemaVersion || Number(payload.meta.schemaVersion) > SCHEMA_VERSION) {
    throw new Error("Backup schema version is missing or newer than this app supports.");
  }

  const { data } = payload;
  const missingStores = BACKUP_STORES.filter((s) => s !== "settings" && !Array.isArray(data[s]));
  if (missingStores.length) {
    throw new Error(`Backup is missing stores: ${missingStores.join(", ")}`);
  }
  for (const storeName of BACKUP_STORES) {
    const rows = data[storeName];
    if (!Array.isArray(rows)) continue;
    const invalid = rows.find((row) => !row || typeof row !== "object" || !row.id);
    if (invalid) throw new Error(`Backup store "${storeName}" contains a row without an id.`);
  }

  // Take safety snapshot before overwriting
  await takeSnapshot("pre-json-import");

  for (const storeName of BACKUP_STORES) {
    const rows = data[storeName];
    if (!Array.isArray(rows)) continue;
    await db.clear(storeName);
    await db.bulkPut(storeName, rows);
  }

  return {
    meta: payload.meta,
    counts: Object.fromEntries(
      BACKUP_STORES.map((s) => [s, Array.isArray(data[s]) ? data[s].length : 0])
    )
  };
}

export async function listLocalBackupHistory() {
  // Stored as named backup-history items in settings
  try {
    const entry = await db.get("settings", "backup_history");
    return entry?.history || [];
  } catch (_) {
    return [];
  }
}

export async function recordBackupEvent(meta) {
  let history = [];
  try {
    const entry = await db.get("settings", "backup_history");
    history = entry?.history || [];
  } catch (_) {}
  history.unshift({ ...meta, recordedAt: new Date().toISOString() });
  if (history.length > 20) history = history.slice(0, 20);
  await db.put("settings", { id: "backup_history", history });
}
