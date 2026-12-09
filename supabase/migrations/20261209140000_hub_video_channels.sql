-- =========================================================================
-- THE HUB · Highlight channels (SPEC_HUB §7, SOURCES.md §2)
-- Channel ids resolved on 09 Dec 2026 from each channel page and checked against its RSS feed.
-- Shared by every workspace (organization_id NULL). Order and on/off are per user (News/Highlights
-- panels, user_view_prefs 'hub.video'); a workspace can add its own channels.
--
-- Not seeded: OBOS Damallsvenskan (UCJvECg8fwCd05V9j4NUuE4w) — no uploads since March 2025.
-- Frauen-Bundesliga: Sky Sport Frauen-Bundesliga publishes the highlights; DFB stays as #2 (mixed).
-- UWCL: DAZN Football (mixed) — current rights holder on YouTube; only UWCL matches are kept.
-- =========================================================================
BEGIN;

INSERT INTO public.video_channels (organization_id, league_id, youtube_channel_id, name, url, priority, enabled, mixed)
SELECT v.org, v.league_id, v.yt, v.name, 'https://www.youtube.com/channel/' || v.yt, v.priority, v.enabled, v.mixed
FROM (VALUES
    (NULL::uuid, '5k620c7y6dlbmcm88dt3eb7t', 'UCvd-mSKHgcji8-N9asTFA2w', 'Liga F (official)', 1, true, false),
    (NULL, '5k620c7y6dlbmcm88dt3eb7t', 'UCK-mxP4hLap1t3dp4bPbSBg', 'DAZN España', 2, true, true),
    (NULL, '6vq8j5p3av14nr3iuyi4okhjt', 'UCnQpt1UxLq00NFULxTDHMww', 'Barclays WSL', 1, true, false),
    (NULL, '6vq8j5p3av14nr3iuyi4okhjt', 'UCZ7wY7MRDSygp63HIEfdQZA', 'Sky Sports Football', 2, false, true),
    (NULL, 'wyscout-eng-wsl-2', 'UCFEXRjB0HzoScUjQEwTh8Ng', 'Barclays WSL 2', 1, true, false),
    (NULL, '2aso72utuctat2ecs6nahjss6', 'UCuxiacueNMDlnjIaqwzRh8A', 'Arkema Première Ligue', 1, true, false),
    (NULL, '2aso72utuctat2ecs6nahjss6', 'UC8ggH3zU61XO0nMskSQwZdA', 'CANAL+ Sport', 2, true, true),
    (NULL, '81txfenlgw75nq3u2nfdkj92o', 'UCg1kV9A29QstuihBNiWBcQg', 'Serie A Women', 1, true, false),
    (NULL, '2z7257m7hj58zuxcjrsg4erzc', 'UCUmjvHYwW-ie6MZ68dlXklg', 'Sky Sport Frauen-Bundesliga', 1, true, false),
    (NULL, '2z7257m7hj58zuxcjrsg4erzc', 'UCfMo0xj-sbdzHuzxvKdu1hw', 'DFB', 2, true, true),
    (NULL, 'djkvh1luqdkdixpoe653lzixg', 'UCL4xu08EDu0ZFZsBJUB0chw', 'NWSL', 1, true, false),
    (NULL, '55hcphd1ccc6eai1ms77460on', 'UCSZ21xyG8w_33KriMM69IxQ', 'DAZN Football', 1, true, true)
) AS v(org, league_id, yt, name, priority, enabled, mixed)
WHERE EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = v.league_id)
ON CONFLICT DO NOTHING;

COMMIT;
