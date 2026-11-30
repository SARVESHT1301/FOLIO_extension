import { getApiBaseUrl } from "./config.js";

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(
    {
      globalEnabled: true,
      stealthMode: false,
      whitelist: [],
      ocrLang: "eng",
      customShortcut: { altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, key: "t" },
      apiBaseUrl: "http://localhost:3001",
    },
    (cfg) => {
      chrome.storage.local.set(cfg);
    }
  );

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "folio-save-text-clipboard",
      title: "Save Selection to Folio Clipboard",
      contexts: ["selection"],
    });
    chrome.contextMenus.create({
      id: "folio-save-image-clipboard",
      title: "Copy Image to Folio Clipboard",
      contexts: ["image"],
    });
    chrome.contextMenus.create({
      id: "folio-ocr-region",
      title: "OCR Region → Folio Task (Alt+Shift+O)",
      contexts: ["page", "image"],
    });
  });
});

function notify(title, message) {
  chrome.storage.local.get({ stealthMode: false }, (cfg) => {
    if (cfg.stealthMode) return;
    chrome.notifications.create({
      type: "basic",
      iconUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      title,
      message,
    });
  });
}

async function getSelectionPayloadFromTab(tabId) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      const sel = window.getSelection();
      const text = sel?.toString().trim().replace(/\s+/g, " ") || "";
      const images = [];
      if (sel && sel.rangeCount > 0) {
        const fragment = sel.getRangeAt(0).cloneContents();
        const imgEls = fragment.querySelectorAll ? fragment.querySelectorAll("img") : [];
        imgEls.forEach((img) => {
          if (img.src) images.push(img.src);
        });
      }
      return {
        text,
        images,
        sourceUrl: window.location.href,
        sourceTitle: document.title,
      };
    },
  });
  return results?.[0]?.result || { text: "", images: [], sourceUrl: "", sourceTitle: "" };
}

function isDomainWhitelisted(urlStr, whitelist) {
  try {
    const host = new URL(urlStr).hostname.toLowerCase();
    return Array.isArray(whitelist) && whitelist.some((d) => host === d || host.endsWith("." + d));
  } catch {
    return false;
  }
}

async function handleAltShiftTToClipboard(tab) {
  if (!tab?.id) return;
  const { globalEnabled = true, whitelist = [], folioToken } = await chrome.storage.local.get([
    "globalEnabled",
    "whitelist",
    "folioToken",
  ]);

  if (!globalEnabled || isDomainWhitelisted(tab.url, whitelist)) {
    notify("Folio Extension Paused", "Enable the extension or remove this site from the whitelist.");
    return;
  }

  if (!folioToken) {
    notify(
      "Folio Sign-In Required",
      "Click the Folio extension icon to sign in."
    );
    return;
  }

  try {
    const { text, images, sourceUrl, sourceTitle } = await getSelectionPayloadFromTab(tab.id);
    if (!text && images.length === 0) {
      notify("Nothing Selected", "Highlight text or images on the page, then press your capture shortcut.");
      return;
    }

    let savedCount = 0;
    if (text) {
      const ok = await saveToFolioClipboard({
        kind: "text",
        content: text,
        sourceUrl,
        sourceTitle,
        captureMethod: "selection",
      });
      if (ok) savedCount++;
    }

    for (const imgUrl of images) {
      try {
        const ok = await saveToFolioClipboard({
          kind: "image",
          imageUrl: imgUrl,
          sourceUrl,
          sourceTitle,
          captureMethod: "selection",
        });
        if (ok) savedCount++;
      } catch {
        // Skip unreadable cross-origin image
      }
    }

    if (savedCount === 0) {
      notify("Folio Capture Failed", "Ensure your Folio server is running and accessible.");
    }
  } catch {
    notify("Cannot Read Page", "Browser restricts extensions on internal chrome:// or about: pages.");
  }
}

async function startOcrRegionOnTab(tabId) {
  if (!tabId) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["ocr-overlay.js"],
    });
  } catch {
    notify("OCR Unavailable", "Cannot run OCR overlay on restricted browser pages.");
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (command === "capture-selection") {
    await handleAltShiftTToClipboard(tab);
  } else if (command === "ocr-region") {
    await startOcrRegionOnTab(tab?.id);
  }
});

