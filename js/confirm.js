/**
 * confirm.js
 * Promise-based confirmation modal system.
 * Injects one modal into DOM, reuses it.
 */

let _resolver = null;

function getOrCreateModal() {
  let modal = document.getElementById("confirmModal");
  if (modal) return modal;

  modal = document.createElement("div");
  modal.id = "confirmModal";
  modal.className = "modal";
  modal.innerHTML = `
    <div class="panel" style="max-width:460px;width:100%;">
      <h2 id="confirmTitle" style="margin-bottom:12px;">Are you sure?</h2>
      <p id="confirmMessage" style="color:var(--text-muted,#94a3b8);line-height:1.6;margin-bottom:20px;"></p>
      <div id="confirmTypedWrap" style="display:none;margin-bottom:16px;">
        <label style="color:var(--text-muted,#94a3b8);font-size:13px;">
          Type <strong id="confirmTypedWord" style="color:var(--negative,#f87171);"></strong> to confirm
          <input id="confirmTypedInput" type="text" autocomplete="off" style="margin-top:8px;" />
        </label>
      </div>
      <div class="actions" style="justify-content:flex-end;">
        <button id="confirmCancelBtn" class="ghost" type="button">Cancel</button>
        <button id="confirmOkBtn" type="button" style="background:linear-gradient(135deg,#dc2626,#f87171);">Confirm</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById("confirmCancelBtn").addEventListener("click", () => resolve(false));
  document.getElementById("confirmOkBtn").addEventListener("click", () => {
    const typedWrap = document.getElementById("confirmTypedWrap");
    if (typedWrap.style.display !== "none") {
      const expected = document.getElementById("confirmTypedWord").textContent;
      const typed = document.getElementById("confirmTypedInput").value;
      if (typed !== expected) {
        document.getElementById("confirmTypedInput").style.borderColor = "#f87171";
        return;
      }
    }
    resolve(true);
  });

  modal.addEventListener("click", (e) => { if (e.target === modal) resolve(false); });
  return modal;
}

function resolve(result) {
  const modal = document.getElementById("confirmModal");
  if (modal) modal.classList.remove("active");
  if (_resolver) { _resolver(result); _resolver = null; }
}

/**
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.message
 * @param {string} [opts.confirmLabel]
 * @param {string} [opts.typedWord] - if set, user must type this word
 * @returns {Promise<boolean>}
 */
export function showConfirm({ title, message, confirmLabel = "Confirm", typedWord = null } = {}) {
  const modal = getOrCreateModal();
  document.getElementById("confirmTitle").textContent = title || "Are you sure?";
  document.getElementById("confirmMessage").textContent = message || "This action cannot be undone.";
  document.getElementById("confirmOkBtn").textContent = confirmLabel;

  const typedWrap = document.getElementById("confirmTypedWrap");
  const typedInput = document.getElementById("confirmTypedInput");
  if (typedWord) {
    document.getElementById("confirmTypedWord").textContent = typedWord;
    typedInput.value = "";
    typedInput.style.borderColor = "";
    typedWrap.style.display = "block";
  } else {
    typedWrap.style.display = "none";
  }

  modal.classList.add("active");
  return new Promise((res) => { _resolver = res; });
}

export async function confirmDelete(entityName) {
  return showConfirm({
    title: `Delete ${entityName}?`,
    message: `This will permanently delete this ${entityName.toLowerCase()}. This action cannot be undone.`,
    confirmLabel: "Delete"
  });
}

export async function confirmDangerousAction(title, message, typedWord) {
  return showConfirm({ title, message, confirmLabel: "I understand, proceed", typedWord });
}
