-- Sponda Reports Update (SPEC_REPORTS.md)
-- 1. Fix mislabelled match reports in scouting_reports
UPDATE public.scouting_reports
SET
  report_type = 'match',
  sponda_data = COALESCE(sponda_data, '{}'::jsonb) - 'starsOnly' - 'pillars' - 'dataPillars',
  updated_at = NOW()
WHERE
  report_type IS DISTINCT FROM 'match'
  AND (
    COALESCE((sponda_data->>'starsOnly')::boolean, false) = true
    OR (
      (
        match_id IS NOT NULL
        -- default texts of a full report without a match: not a match context
        OR COALESCE(BTRIM(match_fixture), '') NOT IN ('', 'Full Player Dossier', 'Observation Match')
      )
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(COALESCE(sponda_data->'pillars', '[]'::jsonb)) AS p
        WHERE (p->>'score') IS NOT NULL
      )
    )
  );

-- 2. Similar players tagged by scouts (SPEC §1.3)
CREATE TABLE IF NOT EXISTS public.similar_tags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID,
  player_id TEXT NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  similar_player_id TEXT NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  reason TEXT DEFAULT '',
  scout_id UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
  scout_name TEXT DEFAULT 'Scout',
  report_id UUID REFERENCES public.scouting_reports(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT similar_tags_no_self CHECK (player_id <> similar_player_id)
);

CREATE INDEX IF NOT EXISTS idx_similar_tags_player ON public.similar_tags(player_id);
CREATE INDEX IF NOT EXISTS idx_similar_tags_similar_player ON public.similar_tags(similar_player_id);
CREATE INDEX IF NOT EXISTS idx_similar_tags_report ON public.similar_tags(report_id);

ALTER TABLE public.similar_tags ENABLE ROW LEVEL SECURITY;
-- Only the server (service role) reads and writes: the app always goes through /api
DROP POLICY IF EXISTS similar_tags_read ON public.similar_tags;
DROP POLICY IF EXISTS similar_tags_write ON public.similar_tags;
DROP POLICY IF EXISTS "Service role all similar_tags" ON public.similar_tags;
CREATE POLICY "Service role all similar_tags" ON public.similar_tags
  FOR ALL TO service_role USING (true) WITH CHECK (true);
REVOKE ALL ON public.similar_tags FROM anon, authenticated;
GRANT ALL ON public.similar_tags TO service_role;

-- One link per pair and report, so saving a report twice does not duplicate it
CREATE UNIQUE INDEX IF NOT EXISTS idx_similar_tags_unique
  ON public.similar_tags(report_id, player_id, similar_player_id);

-- 3. Profile extras: Soccerdonna club history (SPEC §4.2). The absence reason (§4.1) lives in players.manual_overrides
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS career_history JSONB;

-- 4. Storage bucket for report video uploads (SPEC §1.5)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'report-videos',
  'report-videos',
  true,
  52428800,
  ARRAY['video/mp4', 'video/quicktime', 'video/webm']
)
ON CONFLICT (id) DO NOTHING;
