import "dotenv/config";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import JSZip from "jszip";
import { db } from "./db.js";
import { hashPassword, requireAuth, signToken, verifyPassword } from "./auth.js";
import { sendDeadlineReminderEmail, sendLoginEmail, sendWelcomeEmail } from "./mailer.js";

const app = express();
const PORT = Number(process.env.PORT) || 3001;

const allowedOriginsEnv = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
  : [];

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (
    origin &&
    (origin.startsWith("http://localhost:") ||
      origin.startsWith("http://127.0.0.1:") ||
      origin.startsWith("chrome-extension://") ||
      origin.startsWith("moz-extension://") ||
      origin.endsWith(".onrender.com") ||
      allowedOriginsEnv.includes(origin))
  ) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
  }
  if (req.method === "OPTIONS") {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: "25mb" }));

const STATUS_LABELS = {
  todo: "Todo",
  progress: "In Progress",
  done: "Done",
};

/* ==========================================================================
   SSE REAL-TIME NOTIFICATION CLIENTS
   ========================================================================== */
const sseClients = new Map(); // userId -> Set<res>

function pushSseEvent(userId, eventName, payload) {
  const clients = sseClients.get(userId);
  if (!clients || clients.size === 0) return;
  const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    res.write(data);
  }
}

function createNotification({ userId, taskId = null, type, title, message }) {
  const notif = {
    id: crypto.randomUUID(),
    userId,
    taskId,
    type,
    title,
    message,
    read: false,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO notifications (id, user_id, task_id, type, title, message, read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
  ).run(notif.id, userId, taskId, type, title, message, notif.createdAt);

  pushSseEvent(userId, "notification", notif);
  return notif;
}

function mapTaskRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    status: row.status,
    dueAt: row.due_at,
    notified: Boolean(row.notified),
    reminderSent: Boolean(row.reminder_sent),
    source: row.source,
    sourceClipboardId: row.source_clipboard_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapNotificationRow(row) {
  return {
    id: row.id,
    userId: row.user_id,
    taskId: row.task_id,
    type: row.type,
    title: row.title,
    message: row.message,
    read: Boolean(row.read),
    createdAt: row.created_at,
  };
}

function mapClipboardRow(row) {
  let tags = [];
  try {
    tags = JSON.parse(row.tags || "[]");
    if (!Array.isArray(tags)) tags = [];
  } catch {
    tags = [];
  }

  return {
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    content: row.content,
    mimeType: row.mime_type,
    sourceUrl: row.source_url,
    sourceTitle: row.source_title,
    captureMethod: row.capture_method || "copy",
    contentHash: row.content_hash,
    tags,
    createdAt: row.created_at,
  };
}

/* ==========================================================================
   AUTH ROUTES
   ========================================================================== */
app.post("/api/auth/signup", async (req, res) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!name || !email || password.length < 6) {
    return res.status(400).json({
      error: "Name, valid email, and a password of at least 6 characters are required.",
    });
  }

  const existing = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  if (existing) {
    return res.status(409).json({ error: "An account with this email already exists." });
  }

  const user = {
    id: crypto.randomUUID(),
    name,
    email,
    createdAt: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO users (id, name, email, password_hash, created_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(user.id, user.name, user.email, hashPassword(password), user.createdAt);

  const token = signToken(user);
  const emailStatus = await sendWelcomeEmail({ to: user.email, name: user.name });
  return res.status(201).json({ token, user, emailStatus });
});

app.post("/api/auth/login", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  const row = db
    .prepare("SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?")
    .get(email);

  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: "Invalid email or password." });
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
  };
  const token = signToken(user);
  const emailStatus = await sendLoginEmail({
    to: user.email,
    name: user.name,
    ip: req.ip,
  });
  return res.json({ token, user, emailStatus });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  const row = db
    .prepare("SELECT id, name, email, created_at FROM users WHERE id = ?")
    .get(req.user.id);
  if (!row) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json({
    user: { id: row.id, name: row.name, email: row.email, createdAt: row.created_at },
  });
});

/* ==========================================================================
   TASK ROUTES
   ========================================================================== */
app.get("/api/tasks", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC")
    .all(req.user.id);
  return res.json({ tasks: rows.map(mapTaskRow) });
});

