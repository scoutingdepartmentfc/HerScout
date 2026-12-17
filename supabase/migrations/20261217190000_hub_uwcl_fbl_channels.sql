-- =========================================================================
-- THE HUB · UWCL and Frauen-Bundesliga highlights (SPEC_HUB §7)
-- 2026/27 rights holder on YouTube: ESPN UK (ESPN on Disney+). DAZN Football no longer carries the UWCL.
-- youtube_channel_id also takes a playlist id (PL…): its feed only has that competition.
-- =========================================================================
BEGIN;

INSERT INTO public.video_channels (organization_id, league_id, youtube_channel_id, name, url, priority, enabled, mixed)
SELECT NULL::uuid, '55hcphd1ccc6eai1ms77460on', v.yt, v.name, v.url, v.priority, true, v.mixed
FROM (VALUES
    ('PLjZUJPebuigwABKlrXzMfrKVKt0rxhA3G', 'ESPN · UWCL full highlights', 'https://www.youtube.com/playlist?list=PLjZUJPebuigwABKlrXzMfrKVKt0rxhA3G', 1, false),
    ('UCk8gzAOGprcGAFMWGzZ2zQw', 'ESPN UK', 'https://www.youtube.com/channel/UCk8gzAOGprcGAFMWGzZ2zQw', 2, true)
) AS v(yt, name, url, priority, mixed)
WHERE EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = '55hcphd1ccc6eai1ms77460on')
ON CONFLICT DO NOTHING;

UPDATE public.video_channels SET enabled = false, priority = 3
WHERE organization_id IS NULL AND league_id = '55hcphd1ccc6eai1ms77460on' AND youtube_channel_id = 'UCSZ21xyG8w_33KriMM69IxQ';

-- Frauen-Bundesliga: Sky's videos are blocked outside DE/AT/CH and can't be embedded; DFB's can't be embedded.
-- Playable ones: ZDF (two matches per matchday) and clubs that publish their own summaries.
INSERT INTO public.video_channels (organization_id, league_id, youtube_channel_id, name, url, priority, enabled, mixed)
SELECT NULL::uuid, '2z7257m7hj58zuxcjrsg4erzc', v.yt, v.name, v.url, v.priority, true, v.mixed
FROM (VALUES
    ('PLd22wujWt4bY', 'ZDF · Frauen-Bundesliga 2026/27', 'https://www.youtube.com/playlist?list=PLd22wujWt4bY', 1, false),
    ('UClCIWcZNvq15p0Y-E4ToGOw', 'ZDF sportstudio fußball', 'https://www.youtube.com/channel/UClCIWcZNvq15p0Y-E4ToGOw', 2, true),
    ('UCfMcBs_Btl9vjdc-kYIvU7A', 'HSV-Frauen', 'https://www.youtube.com/channel/UCfMcBs_Btl9vjdc-kYIvU7A', 3, true),
    ('UCfdfDFNp50xLjAjD0TKOa4g', 'VfL Wolfsburg', 'https://www.youtube.com/channel/UCfdfDFNp50xLjAjD0TKOa4g', 4, true)
) AS v(yt, name, url, priority, mixed)
WHERE EXISTS (SELECT 1 FROM public.competitions c WHERE c.id = '2z7257m7hj58zuxcjrsg4erzc')
ON CONFLICT DO NOTHING;

UPDATE public.video_channels SET priority = CASE youtube_channel_id WHEN 'UCUmjvHYwW-ie6MZ68dlXklg' THEN 5 ELSE 6 END
WHERE organization_id IS NULL AND league_id = '2z7257m7hj58zuxcjrsg4erzc' AND youtube_channel_id IN ('UCUmjvHYwW-ie6MZ68dlXklg', 'UCfMo0xj-sbdzHuzxvKdu1hw');

-- "TSG Hoffenheim vs. HSV": the short name was missing
INSERT INTO public.club_aliases (club_id, alias)
SELECT 'uanw2buce7utkaubr3sz2nxm', 'HSV' WHERE EXISTS (SELECT 1 FROM public.teams WHERE id = 'uanw2buce7utkaubr3sz2nxm')
ON CONFLICT DO NOTHING;

COMMIT;
