import {
  clearClipboardItems,
  createTask,
  deleteClipboardItem,
  deleteTask,
  getClipboardItems,
  getTasks,
  updateClipboardTags,
  updateTask,
} from "./local-db.js";

// DOM Elements
const globalToggle = document.getElementById("global-toggle");
const stealthToggle = document.getElementById("stealth-toggle");
const siteDomainEl = document.getElementById("site-domain");
const modePill = document.getElementById("mode-pill");
const forceWarning = document.getElementById("force-warning");
const btnForce = document.getElementById("btn-force-mode");
const btnRevertStandard = document.getElementById("btn-revert-standard");
const btnWhitelist = document.getElementById("btn-whitelist");
const btnCaptureSelection = document.getElementById("btn-capture-selection");
const btnOcr = document.getElementById("btn-ocr");
const btnSettings = document.getElementById("btn-settings");

// Tabs
const tabBtnVault = document.getElementById("tab-btn-vault");
const tabBtnTasks = document.getElementById("tab-btn-tasks");
const viewVault = document.getElementById("view-vault");
const viewTasks = document.getElementById("view-tasks");
const vaultCountEl = document.getElementById("vault-count");
const taskCountEl = document.getElementById("task-count");

// Vault View
const vaultSearch = document.getElementById("vault-search");
const vaultList = document.getElementById("vault-list");
const btnExportVault = document.getElementById("btn-export-vault");
const btnClearVault = document.getElementById("btn-clear-vault");

// Tasks View
const quickTaskTitle = document.getElementById("quick-task-title");
const btnAddTaskQuick = document.getElementById("btn-add-task-quick");
const tasksList = document.getElementById("tasks-list");

// Quick Due Chips
const chipDueNone = document.getElementById("chip-due-none");
const chipDue1h = document.getElementById("chip-due-1h");
const chipDueTonight = document.getElementById("chip-due-tonight");
const chipDueTomorrow = document.getElementById("chip-due-tomorrow");
let quickDueSelection = null;

// Convert Modal
const modalConvert = document.getElementById("modal-convert");
const convertTaskTitle = document.getElementById("convert-task-title");
const convertTaskDatetime = document.getElementById("convert-task-datetime");
const btnCancelConvert = document.getElementById("btn-cancel-convert");
const btnConfirmConvert = document.getElementById("btn-confirm-convert");
let activeConvertItem = null;

// Export Modal
const modalExport = document.getElementById("modal-export");
const exportStripUrls = document.getElementById("export-strip-urls");
const btnCancelExport = document.getElementById("btn-cancel-export");
const btnConfirmExport = document.getElementById("btn-confirm-export");

let activeTab = null;
let currentHost = "";
let isRestrictedPage = false;
let currentTabMode = "vault"; // 'vault' | 'tasks'

function formatTimestampTag(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const year = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const hours = pad(d.getHours());
  const minutes = pad(d.getMinutes());
  const seconds = pad(d.getSeconds());
  return `${year}-${month}-${day}_${hours}-${minutes}-${seconds}`;
}

function getQuickTime(type) {
  const now = new Date();
  if (type === "none") return null;
  if (type === "1h") return new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  if (type === "tonight") {
    const d = new Date(now);
    d.setHours(19, 0, 0, 0);
    if (d <= now) d.setDate(d.getDate() + 1);
    return d.toISOString();
  }
  if (type === "tomorrow") {
    const d = new Date(now);
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.toISOString();
  }
  return null;
}

function isDomainWhitelisted(host, whitelist) {
  if (!host || !Array.isArray(whitelist)) return false;
  const h = host.toLowerCase();
  return whitelist.some((d) => h === d || h.endsWith("." + d));
}

async function init() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab;

  try {
    const url = new URL(tab?.url || "");
    if (url.protocol === "http:" || url.protocol === "https:") {
      currentHost = url.hostname.toLowerCase();
      siteDomainEl.textContent = currentHost.replace(/^www\./, "");
    } else {
      isRestrictedPage = true;
      siteDomainEl.textContent = `Restricted (${url.protocol.replace(":", "")})`;
    }
  } catch {
    isRestrictedPage = true;
    siteDomainEl.textContent = "Restricted page";
  }

  await refreshState();
  await refreshVaultList();
  await refreshTasksList();
}

