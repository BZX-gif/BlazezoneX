-- Per-match map plan:
-- * match_count now allows 1 planned match (1-6; 0 = legacy/no planned cap).
-- * match_maps: JSON array with one map per planned match, aligned with the
--   match numbers, e.g. '["Bermuda","Kalahari","Purgatory"]' for a 3-match
--   tournament (Match 1 Bermuda, Match 2 Kalahari, Match 3 Purgatory).
--   '' = legacy row without a per-match plan (the single map_name applies).
--   Entry-level map validation happens in the service layer; the DB only
--   requires the stored value to be a JSON-array-shaped string.
--
-- Backward-compatible: the added column has a default, so this migration
-- can run before (or after) the matching app build is deployed.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS match_maps TEXT NOT NULL DEFAULT '';

DO $$
BEGIN
 ALTER TABLE blazezonex.tournaments DROP CONSTRAINT IF EXISTS tournaments_match_count_plan;
 ALTER TABLE blazezonex.tournaments ADD CONSTRAINT tournaments_match_count_plan CHECK(match_count = 0 OR match_count BETWEEN 1 AND 6);
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='tournaments_match_maps_json') THEN
  ALTER TABLE blazezonex.tournaments ADD CONSTRAINT tournaments_match_maps_json CHECK(match_maps = '' OR match_maps ~ '^\[.*\]$');
 END IF;
END $$;
