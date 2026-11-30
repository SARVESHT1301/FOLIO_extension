import { getApiBaseUrl } from "./config.js";

const globalToggle = document.getElementById("global-toggle");
const stealthToggle = document.getElementById("stealth-toggle");
const modePill = document.getElementById("mode-pill");
const siteDomainEl = document.getElementById("site-domain");
const forceWarning = document.getElementById("force-warning");
const btnForce = document.getElementById("btn-force-mode");
const btnRevertStandard = document.getElementById("btn-revert-standard");
const btnWhitelist = document.getElementById("btn-whitelist");
const btnCaptureSelection = document.getElementById("btn-capture-selection");
const btnOcr = document.getElementById("btn-ocr");
const btnSettings = document.getElementById("btn-settings");

const loginForm = document.getElementById("login-form");
const signedInView = document.getElementById("signed-in-view");
const msgEl = document.getElementById("msg");

let activeTab = null;
let currentHost = "";
let isRestrictedPage = false;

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
      siteDomainEl.textContent = `Site: ${currentHost}`;
    } else {
      isRestrictedPage = true;
      siteDomainEl.textContent = `Restricted page (${url.protocol.replace(":", "")})`;
    }
  } catch {
    isRestrictedPage = true;
    siteDomainEl.textContent = "Restricted browser page";
  }

  await refreshState();
}

async function refreshState() {
  const {
    globalEnabled = true,
    stealthMode = false,
    whitelist = [],
    folioToken = null,
    forceTabs = {},
  } = await chrome.storage.local.get(["globalEnabled", "stealthMode", "whitelist", "folioToken", "forceTabs"]);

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
    modePill.textContent = "Restricted Page";
    modePill.className = "status-pill muted";
    btnForce.disabled = true;
    btnForce.style.display = "block";
    btnRevertStandard.style.display = "none";
    forceWarning.style.display = "none";
    btnWhitelist.disabled = true;
    btnOcr.disabled = true;
    if (btnCaptureSelection) btnCaptureSelection.disabled = true;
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
    btnWhitelist.textContent = whitelisted
      ? `Enable on ${currentHost}`
      : `Disable on ${currentHost}`;
  }

  if (folioToken) {
    loginForm.style.display = "none";
    signedInView.style.display = "block";
  } else {
    loginForm.style.display = "block";
    signedInView.style.display = "none";
  }
}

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
    } else {
      msgEl.textContent = "Could not activate Force Mode on this page.";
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

if (btnCaptureSelection) {
  btnCaptureSelection.addEventListener("click", () => {
    if (!activeTab?.id) return;
    chrome.runtime.sendMessage({ type: "TRIGGER_SHORTCUT_CAPTURE" }, () => {
      window.close();
    });
  });
}

btnOcr.addEventListener("click", () => {
  if (!activeTab?.id) return;
  chrome.runtime.sendMessage({ type: "START_OCR_REGION", tabId: activeTab.id }, () => {
    window.close();
  });
});

btnSettings.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  msgEl.textContent = "";
  msgEl.style.color = "#5c5952";
  const email = document.getElementById("email").value.trim();
  const password = document.getElementById("password").value;

  try {
    const apiBase = await getApiBaseUrl();
    const res = await fetch(`${apiBase}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Sign-in failed");

    await chrome.storage.local.set({ folioToken: data.token });
    msgEl.textContent = "Connected!";
    await refreshState();
  } catch (err) {
    msgEl.style.color = "#b91c1c";
    msgEl.textContent = err.message;
  }
});

document.getElementById("open-app").addEventListener("click", async () => {
  const apiBase = await getApiBaseUrl();
  const webAppUrl = apiBase.includes("3001") ? "http://localhost:5173" : apiBase;
  chrome.tabs.create({ url: webAppUrl });
});

document.getElementById("sign-out").addEventListener("click", async () => {
  await chrome.storage.local.remove("folioToken");
  await refreshState();
});

init();
