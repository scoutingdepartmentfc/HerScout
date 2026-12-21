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
      (match_id IS NOT NULL OR NULLIF(BTRIM(COALESCE(match_fixture, '')), '') IS NOT NULL)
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
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'similar_tags' AND policyname = 'similar_tags_read') THEN
    CREATE POLICY similar_tags_read ON public.similar_tags FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'similar_tags' AND policyname = 'similar_tags_write') THEN
    CREATE POLICY similar_tags_write ON public.similar_tags FOR ALL USING (true) WITH CHECK (true);
  END IF;
END $$;

-- 3. Profile extras: Soccerdonna career history + scout absence/injury status (SPEC §4.1, §4.2)
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS career_history JSONB;
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS status_reason TEXT;
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS status_note TEXT;
ALTER TABLE public.players ADD COLUMN IF NOT EXISTS expected_return TEXT;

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
