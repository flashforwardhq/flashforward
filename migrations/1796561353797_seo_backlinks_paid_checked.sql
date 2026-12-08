-- Up Migration
-- SEO 1.3.0: directories the catalog listed as free or freemium that only list for a fee, checked on 6 Dec 2026 on
-- their own submit pages (modules/seo/directories.json now says paid). The catalog only fills in new rows, so the
-- businesses that have them already get the price here; status is left as it is.
UPDATE seo_backlinks b
   SET pricing = 'paid',
       pricing_live = CASE WHEN b.pricing_live = '' THEN v.price ELSE b.pricing_live END,
       updated_at = now()
  FROM (VALUES
    ('toolify-ai', '$99'),
    ('topai-tools', '$47 one-time minimum'),
    ('aitoolnet', '$9.90 one-time'),
    ('there-s-an-ai-for-that', 'paid listing only'),
    ('aitoptools', '$59 one-time'),
    ('betalist', 'paid plans only (payment always required)'),
    ('aixploria', 'from $79 one-time')
  ) AS v(id, price)
 WHERE b.directory_id = v.id AND b.pricing <> 'paid';

-- Down Migration
-- The catalog's old labels (only rows this migration changed, recognisable by their price note).
UPDATE seo_backlinks SET pricing = 'freemium', pricing_live = '' WHERE directory_id IN ('there-s-an-ai-for-that', 'betalist') AND pricing_live IN ('paid listing only', 'paid plans only (payment always required)');
UPDATE seo_backlinks SET pricing = 'free', pricing_live = '' WHERE directory_id IN ('aitoptools', 'aixploria') AND pricing_live IN ('$59 one-time', 'from $79 one-time');
