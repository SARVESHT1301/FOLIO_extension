/**
 * Folio Local-First Configuration
 * Operating 100% locally in browser storage.
 * Schema prepared for future Supabase / cloud synchronization.
 */

export const FOLIO_CONFIG = {
  mode: "local-first",
  version: "2.0.0",
  defaultUserId: "local_user",
  syncEnabled: false, // Flag ready for future Supabase sync
};

export default FOLIO_CONFIG;
