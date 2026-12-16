-- =========================================================================
-- Agencies, agents, representations and portfolios (SPEC_AGENCIES_VALUE §1.1) + missing market values (§2.1)
-- Run once in Supabase › SQL Editor. Safe to run again.
-- =========================================================================
BEGIN;

-- ── 1. Phones: E.164 (+34612345678) ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_e164(phone TEXT) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT phone ~ '^\+[1-9][0-9]{6,14}$'
$$;
CREATE OR REPLACE FUNCTION public.all_e164(phones TEXT[]) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
    SELECT COALESCE(bool_and(COALESCE(p ~ '^\+[1-9][0-9]{6,14}$', false)), true) FROM unnest(phones) AS p
$$;

-- ── 2. Tables. organization_id NULL = default SPONDA workspace (as in public.scouts) ───────
CREATE TABLE IF NOT EXISTS public.agencies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL CHECK (length(btrim(name)) > 0),
    country VARCHAR(100),
    website TEXT,
    phones TEXT[] NOT NULL DEFAULT '{}' CHECK (public.all_e164(phones)),
    emails TEXT[] NOT NULL DEFAULT '{}',
    notes TEXT,
    is_independent BOOLEAN NOT NULL DEFAULT false,
    created_by UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agencies_org ON public.agencies (organization_id, lower(name));

CREATE TABLE IF NOT EXISTS public.agents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL CHECK (length(btrim(name)) > 0),
    phone TEXT CHECK (public.is_e164(phone)),
    email TEXT,
    notes TEXT,
    created_by UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_agents_agency ON public.agents (agency_id);

-- `until` NULL = current representation. An agency with players cannot be deleted by mistake (RESTRICT)
CREATE TABLE IF NOT EXISTS public.representations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    player_id VARCHAR(64) NOT NULL REFERENCES public.players(id) ON DELETE CASCADE,
    agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT,
    agent_id UUID REFERENCES public.agents(id) ON DELETE SET NULL,
    since DATE NOT NULL DEFAULT CURRENT_DATE,
    until DATE,
    added_by UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (until IS NULL OR until >= since)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_representations_current ON public.representations
    (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), player_id) WHERE until IS NULL;
CREATE INDEX IF NOT EXISTS idx_representations_agency ON public.representations (agency_id);
CREATE INDEX IF NOT EXISTS idx_representations_agent ON public.representations (agent_id);
CREATE INDEX IF NOT EXISTS idx_representations_player ON public.representations (player_id);

CREATE TABLE IF NOT EXISTS public.portfolios (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    agency_id UUID NOT NULL REFERENCES public.agencies(id) ON DELETE RESTRICT, -- the PDF has to be removed first
    file_path TEXT NOT NULL UNIQUE,            -- in the private bucket agency-portfolios
    title VARCHAR(200) NOT NULL,
    season_label VARCHAR(40),
    pages INT CHECK (pages > 0),
    size_bytes BIGINT,
    uploaded_by UUID REFERENCES public.scouts(id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_portfolios_agency ON public.portfolios (agency_id);

-- ── 3. One organisation per agency: agents, representations and PDFs always take the agency's ──
CREATE OR REPLACE FUNCTION public.take_agency_org() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    SELECT organization_id INTO NEW.organization_id FROM public.agencies WHERE id = NEW.agency_id;
    RETURN NEW;
END $$;
CREATE OR REPLACE FUNCTION public.check_agent_agency() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.agent_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM public.agents WHERE id = NEW.agent_id AND agency_id = NEW.agency_id) THEN
        RAISE EXCEPTION 'The agent does not belong to this agency' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_agents_org ON public.agents;
CREATE TRIGGER trg_agents_org BEFORE INSERT OR UPDATE ON public.agents
    FOR EACH ROW EXECUTE FUNCTION public.take_agency_org();
DROP TRIGGER IF EXISTS trg_representations_org ON public.representations;
CREATE TRIGGER trg_representations_org BEFORE INSERT OR UPDATE ON public.representations
    FOR EACH ROW EXECUTE FUNCTION public.take_agency_org();
DROP TRIGGER IF EXISTS trg_representations_agent ON public.representations;
CREATE TRIGGER trg_representations_agent BEFORE INSERT OR UPDATE OF agent_id, agency_id ON public.representations
    FOR EACH ROW EXECUTE FUNCTION public.check_agent_agency();
DROP TRIGGER IF EXISTS trg_portfolios_org ON public.portfolios;
CREATE TRIGGER trg_portfolios_org BEFORE INSERT OR UPDATE ON public.portfolios
    FOR EACH ROW EXECUTE FUNCTION public.take_agency_org();

-- ── 4. Change of representation in one step: closes the current row and opens the new one ──
-- Same agency → only the agent changes. p_agency NULL → no agency from today. Returns the previous agency.
CREATE OR REPLACE FUNCTION public.set_representation(p_org UUID, p_player TEXT, p_agency UUID, p_agent UUID, p_by UUID)
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE
    cur public.representations%ROWTYPE;
BEGIN
    IF p_agency IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.agencies WHERE id = p_agency AND organization_id IS NOT DISTINCT FROM p_org
    ) THEN
        RAISE EXCEPTION 'Agency not found in this organisation' USING ERRCODE = 'no_data_found';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(COALESCE(p_org::text, '') || p_player, 0));
    SELECT * INTO cur FROM public.representations
        WHERE player_id = p_player AND organization_id IS NOT DISTINCT FROM p_org AND until IS NULL;
    IF cur.id IS NOT NULL AND cur.agency_id = p_agency THEN
        UPDATE public.representations SET agent_id = p_agent WHERE id = cur.id;
        RETURN cur.agency_id;
    END IF;
    IF cur.id IS NOT NULL THEN
        UPDATE public.representations SET until = GREATEST(CURRENT_DATE, since) WHERE id = cur.id;
    END IF;
    IF p_agency IS NOT NULL THEN
        INSERT INTO public.representations (player_id, agency_id, agent_id, added_by) VALUES (p_player, p_agency, p_agent, p_by);
    END IF;
    RETURN cur.agency_id;
