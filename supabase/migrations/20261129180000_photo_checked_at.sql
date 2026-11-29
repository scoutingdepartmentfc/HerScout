-- Track when a player's photo was last checked so failed lookups aren't retried every run
ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS photo_checked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_players_photo_checked ON public.players(photo_checked_at);
