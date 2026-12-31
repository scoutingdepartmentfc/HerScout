-- Sponda: The Lab Update (12 blocks)
-- Rating pillars & template versions, translations cache, Ask Sponda logs,
-- Sponda picks feedback, player requests & Rocket verdicts.

-- 1. Rating pillar library per position
CREATE TABLE IF NOT EXISTS public.report_pillar_library (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  position TEXT NOT NULL CHECK (position IN ('GK','CB','FB','DM','CM','AM','W','ST')),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rpl_pos ON public.report_pillar_library(position, organization_id);

-- 2. Versioned report templates (per organization or global when organization_id IS NULL)
CREATE TABLE IF NOT EXISTS public.report_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  version INT NOT NULL DEFAULT 1,
  configs JSONB NOT NULL, -- { [pos]: { base: [{name,weight,desc}], position: [{name,weight,desc}], mentalityMode: 'comment'|'rated' } }
  mapping JSONB,          -- mapping from previous version
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_report_templates_org_ver ON public.report_templates(organization_id, version DESC);

-- 3. Reports to review queue (after template version bump)
CREATE TABLE IF NOT EXISTS public.report_review_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  report_id UUID NOT NULL,
  player_id VARCHAR(64) NOT NULL,
  author_name TEXT,
  from_version INT NOT NULL,
  to_version INT NOT NULL,
  mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','reviewed','dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_rrq_status ON public.report_review_queue(status, organization_id);

-- 4. Cached free-text translations (never overwrites original)
CREATE TABLE IF NOT EXISTS public.text_translations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  text_hash TEXT NOT NULL,
  source_lang TEXT,
  target_lang TEXT NOT NULL,
  original_text TEXT NOT NULL,
  translated_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(text_hash, target_lang)
);

-- 5. Ask Sponda anonymous logs
CREATE TABLE IF NOT EXISTS public.ask_sponda_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL,
  detected_lang TEXT,
  interpreted_query JSONB,
  result_count INT DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Sponda picks feedback (saved / dismissed)
CREATE TABLE IF NOT EXISTS public.sponda_picks_feedback (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  scout_id UUID,
  pick_key TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('saved','dismissed')),
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Player requests (Watchlist, Profile, Match report)
CREATE TABLE IF NOT EXISTS public.player_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  match_id VARCHAR(64),
  source TEXT NOT NULL DEFAULT 'profile' CHECK (source IN ('watchlist','profile','match_report')),
  request_type TEXT NOT NULL DEFAULT 'take_a_look'
    CHECK (request_type IN ('take_a_look','write_report','agent_info','other')),
  requester_scout_id UUID,
  requester_name TEXT,
  assignee_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  assignee_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  due_date DATE,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal','high')),
  note TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','declined')),
  decline_reason TEXT,
  verdict TEXT CHECK (verdict IN ('rocket','worth_following','not_for_us')),
  verdict_comment TEXT,
  linked_report_id UUID,
  agent_info_note TEXT,
  answered_by TEXT,
  answered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_player_requests_org ON public.player_requests(organization_id, status, due_date);
CREATE INDEX IF NOT EXISTS idx_player_requests_player ON public.player_requests(player_id);

-- 8. Rocket verdicts per organization
CREATE TABLE IF NOT EXISTS public.player_rockets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  request_id UUID REFERENCES public.player_requests(id) ON DELETE SET NULL,
  given_by_scout_id UUID,
  given_by_name TEXT NOT NULL,
  given_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, player_id)
);

-- RLS service_role only
ALTER TABLE public.report_pillar_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.report_review_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.text_translations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ask_sponda_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sponda_picks_feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.player_rockets ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'report_pillar_library',
    'report_templates',
    'report_review_queue',
    'text_translations',
    'ask_sponda_logs',
    'sponda_picks_feedback',
    'player_requests',
    'player_rockets'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_service_only ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_service_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);', tbl, tbl);
  END LOOP;
END $$;
