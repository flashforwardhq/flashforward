-- Up Migration
-- Creators online (app 1.19.0): a style can be put on flashforward.site, where anyone orders it from the creator's
-- link; the orders come to this computer (src/online.ts). An online order has no buyer business here, only who they
-- are on X, what they filled in, their files and how they got it (a share).
ALTER TABLE creator_styles ADD COLUMN slug       text NOT NULL DEFAULT '';     -- its link name: flashforward.site/c/<handle>/<slug>
ALTER TABLE creator_styles ADD COLUMN online     boolean NOT NULL DEFAULT false;
ALTER TABLE creator_styles ADD COLUMN online_url text NOT NULL DEFAULT '';
ALTER TABLE creator_styles ADD COLUMN options    jsonb NOT NULL DEFAULT '{}';  -- { ways, match, post, word, free_per_day }

ALTER TABLE creator_orders ALTER COLUMN buyer_id DROP NOT NULL;
ALTER TABLE creator_orders ADD COLUMN remote_id  integer UNIQUE;               -- the order's id on flashforward.site
ALTER TABLE creator_orders ADD COLUMN buyer_name text NOT NULL DEFAULT '';     -- an online buyer: their X handle
ALTER TABLE creator_orders ADD COLUMN inputs     jsonb NOT NULL DEFAULT '{}';
ALTER TABLE creator_orders ADD COLUMN files      jsonb NOT NULL DEFAULT '[]';  -- [{ name, url }] uploaded by the buyer
ALTER TABLE creator_orders ADD COLUMN way        text NOT NULL DEFAULT '';     -- share | pay ('' = an order between businesses here)
ALTER TABLE creator_orders ADD COLUMN shares     jsonb NOT NULL DEFAULT '[]';  -- [{ kind, url, handle } | { kind, trust }]

-- Down Migration
DELETE FROM creator_orders WHERE buyer_id IS NULL;
ALTER TABLE creator_orders DROP COLUMN remote_id, DROP COLUMN buyer_name, DROP COLUMN inputs, DROP COLUMN files, DROP COLUMN way, DROP COLUMN shares;
ALTER TABLE creator_orders ALTER COLUMN buyer_id SET NOT NULL;
ALTER TABLE creator_styles DROP COLUMN slug, DROP COLUMN online, DROP COLUMN online_url, DROP COLUMN options;
