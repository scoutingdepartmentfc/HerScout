-- =========================================================================
-- Sponda v3.7 + v3.8 data model (docs/spec/v3.8/SPEC_CHANGES.md · "Data model additions")
-- Watchlists (several lists, statuses, notes, events, sharing), alert rules, Lab boards,
-- org settings (scale colours), insight shortcuts, per-user view prefs, tier history per season,
-- automatic moves, league transfer window and team type (national / reserve / youth).
--
-- "User" = scout (the "Viewing as" identity) until per-user login exists.
-- organization_id NULL = the default SPONDA workspace (same convention as public.scouts).
-- Every table is read/written only through the API with the service role: RLS on, no policies.
-- Idempotent: safe to run more than once.
-- =========================================================================
BEGIN;

-- ── 1. Watchlist statuses (per organisation, editable in Settings) ──────────────────────────
CREATE TABLE IF NOT EXISTS public.watchlist_statuses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    name VARCHAR(60) NOT NULL,
    color VARCHAR(20) NOT NULL DEFAULT '#8A8A86',  -- hex grey or var(--s-xx) (follows the org's scale)
    sort_order INT NOT NULL DEFAULT 0,
    is_default BOOLEAN NOT NULL DEFAULT false,
    is_discarded BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wl_statuses_org ON public.watchlist_statuses (organization_id, sort_order);

-- Default statuses for the SPONDA workspace (other workspaces get a copy on first use)
INSERT INTO public.watchlist_statuses (organization_id, name, color, sort_order, is_default, is_discarded)
SELECT NULL, s.name, s.color, s.ord, s.def, s.disc
FROM (VALUES
    ('Priority',   '#EDEBE6', 0, false, false),
    ('Monitoring', '#8A8A86', 1, true,  false),
    ('Contacting', 'var(--s-80)', 2, false, false),
    ('Discarded',  '#5A5A57', 3, false, true)
) AS s(name, color, ord, def, disc)
WHERE NOT EXISTS (SELECT 1 FROM public.watchlist_statuses WHERE organization_id IS NULL);

-- ── 2. Watchlists (existing table, extended) ──────────────────────────────────────────────
ALTER TABLE public.watchlists ALTER COLUMN organization_id DROP NOT NULL;
ALTER TABLE public.watchlists ALTER COLUMN created_by DROP NOT NULL;
ALTER TABLE public.watchlists ADD COLUMN IF NOT EXISTS owner_scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL;
-- Existing lists: "private to creator" → private, the rest were club-wide → shared (only when the column is new)
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                   WHERE table_schema = 'public' AND table_name = 'watchlists' AND column_name = 'visibility') THEN
        ALTER TABLE public.watchlists ADD COLUMN visibility VARCHAR(10) NOT NULL DEFAULT 'private'
            CHECK (visibility IN ('private', 'shared'));
        UPDATE public.watchlists SET visibility = 'shared' WHERE is_private_to_creator = false;
    END IF;
END $$;
ALTER TABLE public.watchlists ADD COLUMN IF NOT EXISTS sort_order INT NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.watchlist_members (
    watchlist_id UUID NOT NULL REFERENCES public.watchlists(id) ON DELETE CASCADE,
    scout_id UUID NOT NULL REFERENCES public.scouts(id) ON DELETE CASCADE,
    role VARCHAR(4) NOT NULL DEFAULT 'view' CHECK (role IN ('view', 'edit')),
    PRIMARY KEY (watchlist_id, scout_id)
);

-- ── 3. Watchlist items (existing watchlist_players, extended) ──────────────────────────────
ALTER TABLE public.watchlist_players ALTER COLUMN organization_id DROP NOT NULL;
ALTER TABLE public.watchlist_players ADD COLUMN IF NOT EXISTS status_id UUID REFERENCES public.watchlist_statuses(id) ON DELETE SET NULL;
ALTER TABLE public.watchlist_players ADD COLUMN IF NOT EXISTS position_order INT NOT NULL DEFAULT 0;
ALTER TABLE public.watchlist_players ADD COLUMN IF NOT EXISTS added_by_scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL;
ALTER TABLE public.watchlist_players ADD COLUMN IF NOT EXISTS added_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_wl_players_list ON public.watchlist_players (watchlist_id, position_order);
CREATE INDEX IF NOT EXISTS idx_wl_players_player ON public.watchlist_players (player_id);

