-- Sponda · rating por posición (RATING_SPEC.md): pesos oficiales editables por versiones.
--
-- Una fila = una versión con los pesos de TODAS las posiciones (snapshot): {GK: {metrics: [{key, weight, locked}],
-- bonusEnabled, bonusMax}, CB: …}. `position` = la posición que se cambió en esa versión (para filtrar la lista).
-- La versión vigente es la de is_current = true (solo una). Sin filas → pesos Sponda default
-- (src/lib/ratingCatalogue.ts DEFAULT_WEIGHTS).
--
-- org_id NULL = pesos de la plataforma: las notas (player_season_stats.ovr_league / ovr_world) se calculan una vez
-- para todas las organizaciones. El modo prueba de cada usuario va en user_view_prefs (clave rating_weights_test) y
-- el orden de visualización en user_view_prefs (clave metric_order).

CREATE TABLE IF NOT EXISTS public.rating_weights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id VARCHAR(64),
  version INT NOT NULL,
  position VARCHAR(10),
  weights JSONB NOT NULL,
  comment TEXT,
  created_by VARCHAR(120),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  is_current BOOLEAN NOT NULL DEFAULT false
);

CREATE UNIQUE INDEX IF NOT EXISTS rating_weights_version_uq ON public.rating_weights (COALESCE(org_id, ''), version);
CREATE UNIQUE INDEX IF NOT EXISTS rating_weights_current_uq ON public.rating_weights (COALESCE(org_id, '')) WHERE is_current;

ALTER TABLE public.rating_weights ENABLE ROW LEVEL SECURITY;
-- Solo el service role (API de administración y script de recálculo) lee y escribe.
REVOKE ALL ON public.rating_weights FROM anon, authenticated;

-- Hace vigente una versión (guardar o restaurar) sin dejar nunca dos a la vez.
CREATE OR REPLACE FUNCTION public.set_current_rating_weights(p_id UUID)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.rating_weights SET is_current = false
   WHERE is_current AND COALESCE(org_id, '') = (SELECT COALESCE(org_id, '') FROM public.rating_weights WHERE id = p_id);
  UPDATE public.rating_weights SET is_current = true WHERE id = p_id;
$$;
REVOKE ALL ON FUNCTION public.set_current_rating_weights(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_current_rating_weights(UUID) TO service_role;
