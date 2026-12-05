-- Up Migration
-- The link map (SEO 1.5.0, lib/links.ts): every link between the site's own pages, from the latest audit, with its
-- words and whether it sits in the page's own text (in_body) or only the menu, header or footer. Each audit replaces
-- the business's rows with what it read, so it always shows the site as it is now. The internal links track reads it.
CREATE TABLE seo_links (
  business_id bigint NOT NULL REFERENCES businesses (id) ON DELETE CASCADE,
  from_path   text NOT NULL,
  to_path     text NOT NULL,
  anchor      text NOT NULL DEFAULT '',
  in_body     boolean NOT NULL DEFAULT false,
  seen_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seo_links_to ON seo_links (business_id, to_path);
CREATE INDEX seo_links_from ON seo_links (business_id, from_path);

-- Down Migration
DROP TABLE seo_links;
