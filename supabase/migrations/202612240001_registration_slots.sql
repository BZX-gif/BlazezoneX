-- Player-selected lobby slots:
-- * Solo / Open-for-random entries store the chosen slot number on registrations
--   (1–48), so a player can pick their exact lobby position when joining.
-- * Duo/Squad team entries keep their slot on teams (12 squad slots of 4, 24 duo
--   slots of 2); teammate registration rows stay slot = NULL because the roster
--   is grouped by the team slot.
-- * The unique index keeps one entry per slot. NULLs are allowed, so grouped
--   roster rows and any legacy row coexist safely.
--
-- Backward-compatible: the column is nullable with no default rewrite of existing
-- rows, so this migration can run before the matching app build is deployed.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.registrations ADD COLUMN IF NOT EXISTS slot INTEGER;

-- One-shot backfill: existing entries keep their registration order as the slot.
WITH ranked AS (
 SELECT tid, uid, ROW_NUMBER() OVER (PARTITION BY tid ORDER BY uid) AS rn
 FROM blazezonex.registrations
 WHERE slot IS NULL
)
UPDATE blazezonex.registrations r
SET slot = ranked.rn
FROM ranked
WHERE r.tid = ranked.tid AND r.uid = ranked.uid AND r.slot IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS registrations_slot ON blazezonex.registrations(tid,slot);
