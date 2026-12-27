-- Victor Kane announcements:
-- * One tiny row per admin announcement (title + message + sender name), so
--   every screen can show Victor's gold broadcast — immediately via polling,
--   and exactly once for players who were offline (each browser remembers the
--   last announcement id it showed; the screen closes on click).
-- * The app prunes this table to the newest 25 rows on every send, so its
--   footprint in Supabase storage stays negligible. Victor's presenting pose
--   is a single shared static asset; nothing is uploaded per announcement.
--
-- Backward-compatible: additive table only, safe to run before the app build.
SET LOCAL search_path = blazezonex, pg_catalog;

CREATE TABLE IF NOT EXISTS blazezonex.announcements(
 id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title TEXT NOT NULL,
 body TEXT NOT NULL,
 by_name TEXT NOT NULL DEFAULT '',
 created BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS announcements_recent ON blazezonex.announcements(id DESC);

-- Restricted-role access, same pattern as 202612110001: RLS on, permissive
-- app_access policy for bzx_app, table grants. ban_notices (202612270001)
-- is included so Victor's older table gets the same access under the
-- restricted role.
DO $$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY['announcements','ban_notices'] LOOP
  EXECUTE format('ALTER TABLE blazezonex.%I ENABLE ROW LEVEL SECURITY', table_name);
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='blazezonex' AND tablename=table_name AND policyname='app_access') THEN
   EXECUTE format('CREATE POLICY app_access ON blazezonex.%I TO bzx_app USING (true) WITH CHECK (true)', table_name);
  END IF;
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON blazezonex.%I TO bzx_app', table_name);
 END LOOP;
END $$;
