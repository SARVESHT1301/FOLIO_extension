const TOKEN_KEY = "folio_auth_token";
const USER_KEY = "folio_auth_user";

export function getStoredToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  try {
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
    else localStorage.removeItem(USER_KEY);
  } catch {
    // Ignore storage errors
  }
}

async function request(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  signup: (payload) => request("/api/auth/signup", { method: "POST", body: JSON.stringify(payload) }),
  login: (payload) => request("/api/auth/login", { method: "POST", body: JSON.stringify(payload) }),
  me: () => request("/api/auth/me"),

  getTasks: () => request("/api/tasks"),
  createTask: (payload) => request("/api/tasks", { method: "POST", body: JSON.stringify(payload) }),
  updateTask: (id, payload) =>
    request(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  deleteTask: (id) => request(`/api/tasks/${id}`, { method: "DELETE" }),

  getNotifications: () => request("/api/notifications"),
  markAllNotificationsRead: () => request("/api/notifications/read-all", { method: "POST" }),
  markNotificationRead: (id) => request(`/api/notifications/${id}/read`, { method: "PATCH" }),
  clearNotifications: () => request("/api/notifications", { method: "DELETE" }),

  getClipboard: () => request("/api/clipboard"),
  createClipboardItem: (payload) =>
    request("/api/clipboard", { method: "POST", body: JSON.stringify(payload) }),
  updateClipboardTags: (id, tags) =>
    request(`/api/clipboard/${id}/tags`, { method: "PATCH", body: JSON.stringify({ tags }) }),
  convertClipboardToTask: (id, payload) =>
    request(`/api/clipboard/${id}/convert-to-task`, {
      method: "POST",
      body: JSON.stringify(payload || {}),
    }),
  deleteClipboardItem: (id) => request(`/api/clipboard/${id}`, { method: "DELETE" }),
  clearClipboard: () => request("/api/clipboard", { method: "DELETE" }),
  downloadClipboard: async ({ type = "all", format = "zip", q = "", stripUrls = false } = {}) => {
    const token = getStoredToken();
    const params = new URLSearchParams();
    if (type) params.set("type", type);
    if (format) params.set("format", format);
    if (q) params.set("q", q);
    if (stripUrls) params.set("strip_urls", "true");

    const res = await fetch(`/api/clipboard/download?${params.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error("Failed to download clipboard files");
    const blob = await res.blob();
    const disposition = res.headers.get("Content-Disposition") || "";
    let filename = "";
    const match = /filename="?([^"]+)"?/.exec(disposition);
    if (match) filename = match[1];
    return { blob, filename };
  },
};