async function refreshState() {
  const {
    globalEnabled = true,
    stealthMode = false,
    whitelist = [],
    forceTabs = {},
  } = await chrome.storage.local.get(["globalEnabled", "stealthMode", "whitelist", "forceTabs"]);

  globalToggle.checked = globalEnabled;
  stealthToggle.checked = stealthMode;

  if (stealthMode) {
    document.body.classList.add("stealth-active");
  } else {
    document.body.classList.remove("stealth-active");
  }

  const whitelisted = isDomainWhitelisted(currentHost, whitelist);
  const forceActive = Boolean(activeTab?.id && forceTabs[activeTab.id]);

  if (isRestrictedPage) {
    modePill.textContent = "Restricted";
    modePill.className = "status-pill muted";
    btnForce.disabled = true;
    btnForce.style.display = "block";
    btnRevertStandard.style.display = "none";
    forceWarning.style.display = "none";
    btnWhitelist.disabled = true;
    btnOcr.disabled = true;
    btnCaptureSelection.disabled = true;
  } else if (!globalEnabled) {
    modePill.textContent = "Disabled Globally";
    modePill.className = "status-pill muted";
    btnForce.disabled = true;
    btnForce.style.display = "block";
    btnRevertStandard.style.display = "none";
    forceWarning.style.display = "none";
  } else if (whitelisted) {
    modePill.textContent = "Whitelisted (Off)";
    modePill.className = "status-pill muted";
    btnForce.disabled = true;
    btnForce.style.display = "block";
    btnRevertStandard.style.display = "none";
    forceWarning.style.display = "none";
  } else if (forceActive) {
    modePill.textContent = "Force Mode Active";
    modePill.className = "status-pill warn";
    btnForce.style.display = "none";
    btnRevertStandard.style.display = "block";
    forceWarning.style.display = "block";
  } else {
    modePill.textContent = "Standard Mode";
    modePill.className = "status-pill";
    btnForce.textContent = "Force Copy (Risky)";
    btnForce.classList.remove("active");
    btnForce.style.display = "block";
    btnRevertStandard.style.display = "none";
    btnForce.disabled = false;
    forceWarning.style.display = "none";
  }

  if (!isRestrictedPage && currentHost) {
    btnWhitelist.textContent = whitelisted ? `Enable on ${currentHost}` : `Disable on ${currentHost}`;
  }
}

/* ==========================================================================
   CLIPBOARD VAULT RENDERING
   ========================================================================== */

