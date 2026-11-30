(() => {
  if (document.getElementById("folio-ocr-overlay")) return;

  const overlay = document.createElement("div");
  overlay.id = "folio-ocr-overlay";
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "2147483647",
    background: "rgba(23, 22, 20, 0.28)",
    cursor: "crosshair",
    userSelect: "none",
  });

  const hint = document.createElement("div");
  hint.textContent = "Drag a box over text/image to extract via OCR → Folio Task (Esc to cancel)";
  Object.assign(hint.style, {
    position: "fixed",
    top: "16px",
    left: "50%",
    transform: "translateX(-50%)",
    padding: "8px 14px",
    borderRadius: "999px",
    background: "#171614",
    color: "#ffffff",
    fontFamily: "Inter, system-ui, sans-serif",
    fontSize: "12px",
    fontWeight: "500",
    boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
    pointerEvents: "none",
  });

  const box = document.createElement("div");
  Object.assign(box.style, {
    position: "fixed",
    border: "2px solid #24478f",
    background: "rgba(36, 71, 143, 0.14)",
    display: "none",
    pointerEvents: "none",
  });

  overlay.append(hint, box);
  document.documentElement.appendChild(overlay);

  let startX = 0;
  let startY = 0;
  let dragging = false;

  function cleanup() {
    window.removeEventListener("keydown", onKeyDown, true);
    overlay.remove();
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      e.preventDefault();
      cleanup();
    }
  }
  window.addEventListener("keydown", onKeyDown, true);

  overlay.addEventListener("mousedown", (e) => {
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    box.style.display = "block";
    box.style.left = `${startX}px`;
    box.style.top = `${startY}px`;
    box.style.width = "0px";
    box.style.height = "0px";
  });

  overlay.addEventListener("mousemove", (e) => {
    if (!dragging) return;
    const x = Math.min(startX, e.clientX);
    const y = Math.min(startY, e.clientY);
    const w = Math.abs(e.clientX - startX);
    const h = Math.abs(e.clientY - startY);
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
    box.style.width = `${w}px`;
    box.style.height = `${h}px`;
  });

  overlay.addEventListener("mouseup", (e) => {
    if (!dragging) return;
    dragging = false;
    const rect = {
      x: Math.min(startX, e.clientX),
      y: Math.min(startY, e.clientY),
      width: Math.abs(e.clientX - startX),
      height: Math.abs(e.clientY - startY),
      dpr: window.devicePixelRatio || 1,
    };
    cleanup();
    if (rect.width > 8 && rect.height > 8) {
      requestAnimationFrame(() => {
        chrome.runtime.sendMessage({ type: "OCR_REGION_SELECTED", rect });
      });
    }
  });
})();

