export const DEFAULT_API_BASE = "http://localhost:3001";

export async function getApiBaseUrl() {
  if (typeof chrome !== "undefined" && chrome?.storage?.local) {
    const data = await chrome.storage.local.get({ apiBaseUrl: DEFAULT_API_BASE });
    return (data.apiBaseUrl || DEFAULT_API_BASE).replace(/\/+$/, "");
  }
  return DEFAULT_API_BASE;
}

export async function setApiBaseUrl(url) {
  const clean = (url || DEFAULT_API_BASE).trim().replace(/\/+$/, "");
  if (typeof chrome !== "undefined" && chrome?.storage?.local) {
    await chrome.storage.local.set({ apiBaseUrl: clean });
  }
  return clean;
}
