/**
 * dbManager.js
 * Database Manager Panel: inspect, search, inline edit, export, and clear tables.
 */

import { db } from "./db.js";
import { escapeHtml, downloadBlob, toCSV } from "./utils.js";
import { takeSnapshot } from "./snapshots.js";
import { confirmDangerousAction, showConfirm } from "./confirm.js";
import { logError, logInfo } from "./logger.js";

const STORES = ["accounts", "transactions", "investments", "bills", "loans", "budgets", "categories", "goals", "settings"];

let activeStore = "transactions";
let searchQuery = "";
let rows = [];
let onDataChange = async () => {};

export function renderDBManager(containerId, dataChangeHandler = async () => {}) {
  const container = document.getElementById(containerId);
  if (!container) return;
  onDataChange = dataChangeHandler;

  container.innerHTML = `
    <div class="panel" style="margin-top:0;">
      <div class="section-heading">
        <h2>Database Manager</h2>
        <div class="actions">
          <select id="dbmTableSelect">${STORES.map((store) => `<option value="${store}" ${store === activeStore ? "selected" : ""}>${store}</option>`).join("")}</select>
          <input id="dbmSearch" type="search" placeholder="Search rows..." style="max-width:200px;" value="${escapeHtml(searchQuery)}" />
          <button id="dbmExportBtn" class="ghost small" type="button">Export CSV</button>
          <button id="dbmClearBtn" style="background:linear-gradient(135deg,#dc2626,#f87171);" class="small" type="button">Clear Table</button>
          <button id="dbmClearDatabaseBtn" style="background:linear-gradient(135deg,#7f1d1d,#ef4444);" class="small" type="button">Clear Database</button>
        </div>
      </div>
      <div id="dbmContent" class="table-wrap" style="max-height:480px;overflow-y:auto;"></div>
    </div>
  `;

  document.getElementById("dbmTableSelect").addEventListener("change", async (event) => {
    activeStore = event.target.value;
    searchQuery = "";
    document.getElementById("dbmSearch").value = "";
    await refreshDBMTable();
  });

  document.getElementById("dbmSearch").addEventListener("input", (event) => {
    searchQuery = event.target.value.toLowerCase();
    renderDBMTable();
  });

  document.getElementById("dbmExportBtn").addEventListener("click", exportCurrentTable);
  document.getElementById("dbmClearBtn").addEventListener("click", clearCurrentTable);
  document.getElementById("dbmClearDatabaseBtn").addEventListener("click", clearDatabase);

  refreshDBMTable();
}

async function refreshDBMTable() {
  try {
    rows = await db.getAll(activeStore);
    renderDBMTable();
  } catch (err) {
    logError("db-manager", `Failed to load table ${activeStore}`, err.message);
    const content = document.getElementById("dbmContent");
    if (content) content.innerHTML = `<p style="color:var(--negative);padding:16px;">Failed to load table: ${escapeHtml(err.message)}</p>`;
  }
}

function renderDBMTable() {
  const content = document.getElementById("dbmContent");
  if (!content) return;

  const filtered = searchQuery
    ? rows.filter((row) => JSON.stringify(row).toLowerCase().includes(searchQuery))
    : rows;

  if (!filtered.length) {
    content.innerHTML = `<p style="color:var(--text-muted);padding:16px;">No records found in <em>${activeStore}</em>.</p>`;
    return;
  }

  const keys = Object.keys(filtered[0]);
  content.innerHTML = `
    <table>
      <thead>
        <tr>
          ${keys.map((key) => `<th>${escapeHtml(key)}</th>`).join("")}
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        ${filtered.map((row) => `
          <tr data-dbm-id="${escapeHtml(row.id)}">
            ${keys.map((key) => {
              const value = row[key];
              const display = typeof value === "object" ? JSON.stringify(value) : String(value ?? "");
              return `<td style="max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(display)}">${escapeHtml(display.slice(0, 60))}${display.length > 60 ? "..." : ""}</td>`;
            }).join("")}
            <td class="actions">
              <button class="small" data-dbm-action="edit" data-id="${escapeHtml(row.id)}" type="button">Edit</button>
              <button class="small ghost" data-dbm-action="delete" data-id="${escapeHtml(row.id)}" type="button">Delete</button>
            </td>
          </tr>
        `).join("")}
      </tbody>
    </table>
    <p style="color:var(--text-muted);font-size:12px;margin-top:10px;">${filtered.length} of ${rows.length} records</p>
  `;

  content.addEventListener("click", handleTableAction, { once: true });
}