CREATE TABLE IF NOT EXISTS public.watchlist_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.watchlist_players(id) ON DELETE CASCADE,
    scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    text TEXT NOT NULL,
    mentions UUID[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wl_notes_item ON public.watchlist_notes (item_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.watchlist_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.watchlist_players(id) ON DELETE CASCADE,
    type VARCHAR(10) NOT NULL CHECK (type IN ('added', 'status', 'note', 'alert')),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_wl_events_item ON public.watchlist_events (item_id, created_at DESC);
-- One alert of a kind per player and source event (idempotent alert generation)
CREATE UNIQUE INDEX IF NOT EXISTS idx_wl_events_alert_uniq ON public.watchlist_events (item_id, (payload->>'key'))
    WHERE type = 'alert';

-- Migrate the old priority tiers and free-text notes into statuses / notes (once)
UPDATE public.watchlist_players wp
SET status_id = (
    SELECT s.id FROM public.watchlist_statuses s
    WHERE s.organization_id IS NULL
      AND s.name = CASE wp.priority_tier WHEN 'tier-a' THEN 'Priority' ELSE 'Monitoring' END
    LIMIT 1)
WHERE wp.status_id IS NULL;
INSERT INTO public.watchlist_notes (item_id, text, created_at)
SELECT wp.id, wp.notes, wp.created_at FROM public.watchlist_players wp
WHERE wp.notes IS NOT NULL AND trim(wp.notes) <> ''
  AND NOT EXISTS (SELECT 1 FROM public.watchlist_notes n WHERE n.item_id = wp.id);
INSERT INTO public.watchlist_events (item_id, type, payload, created_at)
SELECT wp.id, 'added', '{}'::jsonb, wp.created_at FROM public.watchlist_players wp
WHERE NOT EXISTS (SELECT 1 FROM public.watchlist_events e WHERE e.item_id = wp.id AND e.type = 'added');

-- ── 4. Lab boards and alert rules ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.lab_boards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    owner_scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    view VARCHAR(20) NOT NULL,
    filters_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    display_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    panels_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    visibility VARCHAR(10) NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'view', 'edit')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lab_boards_org ON public.lab_boards (organization_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.alert_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    watchlist_id UUID REFERENCES public.watchlists(id) ON DELETE CASCADE,
    board_id UUID REFERENCES public.lab_boards(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('match_rating', 'contract', 'injury', 'new_report', 'enters_board')),
    threshold NUMERIC,
    active BOOLEAN NOT NULL DEFAULT true,
    CHECK (watchlist_id IS NOT NULL OR board_id IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_alert_rules_wl ON public.alert_rules (watchlist_id);

-- ── 5. Org settings (scale colours, my club) ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.org_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    -- 90+, 80–89, 72–79, 60–71, <60
    scale_colors TEXT[] NOT NULL DEFAULT ARRAY['#7369F0', '#6EE891', '#55B862', '#F4C35C', '#FFFFFF'],
    my_club_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (array_length(scale_colors, 1) = 5)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_org_settings_org
    ON public.org_settings (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid));
INSERT INTO public.org_settings (organization_id)
SELECT NULL WHERE NOT EXISTS (SELECT 1 FROM public.org_settings WHERE organization_id IS NULL);

-- ── 6. Insight shortcuts and per-user view preferences ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.insight_shortcuts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    owner_scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    name VARCHAR(80) NOT NULL,
    icon VARCHAR(30) NOT NULL DEFAULT 'sparkles',
    question_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    sort_order INT NOT NULL DEFAULT 0,
    hidden BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_insight_shortcuts_org ON public.insight_shortcuts (organization_id, sort_order);

CREATE TABLE IF NOT EXISTS public.user_view_prefs (
    -- scout id, or 'anon' when nobody is selected in "Viewing as"
    user_key VARCHAR(64) NOT NULL,
    view_key VARCHAR(60) NOT NULL,
    display_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_key, view_key)
);

-- ── 7. Tier per season (moves keep the tiers as they were) ─────────────────────────────────
CREATE TABLE IF NOT EXISTS public.tier_history (
    entity VARCHAR(6) NOT NULL CHECK (entity IN ('club', 'league')),
    entity_id VARCHAR(64) NOT NULL,
    season INT NOT NULL,          -- season key = start year (2025/2026 → 2025, 2026 → 2026)
    tier VARCHAR(3),
    set_by VARCHAR(120),
    set_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (entity, entity_id, season)
);

-- ── 8. Leagues: main transfer window; teams: type ──────────────────────────────────────────
ALTER TABLE public.competitions ADD COLUMN IF NOT EXISTS transfer_window VARCHAR(10)
    CHECK (transfer_window IS NULL OR transfer_window IN ('summer', 'winter', 'calendar'));
ALTER TABLE public.competitions ADD COLUMN IF NOT EXISTS window_months INT[];

ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS team_type VARCHAR(10) NOT NULL DEFAULT 'first'
    CHECK (team_type IN ('first', 'reserve', 'youth', 'national'));
-- true = set by an admin; the automatic classifier never overwrites it
ALTER TABLE public.teams ADD COLUMN IF NOT EXISTS team_type_manual BOOLEAN NOT NULL DEFAULT false;

-- ── 9. Moves (automatic detection from club history, §6.13) ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.moves (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    season_from INT NOT NULL,
    season_to INT NOT NULL,
    move_date DATE,
    from_team_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
    to_team_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
    from_competition_id VARCHAR(64),
    to_competition_id VARCHAR(64),
    -- tiers as they were in that season (tier_history), NULL = untagged
    from_league_tier VARCHAR(3),
    to_league_tier VARCHAR(3),
    from_club_tier VARCHAR(3),
    to_club_tier VARCHAR(3),
    untagged BOOLEAN NOT NULL DEFAULT false,
    minutes_from INT,
    minutes_to INT,
    rating_from NUMERIC(4,2),        -- season average match rating at the origin (1–10)
    rating_to NUMERIC(4,2),          -- season average match rating at the destination (1–10)
    position_group VARCHAR(3) CHECK (position_group IS NULL OR position_group IN ('GK', 'DEF', 'MID', 'FWD')),
    source VARCHAR(10) NOT NULL DEFAULT 'opta' CHECK (source IN ('opta', 'wyscout', 'mixed')),
    type VARCHAR(10) NOT NULL DEFAULT 'unknown' CHECK (type IN ('permanent', 'loan', 'free', 'return', 'unknown')),
    status VARCHAR(12) NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'success', 'fail', 'no_data', 'ignored')),
    detected_by VARCHAR(12) NOT NULL DEFAULT 'history' CHECK (detected_by IN ('history', 'squad_diff')),
    reviewed_by VARCHAR(120),        -- admin who fixed the type or ignored it (detection never overwrites it)
    reviewed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (player_id, season_to, from_team_id, to_team_id)
);
CREATE INDEX IF NOT EXISTS idx_moves_player ON public.moves (player_id);
CREATE INDEX IF NOT EXISTS idx_moves_season ON public.moves (season_to);
CREATE INDEX IF NOT EXISTS idx_moves_tiers ON public.moves (from_league_tier, to_league_tier);
-- Re-run safety if an earlier draft of this table exists
ALTER TABLE public.moves ADD COLUMN IF NOT EXISTS rating_from NUMERIC(4,2);
ALTER TABLE public.moves ADD COLUMN IF NOT EXISTS position_group VARCHAR(3);

-- ── 10. RLS: API only (service role) ───────────────────────────────────────────────────────
ALTER TABLE public.watchlist_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.watchlist_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lab_boards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insight_shortcuts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_view_prefs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tier_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.moves ENABLE ROW LEVEL SECURITY;

COMMIT;