END $$;

-- ── 5. Merge two agencies (admins): everything moves to the one that is kept ───────────────
CREATE OR REPLACE FUNCTION public.merge_agencies(p_org UUID, p_keep UUID, p_drop UUID) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
    d public.agencies%ROWTYPE;
BEGIN
    IF p_keep = p_drop THEN RAISE EXCEPTION 'Choose two different agencies'; END IF;
    PERFORM 1 FROM public.agencies WHERE id = p_keep AND organization_id IS NOT DISTINCT FROM p_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agency not found in this organisation' USING ERRCODE = 'no_data_found'; END IF;
    SELECT * INTO d FROM public.agencies WHERE id = p_drop AND organization_id IS NOT DISTINCT FROM p_org FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Agency not found in this organisation' USING ERRCODE = 'no_data_found'; END IF;
    UPDATE public.agents SET agency_id = p_keep WHERE agency_id = p_drop;
    UPDATE public.representations SET agency_id = p_keep WHERE agency_id = p_drop;
    UPDATE public.portfolios SET agency_id = p_keep WHERE agency_id = p_drop;
    UPDATE public.agencies k SET
        phones = k.phones || ARRAY(SELECT x FROM unnest(d.phones) x WHERE x <> ALL (k.phones)),
        emails = k.emails || ARRAY(SELECT x FROM unnest(d.emails) x WHERE x <> ALL (k.emails)),
        website = COALESCE(k.website, d.website),
        country = COALESCE(k.country, d.country),
        notes = NULLIF(concat_ws(E'\n', k.notes, d.notes), ''),
        is_independent = k.is_independent AND d.is_independent,
        updated_at = now()
    WHERE k.id = p_keep;
    DELETE FROM public.agencies WHERE id = p_drop;
END $$;

-- ── 6. Contact data is personal: server only (service role), never from the browser ────────
ALTER TABLE public.agencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.representations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolios ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.agencies, public.agents, public.representations, public.portfolios FROM anon, authenticated;
GRANT ALL ON public.agencies, public.agents, public.representations, public.portfolios TO service_role;
REVOKE EXECUTE ON FUNCTION public.set_representation(UUID, TEXT, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.merge_agencies(UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_representation(UUID, TEXT, UUID, UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.merge_agencies(UUID, UUID, UUID) TO service_role;

-- Private bucket for the PDFs: up to 25 MB
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('agency-portfolios', 'agency-portfolios', false, 26214400, ARRAY['application/pdf'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ── 7. Market value: missing is NULL, never 0 ──────────────────────────────────────────────
-- In Soccerdonna's history a 0 is "unknown" (value withdrawn), not a value of €0.
-- Players whose last entry is a withdrawal and still keep the old value:
UPDATE public.players p SET market_value = NULL
FROM (SELECT DISTINCT ON (player_id) player_id, market_value FROM public.player_market_values ORDER BY player_id, date DESC) h
WHERE h.player_id = p.id AND h.market_value = 0 AND p.market_value IS NOT NULL;
UPDATE public.players SET market_value = NULL WHERE market_value = 0;
UPDATE public.player_market_values SET market_value = NULL WHERE market_value = 0;

-- Date of the value: Soccerdonna gives it only for players with a history chart. For the rest, from now on, the day
-- the pipeline sees the value change.
CREATE OR REPLACE FUNCTION public.date_market_value() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.market_value IS NOT NULL AND NEW.market_value IS DISTINCT FROM OLD.market_value
       AND NEW.market_value_updated_at IS NOT DISTINCT FROM OLD.market_value_updated_at THEN
        NEW.market_value_updated_at := CURRENT_DATE;
    END IF;
    RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_market_value_date ON public.players;
CREATE TRIGGER trg_market_value_date BEFORE UPDATE OF market_value ON public.players
    FOR EACH ROW EXECUTE FUNCTION public.date_market_value();

COMMIT;

-- The API sees the new tables straight away
NOTIFY pgrst, 'reload schema';

-- Result
SELECT (SELECT count(*) FROM public.players WHERE market_value > 0) AS with_value,
       (SELECT count(*) FROM public.players WHERE market_value IS NULL) AS without_value,
       (SELECT count(*) FROM public.players WHERE market_value = 0) AS zeros_players,
       (SELECT count(*) FROM public.player_market_values WHERE market_value = 0) AS zeros_history,
       (SELECT count(*) FROM public.agencies) AS agencies;
