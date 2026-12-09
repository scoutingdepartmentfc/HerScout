-- =========================================================================
-- THE HUB (SPEC_HUB §9): news, highlights, match assignments, morning brief, layout
--
-- Identity: there is no per-user login yet, so "User" = the "Viewing as" scout (public.scouts).
-- Per-user rows use user_key = scout id, or 'anon' when nobody is selected (same as user_view_prefs).
-- HubLayout and the News/Highlights filter choices live in user_view_prefs (view_key 'hub', 'hub.news',
-- 'hub.video'): no new table needed.
-- =========================================================================
BEGIN;

-- ── 1. Aliases (entity tagging of news, title → match for videos) ─────────────────────────
CREATE TABLE IF NOT EXISTS public.club_aliases (
    club_id VARCHAR(64) NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
    alias VARCHAR(150) NOT NULL,
    source VARCHAR(10) NOT NULL DEFAULT 'seed' CHECK (source IN ('seed', 'manual')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (club_id, alias)
);
CREATE INDEX IF NOT EXISTS idx_club_aliases_alias ON public.club_aliases (lower(alias));

CREATE TABLE IF NOT EXISTS public.player_aliases (
    player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    alias VARCHAR(150) NOT NULL,
    source VARCHAR(10) NOT NULL DEFAULT 'seed' CHECK (source IN ('seed', 'manual')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (player_id, alias)
);
CREATE INDEX IF NOT EXISTS idx_player_aliases_alias ON public.player_aliases (lower(alias));

-- ── 2. News ────────────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.news_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,                      -- NULL = shared by every workspace
    name VARCHAR(120) NOT NULL,
    kind VARCHAR(6) NOT NULL DEFAULT 'rss' CHECK (kind IN ('rss', 'scrape')),
    url TEXT NOT NULL,
    language VARCHAR(5) NOT NULL DEFAULT 'en',
    -- true = men's and women's football mixed: an item is kept only if it matches women's football
    mixed BOOLEAN NOT NULL DEFAULT false,
    enabled BOOLEAN NOT NULL DEFAULT true,
    sort_order INT NOT NULL DEFAULT 0,
    last_fetched_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_news_sources_url
    ON public.news_sources (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), url);

CREATE TABLE IF NOT EXISTS public.news_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_id UUID NOT NULL REFERENCES public.news_sources(id) ON DELETE CASCADE,
    url TEXT NOT NULL UNIQUE,
    canonical_url TEXT,
    title TEXT NOT NULL,
    summary VARCHAR(320),                      -- feed description / first sentences, never the article
    title_en TEXT,                             -- only for translated items
    summary_en VARCHAR(400),
    lang VARCHAR(5) NOT NULL DEFAULT 'en',
    image_url TEXT,
    published_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    topic VARCHAR(16) NOT NULL DEFAULT 'other'
        CHECK (topic IN ('transfers', 'contracts', 'injuries', 'national', 'other')),
    women_only BOOLEAN NOT NULL DEFAULT true,
    title_key VARCHAR(200),                    -- normalised title for near-duplicate detection
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_news_items_pub ON public.news_items (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_items_canon ON public.news_items (canonical_url);
CREATE INDEX IF NOT EXISTS idx_news_items_key ON public.news_items (title_key, published_at);

CREATE TABLE IF NOT EXISTS public.news_tags (
    news_item_id UUID NOT NULL REFERENCES public.news_items(id) ON DELETE CASCADE,
    entity_type VARCHAR(6) NOT NULL CHECK (entity_type IN ('player', 'club', 'league')),
    entity_id VARCHAR(64) NOT NULL,
    confidence NUMERIC(3,2) NOT NULL DEFAULT 1,
    PRIMARY KEY (news_item_id, entity_type, entity_id)
);
CREATE INDEX IF NOT EXISTS idx_news_tags_entity ON public.news_tags (entity_type, entity_id);

-- ☆ Save on a news item (per user)
CREATE TABLE IF NOT EXISTS public.news_saves (
    user_key VARCHAR(64) NOT NULL,
    news_item_id UUID NOT NULL REFERENCES public.news_items(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, news_item_id)
);

-- ── 3. Highlights ──────────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.video_channels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    league_id VARCHAR(64) NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
    youtube_channel_id VARCHAR(40) NOT NULL,   -- UC…
    name VARCHAR(120) NOT NULL,
    url TEXT,
    priority INT NOT NULL DEFAULT 1,           -- 1 = preferred
    enabled BOOLEAN NOT NULL DEFAULT true,
    mixed BOOLEAN NOT NULL DEFAULT false,      -- broadcaster with other content (DAZN, CANAL+, Sky…)
    last_fetched_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_video_channels_uniq
    ON public.video_channels (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), league_id, youtube_channel_id);

CREATE TABLE IF NOT EXISTS public.video_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    youtube_id VARCHAR(20) NOT NULL UNIQUE,
    channel_id UUID NOT NULL REFERENCES public.video_channels(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    published_at TIMESTAMPTZ NOT NULL,
    duration_s INT,
    thumbnail_url TEXT,
    kind VARCHAR(12) NOT NULL DEFAULT 'highlights'
        CHECK (kind IN ('highlights', 'interview', 'press', 'other')),
    league_id VARCHAR(64) REFERENCES public.competitions(id) ON DELETE SET NULL,
    home_club_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
    away_club_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
    match_id VARCHAR(64) REFERENCES public.matches(id) ON DELETE SET NULL,
    hidden_as_duplicate BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_video_items_pub ON public.video_items (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_video_items_match ON public.video_items (match_id);

-- ── 4. Match assignments (one scout per match; per-player scout_assignments stay as they are) ──
CREATE TABLE IF NOT EXISTS public.match_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    match_id VARCHAR(64) NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
    scout_id UUID NOT NULL REFERENCES public.scouts(id) ON DELETE CASCADE,
    mode VARCHAR(5) NOT NULL DEFAULT 'video' CHECK (mode IN ('video', 'live')),
    assigned_by VARCHAR(120),
    status VARCHAR(10) NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'done', 'cancelled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_match_assignments_active
    ON public.match_assignments (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), match_id)
    WHERE status <> 'cancelled';
CREATE INDEX IF NOT EXISTS idx_match_assignments_scout ON public.match_assignments (scout_id, created_at DESC);

-- ── 5. Notifications for a scout (bell) ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    scout_id UUID NOT NULL REFERENCES public.scouts(id) ON DELETE CASCADE,
    kind VARCHAR(20) NOT NULL DEFAULT 'assignment',
    text TEXT NOT NULL,
    link TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_scout ON public.notifications (scout_id, created_at DESC);

-- ── 6. Morning brief ───────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.morning_briefs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    user_key VARCHAR(64) NOT NULL,
    date DATE NOT NULL,                        -- local date of the user
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    text TEXT NOT NULL DEFAULT '',
    audio_url TEXT,
    dismissed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_morning_briefs_uniq
    ON public.morning_briefs (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), user_key, date);

-- ── 7. Contract changes (renewals detected): filled by a trigger when the pipeline updates a date ──
CREATE TABLE IF NOT EXISTS public.contract_changes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    old_date DATE,
    new_date DATE,
    detected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_contract_changes_at ON public.contract_changes (detected_at DESC);

CREATE OR REPLACE FUNCTION public.log_contract_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.contract_expires IS DISTINCT FROM OLD.contract_expires AND OLD.contract_expires IS NOT NULL THEN
        INSERT INTO public.contract_changes (player_id, old_date, new_date) VALUES (NEW.id, OLD.contract_expires, NEW.contract_expires);
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_contract_change ON public.players;
CREATE TRIGGER trg_contract_change AFTER UPDATE OF contract_expires ON public.players
    FOR EACH ROW EXECUTE FUNCTION public.log_contract_change();

-- ── 8. Weekly rating snapshots (Sponda spotted: "crossed 80 this week") ────────────────────
CREATE TABLE IF NOT EXISTS public.rating_snapshots (
    player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    week DATE NOT NULL,                        -- Monday of the ISO week
    rating NUMERIC(5,1) NOT NULL,              -- best season rating 0–100 (≥ 450')
    PRIMARY KEY (player_id, week)
);

CREATE OR REPLACE FUNCTION public.hub_snapshot_ratings() RETURNS void LANGUAGE sql AS $$
    INSERT INTO public.rating_snapshots (player_id, week, rating)
    SELECT s.player_id, date_trunc('week', now())::date, max(s.nota_global)
    FROM public.player_season_stats s
    JOIN public.seasons se ON se.id = s.season_id
    WHERE s.nota_global IS NOT NULL AND s.minutes_played >= 450
      AND (se.is_active OR se.end_date IS NULL OR se.end_date >= (now() - interval '150 days')::date)
    GROUP BY s.player_id
    ON CONFLICT (player_id, week) DO UPDATE SET rating = EXCLUDED.rating;
$$;
SELECT public.hub_snapshot_ratings();

-- ── 9. Unread reports (per user) ───────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.report_reads (
    user_key VARCHAR(64) NOT NULL,
    report_id UUID NOT NULL,
    read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, report_id)
);

-- ── 10. Settings & user profile ────────────────────────────────────────────────────────────
ALTER TABLE public.org_settings ADD COLUMN IF NOT EXISTS mustwatch_weights JSONB NOT NULL
    DEFAULT '{"priority":3,"target":1,"league":{"L1":3,"L2":2,"other":1},"top6":1}'::jsonb;
ALTER TABLE public.org_settings ADD COLUMN IF NOT EXISTS news_keep_languages TEXT[] NOT NULL DEFAULT ARRAY['en', 'es'];
ALTER TABLE public.scouts ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'Europe/Madrid';
ALTER TABLE public.scouts ADD COLUMN IF NOT EXISTS base_city VARCHAR(120);

-- ── 11. Seed aliases from the names already in the database ────────────────────────────────
-- Clubs: Opta name, Soccerdonna name and both without the usual women's-team suffixes/prefixes
WITH names AS (
    SELECT id, name AS n FROM public.teams WHERE name IS NOT NULL
    UNION SELECT id, sd_name FROM public.teams WHERE sd_name IS NOT NULL
), stripped AS (
    SELECT id, n FROM names
    UNION
    SELECT id, trim(regexp_replace(n,
        '\s+(Women|Woman|Ladies|Femenino|Femení|Femenina|Féminines|Feminines|Féminin|Frauen|Damen|Dam|DFF|Femminile|Femminili|W|WFC|LFC|FF|FC|CF|SC|AC|AFC)$', '', 'i'))
    FROM names
    UNION
    SELECT id, trim(regexp_replace(n, '^(FC|CF|SD|CD|RCD|UD|SL|AS|AC|SS|VfL|TSG|SC|SV|1\.\s*FC|IF|BK|FK|KIF)\s+', '', 'i'))
    FROM names
)
INSERT INTO public.club_aliases (club_id, alias)
SELECT DISTINCT ON (id, lower(n)) id, n FROM stripped WHERE length(n) >= 3
ON CONFLICT DO NOTHING;

-- Curated nicknames: (alias, team-name pattern). Only applied to teams that exist.
INSERT INTO public.club_aliases (club_id, alias)
SELECT t.id, v.alias
FROM (VALUES
    ('Barça', '%barcelona%'), ('FCB', '%barcelona%'), ('Barca', '%barcelona%'),
    ('Real Madrid', '%real madrid%'), ('Atleti', '%atl_tico de madrid%'), ('Atlético', '%atl_tico de madrid%'),
    ('OL Lyonnes', '%lyon%'), ('Lyon', '%lyon%'), ('OL', '%lyon%'),
    ('PSG', '%paris saint%'), ('Paris SG', '%paris saint%'), ('Paris FC', '%paris fc%'),
    ('Man City', '%manchester city%'), ('Man Utd', '%manchester united%'), ('Man United', '%manchester united%'),
    ('Spurs', '%tottenham%'), ('Gunners', '%arsenal%'), ('Bayern', '%bayern%'),
    ('Wolfsburg', '%wolfsburg%'), ('Juve', '%juventus%'), ('Inter', '%inter%'),
    ('Häcken', '%h_cken%'), ('Hacken', '%h_cken%')
) AS v(alias, pat)
JOIN public.teams t ON lower(t.name) LIKE v.pat OR lower(COALESCE(t.sd_name, '')) LIKE v.pat
ON CONFLICT DO NOTHING;

-- Players: full name and Opta short name (match_name) when it differs
INSERT INTO public.player_aliases (player_id, alias)
SELECT id, name FROM public.players WHERE name IS NOT NULL AND length(name) >= 4
ON CONFLICT DO NOTHING;
INSERT INTO public.player_aliases (player_id, alias)
SELECT id, match_name FROM public.players
WHERE match_name IS NOT NULL AND length(match_name) >= 4 AND lower(match_name) <> lower(COALESCE(name, ''))
ON CONFLICT DO NOTHING;

-- ── 12. RLS: server-side only (service role), like the v3.8 tables ─────────────────────────
ALTER TABLE public.club_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.news_saves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.morning_briefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contract_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rating_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_reads ENABLE ROW LEVEL SECURITY;

COMMIT;

-- ── 13. Scheduled jobs (pg_cron → pg_net → Next.js API) ────────────────────────────────────
-- Run once in the SQL editor AFTER setting the two values (same pattern as match-live):
--   select vault.create_secret('https://<your-app>.vercel.app', 'hub_app_url');
--   select vault.create_secret('<HUB_CRON_SECRET from Vercel env>', 'hub_cron_secret');
-- Then:
--   select cron.schedule('hub-news', '*/15 * * * *', $$ select public.hub_call_job('news') $$);
--   select cron.schedule('hub-videos', '7,37 * * * *', $$ select public.hub_call_job('videos') $$);
--   select cron.schedule('hub-brief', '*/15 * * * *', $$ select public.hub_call_job('brief') $$);
--   select cron.schedule('hub-snapshots', '0 2 * * 1', $$ select public.hub_snapshot_ratings() $$);
CREATE OR REPLACE FUNCTION public.hub_call_job(job TEXT) RETURNS void LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
    base TEXT;
    secret TEXT;
BEGIN
    SELECT decrypted_secret INTO base FROM vault.decrypted_secrets WHERE name = 'hub_app_url';
    SELECT decrypted_secret INTO secret FROM vault.decrypted_secrets WHERE name = 'hub_cron_secret';
    IF base IS NULL OR secret IS NULL THEN RETURN; END IF;
    PERFORM net.http_post(
        url := base || '/api/hub/jobs/' || job,
        headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', secret),
        body := '{}'::jsonb,
        timeout_milliseconds := 60000
    );
END $$;
