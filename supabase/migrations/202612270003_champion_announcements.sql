-- Champion announcements on the existing announcements feed:
-- * kind='champion' rows carry the crowned names in winners (newline-joined:
--   one name for Solo, four for a Squad) so Victor presents them by name in
--   his broadcast. No new table, no new storage class — the same pruned
--   announcements table (newest 25) serves both, keeping Supabase costs at
--   zero extra.
--
-- Backward-compatible: additive columns only, safe to run before the app build.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.announcements ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'announce';
ALTER TABLE blazezonex.announcements ADD COLUMN IF NOT EXISTS winners TEXT NOT NULL DEFAULT '';