async function refreshVaultList() {
  const query = vaultSearch.value.trim();
  const items = await getClipboardItems({ query });
  vaultCountEl.textContent = items.length;

  vaultList.innerHTML = "";
  if (!items.length) {
    vaultList.innerHTML = `
      <div style="text-align:center;padding:24px 10px;color:var(--text-muted);font-size:11.5px;">
        <p style="margin:0 0 4px;">Clipboard Vault is empty.</p>
        <span style="font-size:10.5px;color:#8a867d;">Press <strong>Alt+Shift+T</strong> on any tab to save text clippings here.</span>
      </div>
    `;
    return;
  }

  items.forEach((item) => {
    const card = document.createElement("div");
    card.className = "item-card";

    const methodClass = item.capture_method === "ocr" ? "ocr" : item.capture_method === "selection" ? "selection" : "";
    const methodText = item.capture_method === "ocr" ? "OCR" : item.capture_method === "selection" ? "Selection" : "Copy";

    let domain = "";
    if (item.source_url) {
      try {
        domain = new URL(item.source_url).hostname.replace(/^www\./, "");
      } catch {
        domain = "";
      }
    }

    card.innerHTML = `
      <div class="item-header">
        <div style="display:flex;align-items:center;gap:4px;">
          <span class="badge ${methodClass}">${methodText}</span>
          ${domain ? `<span class="badge" style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${domain}</span>` : ""}
        </div>
        <span style="font-size:9.5px;color:#8a867d;font-family:monospace;">
          ${new Date(item.created_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
        </span>
      </div>

      <div class="item-content">${escapeHtml(item.content)}</div>

      <div class="tags-row" style="margin-bottom:6px;">
        ${(item.tags || [])
          .map(
            (t) =>
              `<span class="tag-pill">${escapeHtml(t)} <button type="button" data-del-tag="${escapeHtml(t)}" title="Remove tag">×</button></span>`
          )
          .join("")}
        <button type="button" class="btn-add-tag-inline" style="font-size:9.5px;padding:1px 5px;border-style:dashed;">+ tag</button>
      </div>

      <div style="display:flex;align-items:center;gap:4px;border-top:1px solid rgba(23,22,20,0.06);padding-top:6px;">
        <button type="button" class="btn-copy-item">Copy</button>
        <button type="button" class="btn-to-task" style="color:var(--accent-blue);">To Task…</button>
        <button type="button" class="btn-del-item ghost-danger" style="margin-left:auto;">Delete</button>
      </div>
    `;

    // Event Listeners for Card
    card.querySelector(".btn-copy-item").addEventListener("click", async () => {
      await navigator.clipboard.writeText(item.content);
      const btn = card.querySelector(".btn-copy-item");
      btn.textContent = "Copied!";
      setTimeout(() => (btn.textContent = "Copy"), 1200);
    });

    card.querySelector(".btn-to-task").addEventListener("click", () => {
      openConvertModal(item);
    });

    card.querySelector(".btn-del-item").addEventListener("click", async () => {
      await deleteClipboardItem(item.id);
      await refreshVaultList();
    });

    // Tag removal
    card.querySelectorAll("[data-del-tag]").forEach((delBtn) => {
      delBtn.addEventListener("click", async () => {
        const tagToRemove = delBtn.getAttribute("data-del-tag");
        const nextTags = (item.tags || []).filter((t) => t !== tagToRemove);
        await updateClipboardTags(item.id, nextTags);
        await refreshVaultList();
      });
    });

    // Inline tag add
    const addTagBtn = card.querySelector(".btn-add-tag-inline");
    addTagBtn.addEventListener("click", async () => {
      const tagVal = prompt("Enter a tag (e.g. #work, #research):");
      if (tagVal && tagVal.trim()) {
        const clean = tagVal.trim().startsWith("#") ? tagVal.trim().toLowerCase() : `#${tagVal.trim().toLowerCase()}`;
        const current = item.tags || [];
        if (!current.includes(clean)) {
          await updateClipboardTags(item.id, [...current, clean]);
          await refreshVaultList();
        }
      }
    });

    vaultList.appendChild(card);
  });
}

/* ==========================================================================
   TASKS RENDERING
   ========================================================================== */

async function refreshTasksList() {
  const tasks = await getTasks();
  taskCountEl.textContent = tasks.length;

  tasksList.innerHTML = "";
  if (!tasks.length) {
    tasksList.innerHTML = `
      <div style="text-align:center;padding:24px 10px;color:var(--text-muted);font-size:11.5px;">
        <p style="margin:0 0 4px;">No tasks created yet.</p>
        <span style="font-size:10.5px;color:#8a867d;">Add a task above or convert clippings from your Vault.</span>
      </div>
    `;
    return;
  }

  tasks.forEach((t) => {
    const row = document.createElement("div");
    row.className = "task-row";

    const isDone = t.status === "done";
    let dueLabel = "";
    if (t.due_at) {
      dueLabel = new Date(t.due_at).toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    }

    row.innerHTML = `
      <input type="checkbox" ${isDone ? "checked" : ""} style="cursor:pointer;margin-top:2px;" />
      <div class="task-title ${isDone ? "done" : ""}">
        ${escapeHtml(t.title)}
        ${dueLabel ? `<div style="font-size:10px;color:#8a867d;margin-top:2px;">⏰ ${dueLabel}</div>` : ""}
      </div>
      <button type="button" class="btn-del-task ghost-danger" style="padding:2px 5px;font-size:11px;">×</button>
    `;

    row.querySelector("input").addEventListener("change", async (e) => {
      await updateTask(t.id, { status: e.target.checked ? "done" : "todo" });
      await refreshTasksList();
    });

    row.querySelector(".btn-del-task").addEventListener("click", async () => {
      await deleteTask(t.id);
      await refreshTasksList();
    });

    tasksList.appendChild(row);
  });
}

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/* ==========================================================================
   TAB NAVIGATION
   ========================================================================== */

