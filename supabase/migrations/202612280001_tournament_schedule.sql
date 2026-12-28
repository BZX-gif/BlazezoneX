-- Tournament schedule plan:
-- * reg_starts: registration start. A published tournament is hidden until
--   this time, then registration opens until deadline (registration end),
--   and match 1 starts at starts. Legacy rows keep 0 (visible immediately).
-- * match_count: planned number of matches (2-6). 0 = legacy/no planned cap.
-- * map_name: tournament map; matches.map_name may override it per match.
--   Allowed maps: Bermuda, Purgatory, Kalahari, Nexterra.
--
-- Backward-compatible: every added column has a default, so this migration
-- can run before (or after) the matching app build is deployed.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS reg_starts BIGINT NOT NULL DEFAULT 0;
ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS match_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE blazezonex.tournaments ADD COLUMN IF NOT EXISTS map_name TEXT NOT NULL DEFAULT '';
ALTER TABLE blazezonex.matches ADD COLUMN IF NOT EXISTS map_name TEXT NOT NULL DEFAULT '';

-- Ordering (reg_starts < deadline < starts) is enforced by the service layer;
-- no DB check on reg_starts so legacy/manual schedule rows stay loadable.
DO $$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='tournaments_match_count_plan') THEN
  ALTER TABLE blazezonex.tournaments ADD CONSTRAINT tournaments_match_count_plan CHECK(match_count = 0 OR match_count BETWEEN 2 AND 6);
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='tournaments_map_name_allowed') THEN
  ALTER TABLE blazezonex.tournaments ADD CONSTRAINT tournaments_map_name_allowed CHECK(map_name = '' OR map_name IN ('Bermuda','Purgatory','Kalahari','Nexterra'));
 END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_constraint WHERE conname='matches_map_name_allowed') THEN
  ALTER TABLE blazezonex.matches ADD CONSTRAINT matches_map_name_allowed CHECK(map_name = '' OR map_name IN ('Bermuda','Purgatory','Kalahari','Nexterra'));
 END IF;
END $$;

CREATE INDEX IF NOT EXISTS tournaments_schedule ON blazezonex.tournaments(status, reg_starts, deadline, starts);