async function handleTableAction(event) {
  const button = event.target.closest("[data-dbm-action]");
  if (!button) {
    document.getElementById("dbmContent")?.addEventListener("click", handleTableAction, { once: true });
    return;
  }

  const action = button.dataset.dbmAction;
  const id = button.dataset.id;
  const row = rows.find((item) => String(item.id) === String(id));

  try {
    if (action === "edit" && row) {
      renderInlineEditor(row);
      return;
    }

    if (action === "cancel-edit") {
      renderDBMTable();
      return;
    }

    if (action === "save-edit") {
      const textarea = document.getElementById("dbmEditJson");
      let parsed;
      try {
        parsed = JSON.parse(textarea.value);
      } catch (err) {
        logError("db-manager", "Inline edit JSON parse failed", err.message);
        alert("Invalid JSON. Edit was not saved.");
        renderDBMTable();
        return;
      }

      if (!parsed?.id) {
        alert("Edited row must include an id.");
        renderDBMTable();
        return;
      }

      await takeSnapshot(`pre-dbm-edit-${activeStore}`);
      await db.put(activeStore, parsed);
      logInfo("db-manager", `Edited row in ${activeStore}`, parsed.id);
      await refreshDBMTable();
      await onDataChange();
      return;
    }

    if (action === "delete") {
      const confirmed = await showConfirm({
        title: "Delete Row",
        message: `Delete row "${id}" from ${activeStore}? This cannot be undone.`,
        confirmLabel: "Delete"
      });
      if (!confirmed) {
        renderDBMTable();
        return;
      }

      await takeSnapshot(`pre-dbm-delete-${activeStore}`);
      await db.delete(activeStore, id);
      logInfo("db-manager", `Deleted row from ${activeStore}`, id);
      await refreshDBMTable();
      await onDataChange();
    }
  } catch (err) {
    logError("db-manager", `DB manager action failed: ${action}`, err.message);
    alert("Database action failed: " + err.message);
    renderDBMTable();
  }
}

function renderInlineEditor(row) {
  const content = document.getElementById("dbmContent");
  if (!content) return;
  content.innerHTML = `
    <div style="display:grid;gap:12px;padding:12px;">
      <label style="color:var(--text-muted);">Editing ${escapeHtml(activeStore)} / ${escapeHtml(row.id)}
        <textarea id="dbmEditJson" style="min-height:280px;width:100%;margin-top:8px;font-family:ui-monospace,Consolas,monospace;">${escapeHtml(JSON.stringify(row, null, 2))}</textarea>
      </label>
      <div class="actions" style="justify-content:flex-end;">
        <button class="small ghost" data-dbm-action="cancel-edit" type="button">Cancel</button>
        <button class="small" data-dbm-action="save-edit" data-id="${escapeHtml(row.id)}" type="button">Save Row</button>
      </div>
    </div>
  `;
  content.addEventListener("click", handleTableAction, { once: true });
}

async function exportCurrentTable() {
  try {
    const exportRows = await db.getAll(activeStore);
    if (!exportRows.length) {
      alert("No data to export.");
      return;
    }

    const keys = Object.keys(exportRows[0]);
    const csvRows = [keys, ...exportRows.map((row) => keys.map((key) => {
      const value = row[key];
      return typeof value === "object" ? JSON.stringify(value) : (value ?? "");
    }))];
    downloadBlob(`fintrack-${activeStore}-${new Date().toISOString().slice(0, 10)}.csv`, new Blob([toCSV(csvRows)], { type: "text/csv" }));
    logInfo("db-manager", `Exported table ${activeStore}`, `${exportRows.length} rows`);
  } catch (err) {
    logError("db-manager", `Failed to export ${activeStore}`, err.message);
    alert("Export failed: " + err.message);
  }
}

async function clearCurrentTable() {
  const confirmed = await confirmDangerousAction(
    `Clear table: ${activeStore}`,
    `This will permanently delete ALL records in the "${activeStore}" table. This cannot be undone.`,
    activeStore
  );
  if (!confirmed) return;

  try {
    await takeSnapshot(`pre-clear-${activeStore}`);
    await db.clear(activeStore);
    logInfo("db-manager", `Cleared table ${activeStore}`);
    await refreshDBMTable();
    await onDataChange();
    alert(`Table "${activeStore}" cleared.`);
  } catch (err) {
    logError("db-manager", `Failed to clear ${activeStore}`, err.message);
    alert("Clear failed: " + err.message);
  }
}

async function clearDatabase() {
  const confirmed = await confirmDangerousAction(
    "Clear Entire Database",
    "This will permanently delete every app table. A safety snapshot is attempted first, and the seed marker is preserved so sample data does not come back automatically.",
    "CLEAR DATABASE"
  );
  if (!confirmed) return;

  try {
    const snapshotId = await takeSnapshot("pre-clear-database");
    const snapshotEntry = snapshotId ? await db.get("settings", snapshotId) : null;
    const snapshotIndex = await db.get("settings", "snapshot_index");
    for (const storeName of STORES.filter((store) => store !== "settings")) {
      await db.clear(storeName);
    }
    await db.clear("settings");
    await db.put("settings", {
      id: "meta",
      seededAt: new Date().toISOString(),
      clearedAt: new Date().toISOString()
    });
    if (snapshotEntry) await db.put("settings", snapshotEntry);
    if (snapshotIndex) await db.put("settings", snapshotIndex);
    logInfo("db-manager", "Cleared entire database");
    await refreshDBMTable();
    await onDataChange();
    alert("Database cleared. Sample seed data will not be restored automatically.");
  } catch (err) {
    logError("db-manager", "Failed to clear database", err.message);
    alert("Clear database failed: " + err.message);
  }
}