tabBtnVault.addEventListener("click", () => {
  currentTabMode = "vault";
  tabBtnVault.classList.add("active");
  tabBtnTasks.classList.remove("active");
  viewVault.style.display = "block";
  viewTasks.style.display = "none";
  refreshVaultList();
});

tabBtnTasks.addEventListener("click", () => {
  currentTabMode = "tasks";
  tabBtnTasks.classList.add("active");
  tabBtnVault.classList.remove("active");
  viewTasks.style.display = "block";
  viewVault.style.display = "none";
  refreshTasksList();
});

/* ==========================================================================
   CONVERT TO TASK MODAL
   ========================================================================== */

function openConvertModal(item) {
  activeConvertItem = item;
  convertTaskTitle.value = item.content.trim();
  convertTaskDatetime.value = "";
  modalConvert.style.display = "flex";
}

btnCancelConvert.addEventListener("click", () => {
  activeConvertItem = null;
  modalConvert.style.display = "none";
});

btnConfirmConvert.addEventListener("click", async () => {
  const title = convertTaskTitle.value.trim();
  if (!title) return;

  const dueAt = convertTaskDatetime.value ? new Date(convertTaskDatetime.value).toISOString() : null;
  await createTask({
    title,
    dueAt,
    source: "clipboard_convert",
    sourceClipboardId: activeConvertItem?.id || null,
  });

  activeConvertItem = null;
  modalConvert.style.display = "none";

  // Switch to tasks tab
  tabBtnTasks.click();
});

document.getElementById("modal-due-none").addEventListener("click", () => (convertTaskDatetime.value = ""));
document.getElementById("modal-due-1h").addEventListener("click", () => {
  const d = new Date(Date.now() + 60 * 60 * 1000);
  convertTaskDatetime.value = d.toISOString().slice(0, 16);
});
document.getElementById("modal-due-tonight").addEventListener("click", () => {
  const d = new Date();
  d.setHours(19, 0, 0, 0);
  if (d <= new Date()) d.setDate(d.getDate() + 1);
  convertTaskDatetime.value = d.toISOString().slice(0, 16);
});
document.getElementById("modal-due-tomorrow").addEventListener("click", () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  convertTaskDatetime.value = d.toISOString().slice(0, 16);
});

/* ==========================================================================
   QUICK ADD TASK IN TASKS TAB
   ========================================================================== */

btnAddTaskQuick.addEventListener("click", async () => {
  const title = quickTaskTitle.value.trim();
  if (!title) return;

  await createTask({
    title,
    dueAt: quickDueSelection,
    source: "manual",
  });

  quickTaskTitle.value = "";
  quickDueSelection = null;
  chipDueNone.click();
  await refreshTasksList();
});

quickTaskTitle.addEventListener("keydown", (e) => {
  if (e.key === "Enter") btnAddTaskQuick.click();
});

chipDueNone.addEventListener("click", () => {
  quickDueSelection = null;
  [chipDueNone, chipDue1h, chipDueTonight, chipDueTomorrow].forEach((c) => (c.style.background = ""));
  chipDueNone.style.background = "#e2e8f0";
});
chipDue1h.addEventListener("click", () => {
  quickDueSelection = getQuickTime("1h");
  [chipDueNone, chipDue1h, chipDueTonight, chipDueTomorrow].forEach((c) => (c.style.background = ""));
  chipDue1h.style.background = "#e2e8f0";
});
chipDueTonight.addEventListener("click", () => {
  quickDueSelection = getQuickTime("tonight");
  [chipDueNone, chipDue1h, chipDueTonight, chipDueTomorrow].forEach((c) => (c.style.background = ""));
  chipDueTonight.style.background = "#e2e8f0";
});
chipDueTomorrow.addEventListener("click", () => {
  quickDueSelection = getQuickTime("tomorrow");
  [chipDueNone, chipDue1h, chipDueTonight, chipDueTomorrow].forEach((c) => (c.style.background = ""));
  chipDueTomorrow.style.background = "#e2e8f0";
});

