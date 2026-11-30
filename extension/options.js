import { deleteCustomLanguage, listCustomLanguages, saveLanguageFile } from "./lang-db.js";
import {
  clearClipboardItems,
  exportAllLocalData,
  getClipboardItems,
  getTasks,
} from "./local-db.js";

const domainInput = document.getElementById("domain-input");
const btnAddDomain = document.getElementById("btn-add-domain");
const whitelistList = document.getElementById("whitelist-list");

const ocrLangSelect = document.getElementById("ocr-lang-select");
const langFileInput = document.getElementById("lang-file-input");
const customLangsList = document.getElementById("custom-langs-list");
const langMsg = document.getElementById("lang-msg");

const shortcutInput = document.getElementById("shortcut-input");
const btnResetShortcut = document.getElementById("btn-reset-shortcut");
const shortcutMsg = document.getElementById("shortcut-msg");

const storageSummary = document.getElementById("storage-summary");
const btnBackupJson = document.getElementById("btn-backup-json");
const btnResetData = document.getElementById("btn-reset-data");

const DEFAULT_SHORTCUT = {
  altKey: true,
  shiftKey: true,
  ctrlKey: false,
  metaKey: false,
  key: "t",
};

function formatShortcut(sc) {
  if (!sc) return "Alt+Shift+T";
  const parts = [];
  if (sc.ctrlKey) parts.push("Ctrl");
  if (sc.altKey) parts.push("Alt");
  if (sc.shiftKey) parts.push("Shift");
  if (sc.metaKey) parts.push("Meta");
  parts.push((sc.key || "T").toUpperCase());
  return parts.join("+");
}

async function renderShortcut() {
  const { customShortcut = DEFAULT_SHORTCUT } = await chrome.storage.local.get("customShortcut");
  shortcutInput.value = formatShortcut(customShortcut);
}

shortcutInput.addEventListener("keydown", async (e) => {
  e.preventDefault();
  e.stopPropagation();

  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;

  if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
    shortcutMsg.style.color = "#b91c1c";
    shortcutMsg.textContent = "Please include a modifier key like Alt, Ctrl, or Shift.";
    return;
  }

  const newShortcut = {
    altKey: e.altKey,
    shiftKey: e.shiftKey,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    key: e.key.toLowerCase(),
  };

  await chrome.storage.local.set({ customShortcut: newShortcut });
  shortcutInput.value = formatShortcut(newShortcut);
  shortcutMsg.style.color = "#15803d";
  shortcutMsg.textContent = `✓ Saved custom shortcut: ${formatShortcut(newShortcut)}`;
});

btnResetShortcut.addEventListener("click", async () => {
  await chrome.storage.local.set({ customShortcut: DEFAULT_SHORTCUT });
  shortcutInput.value = formatShortcut(DEFAULT_SHORTCUT);
  shortcutMsg.style.color = "#15803d";
  shortcutMsg.textContent = "✓ Reset shortcut to Alt+Shift+T";
});

async function renderWhitelist() {
  const { whitelist = [] } = await chrome.storage.local.get("whitelist");
  whitelistList.innerHTML = "";
  if (!whitelist.length) {
    const li = document.createElement("li");
    li.style.color = "#8a867d";
    li.textContent = "No whitelisted domains.";
    whitelistList.appendChild(li);
    return;
  }

  whitelist.forEach((domain) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = domain;

    const removeBtn = document.createElement("button");
    removeBtn.textContent = "Remove";
    removeBtn.className = "ghost";
    removeBtn.addEventListener("click", async () => {
      const next = whitelist.filter((d) => d !== domain);
      await chrome.storage.local.set({ whitelist: next });
      renderWhitelist();
    });

    li.appendChild(span);
    li.appendChild(removeBtn);
    whitelistList.appendChild(li);
  });
}

btnAddDomain.addEventListener("click", async () => {
  let val = domainInput.value.trim().toLowerCase();
  if (!val) return;
  try {
    if (val.includes("://")) val = new URL(val).hostname.toLowerCase();
  } catch {
    // Keep raw
  }

  const { whitelist = [] } = await chrome.storage.local.get("whitelist");
  if (!whitelist.includes(val)) {
    const next = [...whitelist, val];
    await chrome.storage.local.set({ whitelist: next });
  }
  domainInput.value = "";
  renderWhitelist();
});

async function renderLanguages() {
  const customLangs = await listCustomLanguages();
  const { ocrLang = "eng" } = await chrome.storage.local.get("ocrLang");

  ocrLangSelect.innerHTML = "";
  const engOpt = document.createElement("option");
  engOpt.value = "eng";
  engOpt.textContent = "English (eng) — Built-in";
  ocrLangSelect.appendChild(engOpt);

  customLangs.forEach((lang) => {
    const opt = document.createElement("option");
    opt.value = lang.code;
    opt.textContent = `${lang.name || lang.code} (${lang.code})`;
    ocrLangSelect.appendChild(opt);
  });

  ocrLangSelect.value = ocrLang;

  customLangsList.innerHTML = "";
  if (!customLangs.length) {
    const li = document.createElement("li");
    li.style.color = "#8a867d";
    li.textContent = "No custom language models installed.";
    customLangsList.appendChild(li);
    return;
  }

  customLangs.forEach((lang) => {
    const li = document.createElement("li");
    const span = document.createElement("span");
    span.textContent = `${lang.name || lang.code} (${lang.code}) — ${(lang.size / 1024 / 1024).toFixed(1)} MB`;

    const delBtn = document.createElement("button");
    delBtn.textContent = "Delete";
    delBtn.className = "ghost";
    delBtn.addEventListener("click", async () => {
      await deleteCustomLanguage(lang.code);
      if (ocrLangSelect.value === lang.code) {
        await chrome.storage.local.set({ ocrLang: "eng" });
      }
      renderLanguages();
    });

    li.appendChild(span);
    li.appendChild(delBtn);
    customLangsList.appendChild(li);
  });
}

ocrLangSelect.addEventListener("change", async () => {
  await chrome.storage.local.set({ ocrLang: ocrLangSelect.value });
  langMsg.textContent = `Active OCR language set to: ${ocrLangSelect.value}`;
});

langFileInput.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  langMsg.textContent = `Importing ${file.name}…`;
  try {
    const namePart = file.name.replace(/\.traineddata(\.gz)?$/, "");
    const code = namePart.toLowerCase();
    const buffer = await file.arrayBuffer();

    await saveLanguageFile({
      code,
      name: namePart.toUpperCase(),
      buffer,
      size: file.size,
    });

    await chrome.storage.local.set({ ocrLang: code });
    langMsg.textContent = `Successfully installed & activated language: ${code}`;
    renderLanguages();
  } catch (err) {
    langMsg.textContent = `Failed to import language: ${err.message}`;
  }
  langFileInput.value = "";
});

async function renderStorage() {
  const [items, tasks] = await Promise.all([getClipboardItems(), getTasks()]);
  storageSummary.textContent = `Currently storing ${items.length} clipboard clippings and ${tasks.length} tasks locally in IndexedDB. Zero data is transmitted externally.`;
}

btnBackupJson.addEventListener("click", async () => {
  const data = await exportAllLocalData();
  const jsonStr = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonStr], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `folio_backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});

btnResetData.addEventListener("click", async () => {
  if (confirm("Are you sure you want to permanently clear all local vault items and tasks?")) {
    await clearClipboardItems();
    renderStorage();
  }
});

renderShortcut();
renderWhitelist();
renderLanguages();
renderStorage();
