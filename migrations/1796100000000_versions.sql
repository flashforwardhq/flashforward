-- Up Migration
-- Versions (2026-12-01). FlashForward 1.0.0: the app has a version and so does every module (src/version.ts). Each
-- run and each approval keeps the versions that made it, so when a post or a fix comes out wrong we know which code
-- wrote it. Rows from before 1.0.0 stay '' (unknown).
ALTER TABLE runs ADD COLUMN app_version text NOT NULL DEFAULT '';
ALTER TABLE runs ADD COLUMN module_version text NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN app_version text NOT NULL DEFAULT '';
ALTER TABLE items ADD COLUMN module_version text NOT NULL DEFAULT '';

-- Down Migration
ALTER TABLE items DROP COLUMN module_version;
ALTER TABLE items DROP COLUMN app_version;
ALTER TABLE runs DROP COLUMN module_version;
ALTER TABLE runs DROP COLUMN app_version;
