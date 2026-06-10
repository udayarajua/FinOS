/**
 * snapshots.js
 * Lightweight local versioning – keeps up to MAX_SNAPSHOTS in IndexedDB.
 * Call takeSnapshot() before any destructive action.
 */

import { db } from "./db.js";

const MAX_SNAPSHOTS = 6;
const STORE = "settings";
const KEY_PREFIX = "snapshot_";
const INDEX_KEY = "snapshot_index";
let restoring = false;
let snapshotting = false;

export async function takeSnapshot(label = "manual") {
  if (restoring || snapshotting) return null;
  snapshotting = true;
  try {
    const snapshot = await db.snapshot();
    const id = `${KEY_PREFIX}${Date.now()}`;
    const entry = {
      id,
      label,
      timestamp: new Date().toISOString(),
      data: snapshot
    };
    await db.put(STORE, entry);

    // Maintain index
    let index = [];
    try {
      const existing = await db.get(STORE, INDEX_KEY);
      index = existing?.ids || [];
    } catch (_) {}

    index.push(id);
    if (index.length > MAX_SNAPSHOTS) {
      const toRemove = index.splice(0, index.length - MAX_SNAPSHOTS);
      await Promise.all(toRemove.map((oldId) => db.delete(STORE, oldId)));
    }
    await db.put(STORE, { id: INDEX_KEY, ids: index });
    return id;
  } catch (err) {
    console.error("[snapshots] takeSnapshot failed:", err);
    return null;
  } finally {
    snapshotting = false;
  }
}

export async function listSnapshots() {
  try {
    const indexEntry = await db.get(STORE, INDEX_KEY);
    const ids = indexEntry?.ids || [];
    const snapshots = await Promise.all(
      ids.map(async (id) => {
        try {
          const entry = await db.get(STORE, id);
          return entry ? { id: entry.id, label: entry.label, timestamp: entry.timestamp } : null;
        } catch (_) {
          return null;
        }
      })
    );
    return snapshots.filter(Boolean).reverse(); // newest first
  } catch (_) {
    return [];
  }
}

export async function restoreSnapshot(id) {
  if (restoring) throw new Error("A snapshot restore is already in progress.");
  restoring = true;
  try {
  const entry = await db.get(STORE, id);
  if (!entry?.data) throw new Error("Snapshot not found or empty.");

  const stores = ["accounts", "transactions", "investments", "bills", "loans", "budgets", "categories", "goals"];
  for (const storeName of stores) {
    const rows = entry.data[storeName];
    if (!Array.isArray(rows)) continue;
    await db.clear(storeName);
    await db.bulkPut(storeName, rows);
  }
  return entry.timestamp;
  } finally {
    restoring = false;
  }
}

export async function deleteSnapshot(id) {
  await db.delete(STORE, id);
  const indexEntry = await db.get(STORE, INDEX_KEY);
  if (indexEntry?.ids) {
    await db.put(STORE, { id: INDEX_KEY, ids: indexEntry.ids.filter((i) => i !== id) });
  }
}
