-- Admin cleanup console + hot public listings: cover the ordering used by the
-- tournament arena, the completed/public join behind every ranking board and the
-- created-descending scan behind the admin tournament table. Additive and idempotent.
SET LOCAL search_path = blazezonex, pg_catalog;
CREATE INDEX IF NOT EXISTS tournaments_listing ON blazezonex.tournaments(private,status,starts);
CREATE INDEX IF NOT EXISTS tournaments_recent ON blazezonex.tournaments(created DESC);
CREATE INDEX IF NOT EXISTS tournaments_completed_public ON blazezonex.tournaments(id)
  WHERE status='Completed' AND private=0;
CREATE INDEX IF NOT EXISTS matches_schedule ON blazezonex.matches(tid,starts);
