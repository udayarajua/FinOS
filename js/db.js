/**
 * db.js
 * Storage abstraction layer.
 * Currently backed by IndexedDB.
 * Architecture designed for future SQLite/Electron adapter swap.
 *
 * Usage: import { db } from "./db.js"
 * The `db` object is adapter-agnostic — swap adapters without touching app code.
 */

const DB_NAME = "fintrack-ai";
const DB_VERSION = 3;
const STORES = ["accounts", "transactions", "investments", "bills", "loans", "budgets", "categories", "goals", "settings"];

// ─── IndexedDB Adapter ──────────────────────────────────────────────────────

let databasePromise;

function openDB() {
  if (databasePromise) return databasePromise;

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const idb = request.result;
      STORES.forEach((storeName) => {
        if (!idb.objectStoreNames.contains(storeName)) {
          idb.createObjectStore(storeName, { keyPath: "id" });
        }
      });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return databasePromise;
}

function withStore(storeName, mode, callback) {
  return openDB().then((idb) => new Promise((resolve, reject) => {
    const tx = idb.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const result = callback(store);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
  }));
}

function reqPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const indexedDBAdapter = {
  async getAll(storeName) {
    return withStore(storeName, "readonly", (store) => reqPromise(store.getAll()));
  },
  async get(storeName, id) {
    return withStore(storeName, "readonly", (store) => reqPromise(store.get(id)));
  },
  async put(storeName, item) {
    await withStore(storeName, "readwrite", (store) => store.put(item));
    return item;
  },
  async bulkPut(storeName, items) {
    if (!items?.length) return items;
    await withStore(storeName, "readwrite", (store) => {
      items.forEach((item) => store.put(item));
    });
    return items;
  },
  async delete(storeName, id) {
    await withStore(storeName, "readwrite", (store) => store.delete(id));
  },
  async clear(storeName) {
    await withStore(storeName, "readwrite", (store) => store.clear());
  },
  async snapshot() {
    const entries = await Promise.all(
      STORES.map(async (storeName) => [storeName, await indexedDBAdapter.getAll(storeName)])
    );
    return Object.fromEntries(entries);
  }
};

// ─── Future SQLite Adapter stub (for Electron/Node migration) ───────────────
// To migrate: implement sqliteAdapter with the same interface, then swap below.
//
// const sqliteAdapter = {
//   async getAll(storeName) { /* SELECT * FROM storeName */ },
//   async get(storeName, id) { /* SELECT * FROM storeName WHERE id = ? */ },
//   async put(storeName, item) { /* INSERT OR REPLACE INTO storeName ... */ },
//   async bulkPut(storeName, items) { /* batch insert */ },
//   async delete(storeName, id) { /* DELETE FROM storeName WHERE id = ? */ },
//   async clear(storeName) { /* DELETE FROM storeName */ },
//   async snapshot() { /* all tables */ }
// };

// ─── Active adapter ─────────────────────────────────────────────────────────
// To swap to SQLite: replace `indexedDBAdapter` with `sqliteAdapter`

export const db = {
  stores: STORES,
  ...indexedDBAdapter
};

export { openDB };
