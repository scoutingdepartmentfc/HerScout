-- Sponda v3.9 data model additions (§1, §4, §5, §6, §7, §8)

-- ── 1. Competitions: league strength coefficient ──────────────────────────────────────────
ALTER TABLE public.competitions
  ADD COLUMN IF NOT EXISTS strength_coef NUMERIC(5,3),
  ADD COLUMN IF NOT EXISTS strength_coef_suggested NUMERIC(5,3),
  ADD COLUMN IF NOT EXISTS coef_updated_at TIMESTAMPTZ;

-- strength_coef NULL = start value from the league level (competitions.tier): L1 1.00 · L2 0.88 · L3 0.78 ·
-- L4 0.70 · L5 0.62, no level 0.70 (src/lib/positionalScoring.ts coefFor). An admin value overrides it.

-- ── 2. Player season stats: League and World scores ───────────────────────────────────────
ALTER TABLE public.player_season_stats
  ADD COLUMN IF NOT EXISTS ovr_league NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS ovr_world NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS pct_league JSONB,
  ADD COLUMN IF NOT EXISTS pct_world JSONB;

-- OVR = mean of the positional-stat percentiles (League) / of the league-adjusted ones (World), written by
-- scripts/recompute_scores.mjs through this function (one call per 500 rows).
CREATE OR REPLACE FUNCTION public.apply_season_scores(rows JSONB)
RETURNS INTEGER
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH x AS (
    SELECT * FROM jsonb_to_recordset(rows)
      AS t(id UUID, ovr_league NUMERIC, ovr_world NUMERIC, pct_league JSONB, pct_world JSONB)
  ), u AS (
    UPDATE public.player_season_stats p
    SET ovr_league = x.ovr_league, ovr_world = x.ovr_world, pct_league = x.pct_league, pct_world = x.pct_world
    FROM x
    WHERE p.id = x.id
    RETURNING 1
  )
  SELECT COUNT(*)::INTEGER FROM u;
$$;
REVOKE ALL ON FUNCTION public.apply_season_scores(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_season_scores(JSONB) TO service_role;

-- ── 3. Explore role presets (§4) ──────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.role_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role VARCHAR(60) NOT NULL UNIQUE,
  pos_group VARCHAR(10) NOT NULL CHECK (pos_group IN ('GK', 'DEF', 'MID', 'ATT')),
  x_metric VARCHAR(80) NOT NULL,
  y_metric VARCHAR(80) NOT NULL,
  colour_metric VARCHAR(80) NOT NULL DEFAULT '@ovr',
  is_default BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0
);

-- ── 4. Compare metric templates (§6) ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.metric_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  position VARCHAR(20) NOT NULL,
  metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
  owner_user_key VARCHAR(64),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_metric_templates_pos_owner
  ON public.metric_templates (position, COALESCE(owner_user_key, '__default__'));

-- ── 5. Insights · Ask a question (§5) ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.question_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_key VARCHAR(64) NOT NULL,
  organization_id UUID,
  text TEXT NOT NULL,
  parsed_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_question_history_user
  ON public.question_history (user_key, created_at DESC);

CREATE TABLE IF NOT EXISTS public.keyword_map (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  keyword VARCHAR(80) NOT NULL UNIQUE,
  synonyms JSONB NOT NULL DEFAULT '[]'::jsonb,
  grp VARCHAR(30) NOT NULL CHECK (grp IN ('who', 'age', 'stands_out', 'how_good', 'where', 'market')),
  description VARCHAR(160) NOT NULL DEFAULT '',
  filter_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  sort_order INT NOT NULL DEFAULT 0
);
