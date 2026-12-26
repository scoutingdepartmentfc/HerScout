-- Part 1: 11 Builder boards (filters, score selector, autosave, history, sharing)
ALTER TABLE public.builder_teams
  ADD COLUMN IF NOT EXISTS board_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS last_opened_at TIMESTAMPTZ DEFAULT now();

CREATE INDEX IF NOT EXISTS idx_builder_teams_last_opened ON public.builder_teams(last_opened_at DESC);
