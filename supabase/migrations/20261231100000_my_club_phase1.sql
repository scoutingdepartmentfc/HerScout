-- Sponda My Club (phase 1): organization <-> club link, finance permissions,
-- private roster metadata, calendar meetings & trips, budget & scenarios.

-- 1. Link organization -> Sponda club (teams.id) + roles with finance access
ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS club_id VARCHAR(64) REFERENCES public.teams(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS finance_roles JSONB NOT NULL DEFAULT '["sporting_director","admin"]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_organizations_club_id ON public.organizations(club_id);

-- 2. Specific club role on scouts (from sign-up / Administration)
ALTER TABLE public.scouts
  ADD COLUMN IF NOT EXISTS club_role TEXT NOT NULL DEFAULT 'scout'
    CHECK (club_role IN ('coach', 'analyst', 'scout', 'sporting_director', 'admin'));

-- 3. Private per-organization roster metadata (role in squad, availability, wage, manual additions)
CREATE TABLE IF NOT EXISTS public.club_roster_meta (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
  squad_role TEXT NOT NULL DEFAULT 'starter'
    CHECK (squad_role IN ('starter', 'rotation', 'prospect', 'on_loan')),
  availability_status TEXT NOT NULL DEFAULT 'available'
    CHECK (availability_status IN ('available', 'injured', 'suspended')),
  availability_note TEXT,
  expected_return TEXT,
  annual_wage NUMERIC(14,2),
  contract_until_override DATE,
  is_manual BOOLEAN NOT NULL DEFAULT false,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_club_roster_meta_org ON public.club_roster_meta(organization_id);

-- 4. Calendar: Meetings (with player, agent, or someone else)
CREATE TABLE IF NOT EXISTS public.club_meetings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  with_type TEXT NOT NULL DEFAULT 'player' CHECK (with_type IN ('player', 'agent', 'other')),
  player_id VARCHAR(64) REFERENCES public.players(id) ON DELETE SET NULL,
  agent_id UUID,
  other_name TEXT,
  other_photo_url TEXT,
  meeting_at TIMESTAMPTZ NOT NULL,
  location TEXT,
  meeting_type TEXT NOT NULL DEFAULT '1on1'
    CHECK (meeting_type IN ('contract', '1on1', 'medical', 'scouting', 'other')),
  attendees JSONB NOT NULL DEFAULT '[]'::jsonb,
  topics_before TEXT,
  summary_after TEXT,
  is_private BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT,
  created_by_scout_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_meetings_org_date ON public.club_meetings(organization_id, meeting_at);

-- 5. Calendar: Trips (linked to match optional; cost feeds Financial Lab -> Travel & hotels)
CREATE TABLE IF NOT EXISTS public.club_trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  match_id VARCHAR(64) REFERENCES public.matches(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  out_at TIMESTAMPTZ NOT NULL,
  out_transport TEXT NOT NULL DEFAULT 'plane' CHECK (out_transport IN ('bus', 'train', 'plane', 'other')),
  out_from TEXT,
  out_to TEXT,
  back_at TIMESTAMPTZ,
  back_transport TEXT DEFAULT 'plane' CHECK (back_transport IN ('bus', 'train', 'plane', 'other')),
  back_from TEXT,
  back_to TEXT,
  hotel_name TEXT,
  hotel_nights INT DEFAULT 1,
  players_count INT DEFAULT 20,
  staff_count INT DEFAULT 8,
  travelers_note TEXT,
  cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_trips_org_date ON public.club_trips(organization_id, out_at);

-- 6. Financial Lab: club budget, cost lines, manual entries, and scenarios
CREATE TABLE IF NOT EXISTS public.club_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  season_label TEXT NOT NULL DEFAULT '26/27',
  total_budget NUMERIC(14,2) NOT NULL DEFAULT 0,
  player_wages_budget NUMERIC(14,2) NOT NULL DEFAULT 0,
  transfers_budget NUMERIC(14,2) NOT NULL DEFAULT 0,
  updated_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(organization_id, season_label)
);

CREATE TABLE IF NOT EXISTS public.club_budget_lines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  season_label TEXT NOT NULL DEFAULT '26/27',
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  budget_amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 10,
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_budget_lines_org ON public.club_budget_lines(organization_id, season_label, sort_order);

CREATE TABLE IF NOT EXISTS public.club_budget_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  line_id UUID REFERENCES public.club_budget_lines(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'line' CHECK (category IN ('line', 'transfer')),
  amount NUMERIC(14,2) NOT NULL DEFAULT 0,
  entry_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_budget_entries_org ON public.club_budget_entries(organization_id, line_id);

CREATE TABLE IF NOT EXISTS public.club_financial_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  season_label TEXT NOT NULL DEFAULT '26/27',
  name TEXT NOT NULL DEFAULT 'Scenario A',
  moves JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_club_scenarios_org ON public.club_financial_scenarios(organization_id, season_label);

-- Enable RLS (backend accesses via service_role and enforces organization_id + finance_roles)
ALTER TABLE public.club_roster_meta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_trips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_budget_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_budget_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_financial_scenarios ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'club_roster_meta',
    'club_meetings',
    'club_trips',
    'club_budgets',
    'club_budget_lines',
    'club_budget_entries',
    'club_financial_scenarios'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_service_only ON public.%I;', tbl, tbl);
    EXECUTE format('CREATE POLICY %I_service_only ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);', tbl, tbl);
  END LOOP;
END $$;
