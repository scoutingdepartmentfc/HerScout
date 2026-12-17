-- Scout accounts, permissions, and access logs for individual scout login (Supabase Auth)

ALTER TABLE public.scouts
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS auth_user_id UUID,
  ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'scout' CHECK (role IN ('admin', 'scout', 'viewer')),
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'disabled')),
  ADD COLUMN IF NOT EXISTS permissions JSONB NOT NULL DEFAULT '{"hub":true,"players":true,"clubs":true,"lab":true,"builder":true,"reports":true,"matches":true,"watchlist":true,"settings":true}'::jsonb,
  ADD COLUMN IF NOT EXISTS login_count INT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE UNIQUE INDEX IF NOT EXISTS idx_scouts_email_unique
  ON public.scouts (lower(email))
  WHERE email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_scouts_auth_user_unique
  ON public.scouts (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.scout_access_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scout_id UUID NOT NULL REFERENCES public.scouts(id) ON DELETE CASCADE,
  email TEXT,
  event TEXT NOT NULL DEFAULT 'login',
  ip TEXT,
  user_agent TEXT,
  logged_in_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_scout_access_logs_scout
  ON public.scout_access_logs (scout_id, logged_in_at DESC);

ALTER TABLE public.scout_access_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS scout_access_logs_service_only ON public.scout_access_logs;
CREATE POLICY scout_access_logs_service_only ON public.scout_access_logs
  FOR ALL TO service_role USING (true) WITH CHECK (true);
