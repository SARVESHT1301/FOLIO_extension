(() => {
  const STYLE_ID = "folio-enable-copy-css";
  const BLOCKED_EVENTS = ["copy", "cut", "contextmenu", "selectstart", "mousedown"];

  let active = false;

  function isDomainWhitelisted(hostname, whitelist) {
    if (!hostname || !Array.isArray(whitelist)) return false;
    const h = hostname.toLowerCase();
    return whitelist.some((d) => h === d || h.endsWith("." + d));
  }

  function stopEventPropagation(e) {
    if (!active) return;
    // Do not interfere with normal interactive form inputs/buttons on mousedown
    if (e.type === "mousedown") {
      const tag = e.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON" || tag === "A") {
        return;
      }
    }
    e.stopImmediatePropagation();
  }

  let customShortcut = {
    altKey: true,
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    key: "t",
  };

  function updateCustomShortcut(cfg) {
    if (cfg?.customShortcut && typeof cfg.customShortcut === "object") {
      customShortcut = cfg.customShortcut;
    }
  }

  function handleCustomShortcutKeydown(e) {
    if (!active) return;
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      return;
    }

    const keyMatches = (e.key || "").toLowerCase() === (customShortcut.key || "").toLowerCase();
    const altMatches = Boolean(e.altKey) === Boolean(customShortcut.altKey);
    const shiftMatches = Boolean(e.shiftKey) === Boolean(customShortcut.shiftKey);
    const ctrlMatches = Boolean(e.ctrlKey) === Boolean(customShortcut.ctrlKey);
    const metaMatches = Boolean(e.metaKey) === Boolean(customShortcut.metaKey);

    if (keyMatches && altMatches && shiftMatches && ctrlMatches && metaMatches) {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ type: "TRIGGER_SHORTCUT_CAPTURE" });
    }
  }

  function getCopiedText(e) {
    const selText = window.getSelection()?.toString().trim();
    if (selText) return selText;

    const activeEl = document.activeElement;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" || activeEl.tagName === "TEXTAREA") &&
      typeof activeEl.selectionStart === "number" &&
      typeof activeEl.selectionEnd === "number"
    ) {
      const inputSel = activeEl.value.slice(activeEl.selectionStart, activeEl.selectionEnd).trim();
      if (inputSel) return inputSel;
    }

    const clipText = e?.clipboardData?.getData("text/plain")?.trim();
    return clipText || "";
  }

  function syncCopiedContent(e) {
    if (!active) return;
    if (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1") {
      return;
    }

    const text = getCopiedText(e);
    if (text) {
      chrome.runtime.sendMessage({
        type: "CLIPBOARD_SYNC",
        kind: "text",
        content: text,
        sourceUrl: window.location.href,
        sourceTitle: document.title,
        capture_method: "copy",
      });
    }

    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const fragment = sel.getRangeAt(0).cloneContents();
      const imgs = fragment.querySelectorAll ? fragment.querySelectorAll("img") : [];
      imgs.forEach((img) => {
        if (img.src) {
          chrome.runtime.sendMessage({
            type: "CLIPBOARD_SYNC",
            kind: "image",
            imageUrl: img.src,
            sourceUrl: window.location.href,
            sourceTitle: document.title,
            capture_method: "copy",
          });
        }
      });
    }
  }

  function applyStandardUnlock() {
    if (active) return;
    active = true;

    const injectCss = () => {
      if (document.getElementById(STYLE_ID)) return;
      const style = document.createElement("style");
      style.id = STYLE_ID;
      style.textContent = `
        *, *::before, *::after {
          -webkit-user-select: text !important;
          -moz-user-select: text !important;
          -ms-user-select: text !important;
          user-select: text !important;
        }
        body, p, span, div, article, section, main, pre, code {
          pointer-events: auto !important;
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    };

    if (document.head || document.documentElement) {
      injectCss();
    } else {
      document.addEventListener("DOMContentLoaded", injectCss, { once: true });
    }

    BLOCKED_EVENTS.forEach((ev) => {
      window.addEventListener(ev, stopEventPropagation, true);
    });
    document.addEventListener("copy", syncCopiedContent, true);
    document.addEventListener("cut", syncCopiedContent, true);
    window.addEventListener("keydown", handleCustomShortcutKeydown, true);
  }

  function removeStandardUnlock() {
    if (!active) return;
    active = false;
    document.getElementById(STYLE_ID)?.remove();
    BLOCKED_EVENTS.forEach((ev) => {
      window.removeEventListener(ev, stopEventPropagation, true);
    });
    document.removeEventListener("copy", syncCopiedContent, true);
    document.removeEventListener("cut", syncCopiedContent, true);
    window.removeEventListener("keydown", handleCustomShortcutKeydown, true);
  }

  function evaluateState() {
    chrome.storage.local.get(
      {
        globalEnabled: true,
        whitelist: [],
        customShortcut: { altKey: true, shiftKey: true, ctrlKey: false, metaKey: false, key: "t" },
      },
      (cfg) => {
        if (chrome.runtime.lastError) return;
        updateCustomShortcut(cfg);
        const whitelisted = isDomainWhitelisted(window.location.hostname, cfg.whitelist);
        if (cfg.globalEnabled && !whitelisted) {
          applyStandardUnlock();
        } else {
          removeStandardUnlock();
        }
      }
    );
  }

  evaluateState();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.customShortcut?.newValue) {
        customShortcut = changes.customShortcut.newValue;
      }
      if (changes.globalEnabled || changes.whitelist) {
        evaluateState();
      }
    }
  });
})();

