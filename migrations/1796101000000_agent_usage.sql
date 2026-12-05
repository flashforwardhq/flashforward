-- Up Migration
ALTER TABLE usage DROP CONSTRAINT usage_cost_kind_check;
ALTER TABLE usage ADD CONSTRAINT usage_cost_kind_check CHECK (cost_kind IN ('reported', 'estimated', 'free', 'unreported'));

-- Down Migration
UPDATE usage SET cost_kind = 'reported' WHERE cost_kind = 'unreported';
ALTER TABLE usage DROP CONSTRAINT usage_cost_kind_check;
ALTER TABLE usage ADD CONSTRAINT usage_cost_kind_check CHECK (cost_kind IN ('reported', 'estimated', 'free'));
