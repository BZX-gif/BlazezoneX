-- Ban timestamps are millisecond epochs (Date.now(), ~1.8e12), which overflow
-- a 32-bit INTEGER (max 2147483647). On Postgres every ban therefore failed
-- with ERROR 22003 "integer out of range", rolled back as a 500, and never
-- stored Victor's ban notice. Widen banned_at to BIGINT; existing values
-- (all NULL today, since no ban could ever commit) carry over untouched.
-- SQLite already stores 64-bit integers, so no local change is needed.
SET LOCAL search_path = blazezonex, pg_catalog;

ALTER TABLE blazezonex.users ALTER COLUMN banned_at TYPE BIGINT;
