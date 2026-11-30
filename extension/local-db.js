/**
 * Folio Local Database Adapter (IndexedDB)
 * 100% Client-Side, Zero External Server Required.
 * Schema structured with user_id and sync_status for future Supabase sync.
 */

const DB_NAME = "folio_local_db";
const DB_VERSION = 1;

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;

      if (!db.objectStoreNames.contains("clipboard_items")) {
        const clipStore = db.createObjectStore("clipboard_items", { keyPath: "id" });
        clipStore.createIndex("content_hash", "content_hash", { unique: false });
        clipStore.createIndex("created_at", "created_at", { unique: false });
        clipStore.createIndex("kind", "kind", { unique: false });
      }

      if (!db.objectStoreNames.contains("tasks")) {
        const taskStore = db.createObjectStore("tasks", { keyPath: "id" });
        taskStore.createIndex("status", "status", { unique: false });
        taskStore.createIndex("due_at", "due_at", { unique: false });
        taskStore.createIndex("created_at", "created_at", { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function computeSha256(text) {
  try {
    const encoder = new TextEncoder();
    const data = encoder.encode(text.trim());
    const hashBuffer = await crypto.subtle.digest("SHA-256", data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    // Simple fallback hash if subtle crypto is unavailable
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      hash = (hash << 5) - hash + text.charCodeAt(i);
      hash |= 0;
    }
    return String(Math.abs(hash));
  }
}

/* ==========================================================================
   CLIPBOARD VAULT OPERATIONS
   ========================================================================== */

export async function addClipboardItem({
  kind = "text",
  content = "",
  mimeType,
  sourceUrl = "",
  sourceTitle = "",
  captureMethod = "copy",
  tags = [],
  force = false,
}) {
  if (!content || !content.trim()) return null;

  const db = await openDB();
  const normalized = kind === "text" ? content.trim().replace(/\r\n/g, "\n") : content.trim();
  const contentHash = await computeSha256(normalized);

  // Check for duplicate
  if (!force) {
    const existing = await new Promise((resolve) => {
      const tx = db.transaction("clipboard_items", "readonly");
      const store = tx.objectStore("clipboard_items");
      const index = store.index("content_hash");
      const req = index.get(contentHash);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });

    if (existing) {
      return { duplicate: true, existingItem: existing };
    }
  }

  const id = crypto.randomUUID ? crypto.randomUUID() : `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();

  const normalizedTags = Array.isArray(tags)
    ? tags
        .filter((t) => typeof t === "string")
        .map((t) => (t.startsWith("#") ? t.toLowerCase().trim() : `#${t.toLowerCase().trim()}`))
        .filter((t) => t.length > 1)
    : [];

  const item = {
    id,
    user_id: "local_user", // ready for future login / sync
    kind: kind === "image" ? "image" : "text",
    content,
    mime_type: mimeType || (kind === "text" ? "text/plain" : "image/png"),
    source_url: sourceUrl || null,
    source_title: sourceTitle || null,
    capture_method: ["selection", "ocr", "copy"].includes(captureMethod) ? captureMethod : "copy",
    content_hash: contentHash,
    tags: normalizedTags,
    created_at: now,
    sync_status: "local",
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction("clipboard_items", "readwrite");
    const store = tx.objectStore("clipboard_items");
    const req = store.put(item);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  return { item };
}

export async function getClipboardItems({ kind = "all", tag = "all", query = "" } = {}) {
  const db = await openDB();
  const all = await new Promise((resolve, reject) => {
    const tx = db.transaction("clipboard_items", "readonly");
    const store = tx.objectStore("clipboard_items");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });

  // Sort descending by created_at
  all.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const q = query.trim().toLowerCase();
  return all.filter((it) => {
    if (kind !== "all" && it.kind !== kind) return false;
    if (tag !== "all") {
      const itemTags = Array.isArray(it.tags) ? it.tags.map((t) => t.toLowerCase()) : [];
      if (!itemTags.includes(tag.toLowerCase())) return false;
    }
    if (q) {
      const hay = `${it.content || ""} ${it.source_title || ""} ${it.source_url || ""} ${(it.tags || []).join(" ")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export async function updateClipboardTags(id, tags) {
  const db = await openDB();
  const normalized = Array.isArray(tags)
    ? tags
        .filter((t) => typeof t === "string")
        .map((t) => (t.startsWith("#") ? t.toLowerCase().trim() : `#${t.toLowerCase().trim()}`))
        .filter((t) => t.length > 1)
    : [];

  return new Promise((resolve, reject) => {
    const tx = db.transaction("clipboard_items", "readwrite");
    const store = tx.objectStore("clipboard_items");
    const getReq = store.get(id);

    getReq.onsuccess = () => {
      const item = getReq.result;
      if (!item) {
        resolve(null);
        return;
      }
      item.tags = normalized;
      const putReq = store.put(item);
      putReq.onsuccess = () => resolve(item);
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteClipboardItem(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("clipboard_items", "readwrite");
    const store = tx.objectStore("clipboard_items");
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function clearClipboardItems() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("clipboard_items", "readwrite");
    const store = tx.objectStore("clipboard_items");
    const req = store.clear();
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

/* ==========================================================================
   TASK OPERATIONS
   ========================================================================== */

export async function createTask({
  title,
  dueAt = null,
  source = "manual",
  sourceClipboardId = null,
}) {
  const cleanTitle = (title || "").trim();
  if (!cleanTitle) return null;

  const db = await openDB();
  const id = crypto.randomUUID ? crypto.randomUUID() : `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const now = new Date().toISOString();

  const task = {
    id,
    user_id: "local_user",
    title: cleanTitle,
    status: "todo",
    due_at: dueAt || null,
    notified: 0,
    source,
    source_clipboard_id: sourceClipboardId || null,
    created_at: now,
    updated_at: now,
    sync_status: "local",
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction("tasks", "readwrite");
    const store = tx.objectStore("tasks");
    const req = store.put(task);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });

  return task;
}

export async function getTasks({ status = "all", query = "" } = {}) {
  const db = await openDB();
  const all = await new Promise((resolve, reject) => {
    const tx = db.transaction("tasks", "readonly");
    const store = tx.objectStore("tasks");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });

  all.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

  const q = query.trim().toLowerCase();
  return all.filter((t) => {
    if (status !== "all" && t.status !== status) return false;
    if (q && !t.title.toLowerCase().includes(q)) return false;
    return true;
  });
}

export async function updateTask(id, updates = {}) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tasks", "readwrite");
    const store = tx.objectStore("tasks");
    const getReq = store.get(id);

    getReq.onsuccess = () => {
      const task = getReq.result;
      if (!task) {
        resolve(null);
        return;
      }
      Object.assign(task, updates, { updated_at: new Date().toISOString() });
      const putReq = store.put(task);
      putReq.onsuccess = () => resolve(task);
      putReq.onerror = () => reject(putReq.error);
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

export async function deleteTask(id) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tasks", "readwrite");
    const store = tx.objectStore("tasks");
    const req = store.delete(id);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

export async function checkDueTasks() {
  const db = await openDB();
  const now = new Date();

  const all = await new Promise((resolve) => {
    const tx = db.transaction("tasks", "readonly");
    const store = tx.objectStore("tasks");
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });

  const dueTasks = [];
  for (const t of all) {
    if (t.status !== "done" && t.due_at && !t.notified) {
      const dueDate = new Date(t.due_at);
      if (dueDate <= now) {
        dueTasks.push(t);
        await updateTask(t.id, { notified: 1 });
      }
    }
  }

  return dueTasks;
}

export async function exportAllLocalData() {
  const db = await openDB();
  const [items, tasks] = await Promise.all([
    new Promise((res) => {
      const tx = db.transaction("clipboard_items", "readonly");
      const req = tx.objectStore("clipboard_items").getAll();
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => res([]);
    }),
    new Promise((res) => {
      const tx = db.transaction("tasks", "readonly");
      const req = tx.objectStore("tasks").getAll();
      req.onsuccess = () => res(req.result || []);
      req.onerror = () => res([]);
    }),
  ]);

  return {
    version: "2.0.0",
    exported_at: new Date().toISOString(),
    clipboard_items: items,
    tasks,
  };
}
