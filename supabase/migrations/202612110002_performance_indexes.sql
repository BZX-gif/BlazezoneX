-- Performance: cover session cleanup, per-user dashboards, moderation queues,
-- audit history and the filtered home/squad boards. Additive and idempotent.
SET LOCAL search_path = blazezonex, pg_catalog;
CREATE INDEX IF NOT EXISTS sessions_expiry ON blazezonex.sessions(expires);
CREATE INDEX IF NOT EXISTS members_user_status ON blazezonex.members(uid,status);
CREATE INDEX IF NOT EXISTS results_user ON blazezonex.results(uid,score);
CREATE INDEX IF NOT EXISTS reports_open ON blazezonex.reports(resolved,id);
CREATE INDEX IF NOT EXISTS audit_recent ON blazezonex.audit(created DESC);
CREATE INDEX IF NOT EXISTS users_free_agents ON blazezonex.users(created DESC,handle) WHERE role='player' AND lft=1;
CREATE INDEX IF NOT EXISTS users_approved_orgs ON blazezonex.users(created DESC,id) WHERE org_status='approved';
