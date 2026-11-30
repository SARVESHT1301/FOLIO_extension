import { listCustomLanguages } from "./lang-db.js";
import { getApiBaseUrl } from "./config.js";

const statusEl = document.getElementById("ocr-status");
const canvas = document.getElementById("crop-canvas");
const textEl = document.getElementById("ocr-text");
const btnSaveVault = document.getElementById("btn-save-vault");
const btnAddTask = document.getElementById("btn-add-task");
const btnCopy = document.getElementById("btn-copy");

async function runOcr() {
  const { pendingOcr, ocrLang = "eng" } = await chrome.storage.local.get(["pendingOcr", "ocrLang"]);
  if (!pendingOcr?.dataUrl || !pendingOcr?.rect) {
    statusEl.textContent = "No captured region found.";
    return;
  }

  const img = new Image();
  img.src = pendingOcr.dataUrl;
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
  });

  const { x, y, width, height, dpr = 1 } = pendingOcr.rect;
  const sx = Math.max(0, Math.round(x * dpr));
  const sy = Math.max(0, Math.round(y * dpr));
  const sw = Math.max(1, Math.round(width * dpr));
  const sh = Math.max(1, Math.round(height * dpr));

  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

  statusEl.textContent = `Running local OCR (${ocrLang})…`;

  try {
    const customLangs = await listCustomLanguages();
    const customMatch = customLangs.find((l) => l.code === ocrLang);

    const workerOptions = {
      workerPath: chrome.runtime.getURL("vendor/tesseract/worker.min.js"),
      corePath: chrome.runtime.getURL("vendor/tesseract/tesseract-core-lstm.wasm.js"),
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === "recognizing text") {
          statusEl.textContent = `Recognizing text… ${Math.round((m.progress || 0) * 100)}%`;
        }
      },
    };

    if (customMatch) {
      const blobUrl = URL.createObjectURL(new Blob([customMatch.buffer]));
      workerOptions.langPath = blobUrl;
    }

    const worker = await window.Tesseract.createWorker(ocrLang, 1, workerOptions);
    const { data } = await worker.recognize(canvas);
    await worker.terminate();

    const cleaned = (data?.text || "").trim().replace(/\s+/g, " ");
    textEl.value = cleaned;
    statusEl.textContent = cleaned
      ? "OCR complete. Review or edit text below:"
      : "No readable text detected in this region.";
    if (btnSaveVault) btnSaveVault.disabled = !cleaned;
    if (btnAddTask) btnAddTask.disabled = !cleaned;
    if (btnCopy) btnCopy.disabled = !cleaned;
  } catch (err) {
    statusEl.textContent = `OCR error: ${err.message}`;
  }
}

textEl.addEventListener("input", () => {
  const hasText = Boolean(textEl.value.trim());
  if (btnSaveVault) btnSaveVault.disabled = !hasText;
  if (btnAddTask) btnAddTask.disabled = !hasText;
  if (btnCopy) btnCopy.disabled = !hasText;
});

btnCopy.addEventListener("click", async () => {
  await navigator.clipboard.writeText(textEl.value.trim());
  statusEl.textContent = "Copied to clipboard!";
});

if (btnSaveVault) {
  btnSaveVault.addEventListener("click", async () => {
    const content = textEl.value.trim();
    if (!content) return;
    const { folioToken, stealthMode = false } = await chrome.storage.local.get(["folioToken", "stealthMode"]);
    if (!folioToken) {
      statusEl.textContent = "Sign in to Folio first via the extension popup.";
      return;
    }

    try {
      const apiBase = await getApiBaseUrl();
      const res = await fetch(`${apiBase}/api/clipboard`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${folioToken}`,
        },
        body: JSON.stringify({
          kind: "text",
          content,
          captureMethod: "ocr",
          stealth: stealthMode,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      statusEl.textContent = "Saved to Folio Clipboard Vault!";
      setTimeout(() => window.close(), 700);
    } catch (err) {
      statusEl.textContent = `Failed to save: ${err.message}`;
    }
  });
}

btnAddTask.addEventListener("click", async () => {
  const title = textEl.value.trim();
  if (!title) return;
  const { folioToken } = await chrome.storage.local.get("folioToken");
  if (!folioToken) {
    statusEl.textContent = "Sign in to Folio first via the extension popup.";
    return;
  }

  try {
    const apiBase = await getApiBaseUrl();
    const res = await fetch(`${apiBase}/api/tasks`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${folioToken}`,
      },
      body: JSON.stringify({ title, source: "selection" }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    statusEl.textContent = "Added as Folio Todo task!";
    setTimeout(() => window.close(), 700);
  } catch (err) {
    statusEl.textContent = `Failed to add task: ${err.message}`;
  }
});

runOcr();
