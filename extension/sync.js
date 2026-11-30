// Syncs Folio JWT token from the open Folio web app into extension storage
function syncToken() {
  try {
    const token = window.localStorage.getItem("folio_auth_token");
    if (token) {
      chrome.storage.local.set({ folioToken: token });
    } else {
      chrome.storage.local.remove("folioToken");
    }
  } catch {
    // Ignore storage errors
  }
}

syncToken();
window.addEventListener("storage", syncToken);
setInterval(syncToken, 3000);

