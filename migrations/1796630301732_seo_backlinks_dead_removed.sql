-- Up Migration
-- SEO 1.3.0: directories taken out of the catalog (directories.json), checked 6 and 7 Dec 2026. Dead: neeed.com and
-- aistash.co are domains for sale, launchtoday.co redirects to a gambling site, saashubdirectory.com no longer exists,
-- easywith.ai answers only with a certificate error. Not directories at all: MAGNiTT (startup research), GodOfPrompt
-- (sells prompts), AIhub (AI research news), Sidebar (design links). Only rows never tried go; any with history stay.
DELETE FROM seo_backlinks
 WHERE directory_id IN ('neeed-directory-2', 'ai-stash', 'launchtoday', 'saas-hub-directory', 'easywithai',
                        'magnitt', 'godofprompt-ai-tools', 'ai-hub', 'sidebar')
   AND status IN ('pending', 'not_applicable') AND attempts = 0 AND submitted_at IS NULL;

-- Down Migration
-- Nothing to put back: they were never tried, and they're no longer in the catalog.
SELECT 1;