app.post("/api/tasks", requireAuth, (req, res) => {
  const title = String(req.body?.title || "").trim();
  const dueAt = req.body?.dueAt ? String(req.body.dueAt) : null;
  const source = req.body?.source === "selection" ? "selection" : "manual";

  if (!title) {
    return res.status(400).json({ error: "Task title is required." });
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO tasks (id, user_id, title, status, due_at, notified, source, created_at, updated_at)
     VALUES (?, ?, ?, 'todo', ?, 0, ?, ?, ?)`
  ).run(id, req.user.id, title, dueAt, source, now, now);

  const created = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  const mappedTask = mapTaskRow(created);
  pushSseEvent(req.user.id, "task_created", mappedTask);
  return res.status(201).json({ task: mappedTask });
});

app.patch("/api/tasks/:id", requireAuth, (req, res) => {
  const existing = db
    .prepare("SELECT * FROM tasks WHERE id = ? AND user_id = ?")
    .get(req.params.id, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: "Task not found." });
  }

  const nextTitle =
    req.body?.title !== undefined ? String(req.body.title).trim() : existing.title;
  if (!nextTitle) {
    return res.status(400).json({ error: "Task title cannot be empty." });
  }

  const validStatuses = new Set(["todo", "progress", "done"]);
  const nextStatus =
    req.body?.status && validStatuses.has(req.body.status)
      ? req.body.status
      : existing.status;

  const nextDueAt =
    req.body?.dueAt !== undefined ? (req.body.dueAt ? String(req.body.dueAt) : null) : existing.due_at;

  const resetNotified = req.body?.dueAt !== undefined && nextDueAt !== existing.due_at;
  const nextNotified = resetNotified ? 0 : existing.notified;
  const nextReminderSent = resetNotified ? 0 : existing.reminder_sent;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE tasks
     SET title = ?, status = ?, due_at = ?, notified = ?, reminder_sent = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(nextTitle, nextStatus, nextDueAt, nextNotified, nextReminderSent, now, existing.id, req.user.id);

  const updated = db.prepare("SELECT * FROM tasks WHERE id = ?").get(existing.id);

  if (nextStatus !== existing.status) {
    createNotification({
      userId: req.user.id,
      taskId: existing.id,
      type: "status_change",
      title: `Task moved to ${STATUS_LABELS[nextStatus]}`,
      message: `"${nextTitle}" changed from ${STATUS_LABELS[existing.status]} to ${STATUS_LABELS[nextStatus]}.`,
    });
  }

  return res.json({ task: mapTaskRow(updated) });
});

app.delete("/api/tasks/:id", requireAuth, (req, res) => {
  const result = db
    .prepare("DELETE FROM tasks WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.user.id);

  if (result.changes === 0) {
    return res.status(404).json({ error: "Task not found." });
  }
  return res.json({ ok: true });
});

/* ==========================================================================
   NOTIFICATION & SSE ROUTES
   ========================================================================== */
app.get("/api/notifications", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50")
    .all(req.user.id);
  return res.json({ notifications: rows.map(mapNotificationRow) });
});

app.post("/api/notifications/read-all", requireAuth, (req, res) => {
  db.prepare("UPDATE notifications SET read = 1 WHERE user_id = ? AND read = 0").run(req.user.id);
  return res.json({ ok: true });
});

app.patch("/api/notifications/:id/read", requireAuth, (req, res) => {
  db.prepare("UPDATE notifications SET read = 1 WHERE id = ? AND user_id = ?").run(
    req.params.id,
    req.user.id
  );
  return res.json({ ok: true });
});

app.delete("/api/notifications", requireAuth, (req, res) => {
  db.prepare("DELETE FROM notifications WHERE user_id = ?").run(req.user.id);
  return res.json({ ok: true });
});

/* ==========================================================================
   UNLIMITED CLIPBOARD VAULT ROUTES (TEXTS & IMAGES)
   ========================================================================== */
app.get("/api/clipboard", requireAuth, (req, res) => {
  const rows = db
    .prepare("SELECT * FROM clipboard_items WHERE user_id = ? ORDER BY created_at DESC")
    .all(req.user.id);
  return res.json({ items: rows.map(mapClipboardRow) });
});

app.post("/api/clipboard", requireAuth, (req, res) => {
  const kind = req.body?.kind === "image" ? "image" : "text";
  const content = String(req.body?.content || "");
  const mimeType = req.body?.mimeType ? String(req.body.mimeType) : kind === "text" ? "text/plain" : "image/png";
  const sourceUrl = req.body?.sourceUrl ? String(req.body.sourceUrl) : null;
  const sourceTitle = req.body?.sourceTitle ? String(req.body.sourceTitle) : null;
  const captureMethod = ["selection", "ocr", "copy"].includes(req.body?.captureMethod)
    ? req.body.captureMethod
    : "copy";
  const force = Boolean(req.body?.force);

  let rawTags = req.body?.tags;
  if (!Array.isArray(rawTags)) rawTags = [];
  const normalizedTags = rawTags
    .filter((t) => typeof t === "string")
    .map((t) => (t.startsWith("#") ? t.toLowerCase().trim() : `#${t.toLowerCase().trim()}`))
    .filter((t) => t.length > 1);

  if (!content.trim()) {
    return res.status(400).json({ error: "Clipboard content cannot be empty." });
  }

  // Compute SHA-256 hash
  const normalizedContent = kind === "text" ? content.trim().replace(/\r\n/g, "\n") : content.trim();
  const contentHash = crypto.createHash("sha256").update(normalizedContent).digest("hex");

  // Check for duplicate in user's vault
  const existing = db
    .prepare("SELECT * FROM clipboard_items WHERE user_id = ? AND content_hash = ?")
    .get(req.user.id, contentHash);

  if (existing && !force) {
    return res.status(200).json({
      duplicate: true,
      existingItem: mapClipboardRow(existing),
      message: "Item already exists in your Clipboard Vault.",
    });
  }

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const tagsJson = JSON.stringify(normalizedTags);

  db.prepare(
    `INSERT INTO clipboard_items (id, user_id, kind, content, mime_type, source_url, source_title, capture_method, content_hash, tags, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, req.user.id, kind, content, mimeType, sourceUrl, sourceTitle, captureMethod, contentHash, tagsJson, createdAt);

  const created = db.prepare("SELECT * FROM clipboard_items WHERE id = ?").get(id);
  const mapped = mapClipboardRow(created);
  const stealth = Boolean(req.body?.stealth);
  pushSseEvent(req.user.id, "clipboard_added", { ...mapped, stealth });
  return res.status(201).json({ item: mapped });
});

app.patch("/api/clipboard/:id/tags", requireAuth, (req, res) => {
  const existing = db
    .prepare("SELECT * FROM clipboard_items WHERE id = ? AND user_id = ?")
    .get(req.params.id, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: "Clipboard item not found." });
  }

  let rawTags = req.body?.tags;
  if (!Array.isArray(rawTags)) rawTags = [];
  const normalizedTags = rawTags
    .filter((t) => typeof t === "string")
    .map((t) => (t.startsWith("#") ? t.toLowerCase().trim() : `#${t.toLowerCase().trim()}`))
    .filter((t) => t.length > 1);

  const tagsJson = JSON.stringify(normalizedTags);
  db.prepare("UPDATE clipboard_items SET tags = ? WHERE id = ? AND user_id = ?").run(
    tagsJson,
    existing.id,
    req.user.id
  );

  const updated = db.prepare("SELECT * FROM clipboard_items WHERE id = ?").get(existing.id);
  return res.json({ item: mapClipboardRow(updated) });
});

app.post("/api/clipboard/:id/convert-to-task", requireAuth, (req, res) => {
  const existing = db
    .prepare("SELECT * FROM clipboard_items WHERE id = ? AND user_id = ?")
    .get(req.params.id, req.user.id);

  if (!existing) {
    return res.status(404).json({ error: "Clipboard item not found." });
  }

  const rawTitle = req.body?.title !== undefined ? String(req.body.title).trim() : existing.content.trim();
  const title = rawTitle || "Converted Task";
  const dueAt = req.body?.dueAt ? String(req.body.dueAt) : null;
  const taskId = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO tasks (id, user_id, title, status, due_at, notified, reminder_sent, source, source_clipboard_id, created_at, updated_at)
     VALUES (?, ?, ?, 'todo', ?, 0, 0, 'clipboard_convert', ?, ?, ?)`
  ).run(taskId, req.user.id, title, dueAt, existing.id, now, now);

  const createdTask = db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId);
  const mappedTask = mapTaskRow(createdTask);
  pushSseEvent(req.user.id, "task_created", mappedTask);
  return res.status(201).json({ task: mappedTask });
});

app.delete("/api/clipboard/:id", requireAuth, (req, res) => {
  const result = db
    .prepare("DELETE FROM clipboard_items WHERE id = ? AND user_id = ?")
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: "Clipboard item not found." });
  }
  return res.json({ ok: true });
});

app.delete("/api/clipboard", requireAuth, (req, res) => {
  db.prepare("DELETE FROM clipboard_items WHERE user_id = ?").run(req.user.id);
  return res.json({ ok: true });
});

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

app.get("/api/clipboard/download", requireAuth, async (req, res) => {
  const typeFilter = typeof req.query.type === "string" ? req.query.type : "all"; // 'all', 'text', 'image'
  const searchFilter = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  let query = "SELECT * FROM clipboard_items WHERE user_id = ?";
  const params = [req.user.id];

  if (typeFilter === "text") {
    query += " AND kind = 'text'";
  } else if (typeFilter === "image") {
    query += " AND kind = 'image'";
  }

  query += " ORDER BY created_at DESC";

  let rows = db.prepare(query).all(...params);

  if (searchFilter) {
    rows = rows.filter((row) => {
      const textMatch = row.kind === "text" && row.content.toLowerCase().includes(searchFilter);
      const urlMatch = row.source_url && row.source_url.toLowerCase().includes(searchFilter);
      const titleMatch = row.source_title && row.source_title.toLowerCase().includes(searchFilter);
      return textMatch || urlMatch || titleMatch;
    });
  }

  const stripUrls = req.query.strip_urls === "true";

  // If user requested strictly text and there is text content, return as a direct .txt file
  if (typeFilter === "text" && req.query.format === "txt") {
    const textLines = rows.map((r) => {
      const header = stripUrls
        ? `[${r.created_at}]${r.source_title ? ` ${r.source_title}` : ""}`
        : `[${r.created_at}]${r.source_title ? ` ${r.source_title}` : ""}${r.source_url ? ` (${r.source_url})` : ""}`;
      return `${header}\n${r.content}\n`;
    });
    const content = textLines.length ? textLines.join("\n----------------------------------------\n\n") : "No text items found.";
    const timeTag = formatTimestampTag();
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="folio_texts_${timeTag}.txt"`);
    return res.send(content);
  }

  // If user requested a single image or if only 1 image matched and direct format is requested
  if (typeFilter === "image" && rows.length === 1 && req.query.format === "raw") {
    const r = rows[0];
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(r.content);
    if (match) {
      const mime = match[1];
      const b64 = match[2];
      const ext = mime.split("/")[1]?.replace("jpeg", "jpg").replace("+xml", "") || "png";
      const timeTag = formatTimestampTag();
      res.setHeader("Content-Type", mime);
      res.setHeader("Content-Disposition", `attachment; filename="folio_image_${timeTag}.${ext}"`);
      return res.send(Buffer.from(b64, "base64"));
    }
  }

  const zip = new JSZip();
  const textEntries = [];
  const manifest = [];
  let imgIndex = 0;

  for (const row of rows) {
    manifest.push({
      id: row.id,
      kind: row.kind,
      mimeType: row.mime_type,
      sourceUrl: stripUrls ? undefined : row.source_url,
      sourceTitle: row.source_title,
      captureMethod: row.capture_method,
      createdAt: row.created_at,
      ...(row.kind === "text" ? { content: row.content } : {}),
    });

    if (row.kind === "text") {
      const header = stripUrls
        ? `[${row.created_at}]${row.source_title ? ` ${row.source_title}` : ""}`
        : `[${row.created_at}]${row.source_title ? ` ${row.source_title}` : ""}${row.source_url ? ` (${row.source_url})` : ""}`;
      textEntries.push(`${header}\n${row.content}\n`);
    } else if (row.kind === "image") {
      imgIndex += 1;
      const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(row.content);
      if (match) {
        const mime = match[1];
        const b64 = match[2];
        const ext = mime.split("/")[1]?.replace("jpeg", "jpg").replace("+xml", "") || "png";
        const rowTime = row.created_at ? formatTimestampTag(new Date(row.created_at)) : formatTimestampTag();
        const filename = `images/folio_image_${rowTime}_${String(imgIndex).padStart(3, "0")}.${ext}`;
        zip.file(filename, Buffer.from(b64, "base64"));
      }
    }
  }

  if (textEntries.length > 0 || typeFilter !== "image") {
    zip.file(
      "texts.txt",
      textEntries.length ? textEntries.join("\n----------------------------------------\n\n") : "No copied text items."
    );
  }
  zip.file("manifest.json", JSON.stringify(manifest, null, 2));

  const archiveBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const timeTag = formatTimestampTag();
  const label = typeFilter === "text" ? "texts" : typeFilter === "image" ? "images" : "clipboard";
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="folio_${label}_${timeTag}.zip"`);
  return res.send(archiveBuffer);
});

app.get("/api/events", requireAuth, (req, res) => {
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.write(`event: connected\ndata: {"ok":true}\n\n`);

  if (!sseClients.has(req.user.id)) {
    sseClients.set(req.user.id, new Set());
  }
  sseClients.get(req.user.id).add(res);

  const heartbeat = setInterval(() => {
    res.write(": ping\n\n");
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    const set = sseClients.get(req.user.id);
    if (set) {
      set.delete(res);
      if (set.size === 0) sseClients.delete(req.user.id);
    }
  });
});

/* ==========================================================================
   BACKGROUND DUE-TASK & PRE-DEADLINE EMAIL NOTIFIER (15 MIN BEFORE + AT DUE)
   ========================================================================== */
const REMINDER_LEAD_MS = 15 * 60 * 1000;

async function checkDueTasksInDb() {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const leadIso = new Date(nowMs + REMINDER_LEAD_MS).toISOString();

  // 1. Pre-deadline reminder (within 15 minutes before due_at)
  const upcomingRows = db
    .prepare(
      `SELECT t.id, t.user_id, t.title, t.due_at, u.email, u.name
       FROM tasks t
       JOIN users u ON u.id = t.user_id
       WHERE t.status != 'done'
         AND t.due_at IS NOT NULL
         AND t.reminder_sent = 0
         AND t.due_at > ?
         AND t.due_at <= ?`
    )
    .all(nowIso, leadIso);

  for (const row of upcomingRows) {
    db.prepare("UPDATE tasks SET reminder_sent = 1 WHERE id = ?").run(row.id);
    const minutesLeft = Math.max(
      1,
      Math.round((new Date(row.due_at).getTime() - nowMs) / 60000)
    );
    createNotification({
      userId: row.user_id,
      taskId: row.id,
      type: "task_reminder",
      title: `Deadline in ${minutesLeft}m`,
      message: `"${row.title}" is due in ${minutesLeft} minute${minutesLeft === 1 ? "" : "s"}.`,
    });
    await sendDeadlineReminderEmail({
      to: row.email,
      name: row.name,
      taskTitle: row.title,
      dueAt: row.due_at,
      minutesLeft,
    });
  }

  // 2. Exact due-time alert
  const dueRows = db
    .prepare(
      `SELECT t.id, t.user_id, t.title, t.due_at, t.reminder_sent, u.email, u.name
       FROM tasks t
       JOIN users u ON u.id = t.user_id
       WHERE t.status != 'done' AND t.due_at IS NOT NULL AND t.notified = 0 AND t.due_at <= ?`
    )
    .all(nowIso);

  for (const row of dueRows) {
    db.prepare("UPDATE tasks SET notified = 1, reminder_sent = 1 WHERE id = ?").run(row.id);
    createNotification({
      userId: row.user_id,
      taskId: row.id,
      type: "task_due",
      title: "Task due now",
      message: `"${row.title}" has reached its scheduled time.`,
    });
    pushSseEvent(row.user_id, "task_due", { taskId: row.id });
    if (!row.reminder_sent) {
      await sendDeadlineReminderEmail({
        to: row.email,
        name: row.name,
        taskTitle: row.title,
        dueAt: row.due_at,
        minutesLeft: 0,
      });
    }
  }
}

setInterval(() => {
  checkDueTasksInDb().catch((err) => console.error("Deadline checker error:", err));
}, 15000);

/* ==========================================================================
   STATIC DIST SERVING (FOR `npm start` PRODUCTION BUILD)
   ========================================================================== */
const distDir = path.resolve(process.cwd(), "dist");
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get("*", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    return res.sendFile(path.join(distDir, "index.html"));
  });
}

app.listen(PORT, () => {
  console.log(`Folio API server listening on http://localhost:${PORT}`);
});

