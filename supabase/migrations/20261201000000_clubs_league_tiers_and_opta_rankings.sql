-- Clubs & Leagues Tiers (SPEC §5c, §6.7) + Opta Power Rankings
ALTER TABLE competitions
  ADD COLUMN IF NOT EXISTS tier text CHECK (tier IN ('L1', 'L2', 'L3', 'L4', 'L5')),
  ADD COLUMN IF NOT EXISTS tier_updated_by text,
  ADD COLUMN IF NOT EXISTS tier_updated_at timestamptz;

CREATE TABLE IF NOT EXISTS league_tier_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  old_tier text,
  new_tier text,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_league_tier_history_comp ON league_tier_history (competition_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS club_tier_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id text NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  old_tier text,
  new_tier text,
  changed_by text NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_club_tier_history_team ON club_tier_history (team_id, changed_at DESC);

ALTER TABLE teams
  ADD COLUMN IF NOT EXISTS opta_rating numeric,
  ADD COLUMN IF NOT EXISTS opta_global_rank integer,
  ADD COLUMN IF NOT EXISTS opta_rating_updated_at timestamptz;
