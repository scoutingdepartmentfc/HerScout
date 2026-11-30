-- Club Tag Library for Scout Reports (SPEC §7 & FIX_REPORT_INPUT_PROMPT #15)
CREATE TABLE IF NOT EXISTS public.tag_library (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID,
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('tag', 'weakness', 'profile')),
    category VARCHAR(80) NOT NULL,
    label VARCHAR(120) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tag_library_org ON public.tag_library(organization_id, kind);
ALTER TABLE public.tag_library ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read tag_library" ON public.tag_library FOR SELECT USING (true);
CREATE POLICY "Service role write tag_library" ON public.tag_library FOR ALL TO service_role USING (true) WITH CHECK (true);
