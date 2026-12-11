-- Platform admins can compete and appear in SquadLink free-agent discovery.
-- Recreate the partial index so existing projects cover both player-capable roles.
SET LOCAL search_path = blazezonex, pg_catalog;
DROP INDEX IF EXISTS blazezonex.users_free_agents;
CREATE INDEX users_free_agents ON blazezonex.users(created DESC,handle)
 WHERE role IN ('player','admin') AND lft=1;