async function blobToDataUrl(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${blob.type || "image/png"};base64,${btoa(binary)}`;
}

async function saveToFolioClipboard({
  kind,
  content,
  imageUrl,
  mimeType,
  sourceUrl,
  sourceTitle,
  captureMethod = "selection",
  capture_method,
  stealth,
}) {
  const { folioToken, stealthMode = false } = await chrome.storage.local.get(["folioToken", "stealthMode"]);
  if (!folioToken) return false;

  let finalContent = content;
  let finalMime = mimeType || (kind === "text" ? "text/plain" : "image/png");

  if (kind === "image" && !finalContent && imageUrl) {
    if (imageUrl.startsWith("data:image/")) {
      finalContent = imageUrl;
      const m = /^data:(image\/[a-zA-Z0-9.+-]+);/.exec(imageUrl);
      if (m) finalMime = m[1];
    } else {
      const imgRes = await fetch(imageUrl);
      if (!imgRes.ok) throw new Error("Could not fetch image");
      const blob = await imgRes.blob();
      finalMime = blob.type || "image/png";
      finalContent = await blobToDataUrl(blob);
    }
  }

  if (!finalContent) return false;

  const apiBase = await getApiBaseUrl();
  const res = await fetch(`${apiBase}/api/clipboard`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${folioToken}`,
    },
    body: JSON.stringify({
      kind,
      content: finalContent,
      mimeType: finalMime,
      sourceUrl,
      sourceTitle,
      captureMethod: capture_method || captureMethod || "selection",
      stealth: stealth !== undefined ? stealth : stealthMode,
    }),
  });
  return res.ok;
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "folio-save-text-clipboard" && info.selectionText) {
    try {
      const ok = await saveToFolioClipboard({
        kind: "text",
        content: info.selectionText.trim(),
        sourceUrl: tab?.url || info.pageUrl,
        sourceTitle: tab?.title || "",
        captureMethod: "selection",
      });
      if (!ok) notify("Folio Sign-In Required", "Sign in to Folio to save clipboard items.");
    } catch {
      notify("Clipboard Save Failed", "Ensure Folio server is running.");
    }
  } else if (info.menuItemId === "folio-ocr-region") {
    await startOcrRegionOnTab(tab?.id);
  } else if (info.menuItemId === "folio-save-image-clipboard" && info.srcUrl) {
    try {
      const ok = await saveToFolioClipboard({
        kind: "image",
        imageUrl: info.srcUrl,
        sourceUrl: tab?.url || info.pageUrl,
        sourceTitle: tab?.title || "",
        captureMethod: "selection",
      });
      if (!ok) notify("Folio Sign-In Required", "Sign in to Folio to save clipboard items.");
    } catch {
      notify("Image Capture Failed", "Could not read this image.");
    }
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "CLIPBOARD_SYNC") {
    saveToFolioClipboard({
      ...msg,
      captureMethod: msg.capture_method || msg.captureMethod || "copy",
    })
      .then((ok) => sendResponse({ ok }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg?.type === "TRIGGER_SHORTCUT_CAPTURE" && sender?.tab) {
    handleAltShiftTToClipboard(sender.tab)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg?.type === "ACTIVATE_FORCE_MODE" && msg.tabId) {
    chrome.scripting
      .executeScript({
        target: { tabId: msg.tabId, allFrames: true },
        files: ["force-mode.js"],
        world: "MAIN",
      })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }

  if (msg?.type === "START_OCR_REGION" && msg.tabId) {
    startOcrRegionOnTab(msg.tabId).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg?.type === "OCR_REGION_SELECTED" && msg.rect) {
    chrome.tabs.captureVisibleTab(null, { format: "png" }, async (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        notify("OCR Capture Failed", "Could not capture visible tab.");
        return;
      }
      await chrome.storage.local.set({
        pendingOcr: { dataUrl, rect: msg.rect, createdAt: Date.now() },
      });
      chrome.windows.create({
        url: chrome.runtime.getURL("ocr.html"),
        type: "popup",
        width: 520,
        height: 600,
      });
    });
    return false;
  }

  return false;
});