/* ==========================================================================
   EXPORT VAULT (.TXT FILE DOWNLOAD)
   ========================================================================== */

btnExportVault.addEventListener("click", () => {
  modalExport.style.display = "flex";
});

btnCancelExport.addEventListener("click", () => {
  modalExport.style.display = "none";
});

btnConfirmExport.addEventListener("click", async () => {
  const items = await getClipboardItems();
  const strip = exportStripUrls.checked;

  const textLines = items.map((it) => {
    const timeTag = new Date(it.created_at).toLocaleString();
    const header = strip
      ? `[${timeTag}]${it.source_title ? ` ${it.source_title}` : ""}`
      : `[${timeTag}]${it.source_title ? ` ${it.source_title}` : ""}${it.source_url ? ` (${it.source_url})` : ""}`;
    return `${header}\n${it.content}\n`;
  });

  const fullText = textLines.join("\n----------------------------------------\n\n");
  const blob = new Blob([fullText], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `folio_texts_${formatTimestampTag()}.txt`;
  a.click();
  URL.revokeObjectURL(url);

  modalExport.style.display = "none";
});

btnClearVault.addEventListener("click", async () => {
  if (confirm("Clear all items from your local Clipboard Vault?")) {
    await clearClipboardItems();
    await refreshVaultList();
  }
});

vaultSearch.addEventListener("input", () => refreshVaultList());

/* ==========================================================================
   EXTENSION MODE CONTROLS
   ========================================================================== */

globalToggle.addEventListener("change", async () => {
  await chrome.storage.local.set({ globalEnabled: globalToggle.checked });
  await refreshState();
});

stealthToggle.addEventListener("change", async () => {
  const isStealth = stealthToggle.checked;
  await chrome.storage.local.set({ stealthMode: isStealth });
  if (isStealth) {
    document.body.classList.add("stealth-active");
  } else {
    document.body.classList.remove("stealth-active");
  }
});

btnForce.addEventListener("click", async () => {
  if (!activeTab?.id) return;
  chrome.runtime.sendMessage({ type: "ACTIVATE_FORCE_MODE", tabId: activeTab.id }, async (res) => {
    if (res?.ok) {
      const { forceTabs = {} } = await chrome.storage.local.get("forceTabs");
      forceTabs[activeTab.id] = true;
      await chrome.storage.local.set({ forceTabs });
      await refreshState();
    }
  });
});

btnRevertStandard.addEventListener("click", async () => {
  if (!activeTab?.id) return;
  const { forceTabs = {} } = await chrome.storage.local.get("forceTabs");
  delete forceTabs[activeTab.id];
  await chrome.storage.local.set({ forceTabs });
  chrome.tabs.reload(activeTab.id);
  window.close();
});

btnWhitelist.addEventListener("click", async () => {
  if (!currentHost) return;
  const { whitelist = [] } = await chrome.storage.local.get("whitelist");
  const exists = isDomainWhitelisted(currentHost, whitelist);
  const next = exists
    ? whitelist.filter((d) => d !== currentHost && !currentHost.endsWith("." + d))
    : [...whitelist, currentHost];

  await chrome.storage.local.set({ whitelist: next });
  await refreshState();
});

btnCaptureSelection.addEventListener("click", () => {
  if (!activeTab?.id) return;
  chrome.runtime.sendMessage({ type: "TRIGGER_SHORTCUT_CAPTURE" }, () => {
    setTimeout(refreshVaultList, 300);
  });
});

btnOcr.addEventListener("click", () => {
  if (!activeTab?.id) return;
  chrome.runtime.sendMessage({ type: "START_OCR_REGION", tabId: activeTab.id }, () => {
    window.close();
  });
});

btnSettings.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

init();
