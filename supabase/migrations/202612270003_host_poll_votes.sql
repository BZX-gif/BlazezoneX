-- Persistent votes for Meera's community poll.
-- Additive and idempotent; the restricted app role gets the same access pattern
-- as the other private BlazeZoneX tables.
SET LOCAL search_path = blazezonex, pg_catalog;

CREATE TABLE IF NOT EXISTS blazezonex.host_poll_votes(
 option INTEGER NOT NULL,
 uid TEXT,
 created BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS host_poll_votes_option ON blazezonex.host_poll_votes(option);

ALTER TABLE blazezonex.host_poll_votes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM pg_catalog.pg_policies
  WHERE schemaname='blazezonex' AND tablename='host_poll_votes' AND policyname='app_access'
 ) THEN
  CREATE POLICY app_access ON blazezonex.host_poll_votes
   TO bzx_app USING (true) WITH CHECK (true);
 END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON blazezonex.host_poll_votes TO bzx_app;
