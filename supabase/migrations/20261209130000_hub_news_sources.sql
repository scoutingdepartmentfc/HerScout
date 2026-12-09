-- =========================================================================
-- THE HUB · News sources (SPEC_HUB §6, SOURCES.md §1)
-- Seeded only with the feeds checked on 09 Dec 2026. Shared by every workspace (organization_id NULL);
-- each user can hide a source in News › Sources, and a workspace can add its own (RSS / URL).
--
-- Not seeded (🔎 check failed): She Kicks (403 to bots), FFF (403 to bots), RFEF (403 to bots).
-- Soccerdonna is seeded DISABLED until its terms are confirmed for news use (SOURCES.md note).
-- =========================================================================
BEGIN;

-- Scraped sources pick their article links with SCRAPE_PATTERNS (src/lib/hub/newsServer.ts).
-- Idempotent: organization_id is NULL, so the (org, url) unique key cannot be used for ON CONFLICT.
INSERT INTO public.news_sources (organization_id, name, kind, url, language, mixed, enabled, sort_order)
SELECT v.* FROM (VALUES
    (NULL::uuid, 'The Guardian', 'rss', 'https://www.theguardian.com/football/womensfootball/rss', 'en', false, true, 1),
    (NULL, 'BBC Sport', 'rss', 'https://feeds.bbci.co.uk/sport/football/womens/rss.xml', 'en', false, true, 2),
    (NULL, 'The Equalizer', 'rss', 'https://equalizersoccer.com/feed', 'en', false, true, 3),
    (NULL, 'ESPN Soccer', 'rss', 'https://www.espn.com/espn/rss/soccer/news', 'en', true, true, 4),
    (NULL, 'WSL Football', 'scrape', 'https://www.wslfootball.com/news', 'en', false, true, 5),
    (NULL, 'Liga F', 'scrape', 'https://ligaf.es/noticias', 'es', false, true, 6),
    (NULL, 'Relevo', 'rss', 'https://www.relevo.com/futbol/futbol-femenino/feed/', 'es', false, true, 7),
    (NULL, 'Marca', 'rss', 'https://e00-marca.uecdn.es/rss/futbol/futbol-femenino.xml', 'es', false, true, 8),
    (NULL, 'AS', 'rss', 'https://feeds.as.com/mrss-s/pages/as/site/as.com/section/futbol/subsection/femenino/', 'es', false, true, 9),
    (NULL, 'Mundo Deportivo', 'rss', 'https://www.mundodeportivo.com/feed/rss/futbol/femenino', 'es', false, true, 10),
    (NULL, 'L''Équipe', 'rss', 'https://dwh.lequipe.fr/api/edito/rss?path=/Football/Football-feminin/', 'fr', false, true, 11),
    (NULL, 'Soccerdonna', 'scrape', 'https://www.soccerdonna.de/de/', 'de', false, false, 12)
) AS v(organization_id, name, kind, url, language, mixed, enabled, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM public.news_sources n WHERE n.organization_id IS NULL AND n.url = v.url);

COMMIT;
