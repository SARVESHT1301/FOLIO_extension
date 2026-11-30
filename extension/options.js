import { deleteCustomLanguage, listCustomLanguages, saveLanguageFile } from "./lang-db.js";
import { DEFAULT_API_BASE, getApiBaseUrl, setApiBaseUrl } from "./config.js";

const apiUrlInput = document.getElementById("api-url-input");
const btnSaveApiUrl = document.getElementById("btn-save-api-url");
const btnResetApiUrl = document.getElementById("btn-reset-api-url");
const apiUrlMsg = document.getElementById("api-url-msg");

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

async function renderApiUrl() {
  const current = await getApiBaseUrl();
  apiUrlInput.value = current;
}

btnSaveApiUrl.addEventListener("click", async () => {
  const raw = apiUrlInput.value.trim();
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("URL must begin with http:// or https://");
    }
    await setApiBaseUrl(raw);
    apiUrlMsg.style.color = "#15803d";
    apiUrlMsg.textContent = `✓ API endpoint updated to ${raw}`;
  } catch (err) {
    apiUrlMsg.style.color = "#b91c1c";
    apiUrlMsg.textContent = `Invalid URL: ${err.message}`;
  }
});

btnResetApiUrl.addEventListener("click", async () => {
  await setApiBaseUrl(DEFAULT_API_BASE);
  apiUrlInput.value = DEFAULT_API_BASE;
  apiUrlMsg.style.color = "#15803d";
  apiUrlMsg.textContent = `✓ Reset API endpoint to default (${DEFAULT_API_BASE})`;
});

async function renderShortcut() {
  const { customShortcut = DEFAULT_SHORTCUT } = await chrome.storage.local.get("customShortcut");
  shortcutInput.value = formatShortcut(customShortcut);
}

shortcutInput.addEventListener("keydown", async (e) => {
  e.preventDefault();
  e.stopPropagation();

  if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
    return;
  }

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
    if (val.includes("://")) {
      val = new URL(val).hostname.toLowerCase();
    }
  } catch {
    // Keep raw string if parsing fails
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
    li.textContent = "No custom language models installed yet.";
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

renderApiUrl();
renderShortcut();
renderWhitelist();
renderLanguages();
