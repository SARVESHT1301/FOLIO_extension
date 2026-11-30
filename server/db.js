import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dataDir = path.resolve(process.cwd(), "data");
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, "folio.db");
export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    due_at TEXT,
    notified INTEGER NOT NULL DEFAULT 0,
    reminder_sent INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'manual',
    source_clipboard_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_tasks_user ON tasks(user_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    task_id TEXT,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS clipboard_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    content TEXT NOT NULL,
    mime_type TEXT,
    source_url TEXT,
    source_title TEXT,
    capture_method TEXT DEFAULT 'copy',
    content_hash TEXT,
    tags TEXT DEFAULT '[]',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_clipboard_user ON clipboard_items(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_clipboard_user_hash ON clipboard_items(user_id, content_hash);
`);

// Safe migrations for existing databases
const taskCols = db.prepare("PRAGMA table_info(tasks)").all();
if (!taskCols.some((c) => c.name === "reminder_sent")) {
  db.exec("ALTER TABLE tasks ADD COLUMN reminder_sent INTEGER NOT NULL DEFAULT 0;");
}
if (!taskCols.some((c) => c.name === "source_clipboard_id")) {
  db.exec("ALTER TABLE tasks ADD COLUMN source_clipboard_id TEXT;");
}

const clipCols = db.prepare("PRAGMA table_info(clipboard_items)").all();
if (!clipCols.some((c) => c.name === "capture_method")) {
  db.exec("ALTER TABLE clipboard_items ADD COLUMN capture_method TEXT DEFAULT 'copy';");
}
if (!clipCols.some((c) => c.name === "content_hash")) {
  db.exec("ALTER TABLE clipboard_items ADD COLUMN content_hash TEXT;");
}
if (!clipCols.some((c) => c.name === "tags")) {
  db.exec("ALTER TABLE clipboard_items ADD COLUMN tags TEXT DEFAULT '[]';");
}
db.exec("CREATE INDEX IF NOT EXISTS idx_clipboard_user_hash ON clipboard_items(user_id, content_hash);");

