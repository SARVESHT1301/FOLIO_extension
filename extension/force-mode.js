(() => {
  if (window.__folioForceModeActive) return;
  window.__folioForceModeActive = true;

  const PROTECTED_EVENTS = new Set([
    "copy",
    "cut",
    "contextmenu",
    "selectstart",
    "dragstart",
  ]);

  const origAdd = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function (type, listener, options) {
    if (typeof type === "string" && PROTECTED_EVENTS.has(type.toLowerCase())) {
      return;
    }
    return origAdd.call(this, type, listener, options);
  };

  // Strip inline blocking handlers
  const attrs = ["oncopy", "oncut", "oncontextmenu", "onselectstart", "ondragstart"];
  const stripInline = (root) => {
    if (!root || !root.querySelectorAll) return;
    attrs.forEach((attr) => {
      if (root.hasAttribute && root.hasAttribute(attr)) root.removeAttribute(attr);
      root.querySelectorAll(`[${attr}]`).forEach((el) => {
        el.removeAttribute(attr);
        el[attr] = null;
      });
    });
  };

  stripInline(document.documentElement);
})();

