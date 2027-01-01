"""La nota usa las mismas métricas sea la liga de Opta o de Wyscout (categorias.METRICAS_RATING)."""

import re
import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(RAIZ))

from pipeline.categorias import METRICAS_RATING, OBLIGATORIAS, PLANTILLAS_POSICION, metricas_rating  # noqa: E402
from pipeline.perfiles import DEM_TO_V4_POS, PERFILES_V4, columna_v4  # noqa: E402
from pipeline.positions import get_grupo_demarcacion  # noqa: E402
from pipeline.scoring import puntuar_temporada  # noqa: E402

GRUPO_PLANTILLA = {'GK': 'Porteros', 'CB': 'Centrales', 'FB': 'Laterales', 'DMF': 'Medios', 'CMF': 'Medios',
                   'AMF': 'Mediapuntas', 'W': 'Extremos', 'CF': 'Delanteros'}


class TestMetricasComunes(unittest.TestCase):
    def test_plantillas_solo_comunes(self):
        for t, pesos in PLANTILLAS_POSICION.items():
            self.assertEqual(set(pesos) - METRICAS_RATING[GRUPO_PLANTILLA[t]], set(), t)

    def test_perfiles_solo_comunes(self):
        pos_grupo = {v: get_grupo_demarcacion(d) for d, v in DEM_TO_V4_POS.items()}
        for pos, perfiles in PERFILES_V4.items():
            for nombre, p in perfiles.items():
                fuera = [m['metric'] for m in p['metrics'] if columna_v4(m['metric']) not in metricas_rating(pos_grupo[pos])]
                self.assertEqual(fuera, [], f'{pos}/{nombre}')

    def test_radar_web_solo_comunes(self):
        """src/lib/positionRadar.ts y positionalStatsConfig.ts: mismas reglas que el pipeline."""
        comunes = set().union(*METRICAS_RATING.values())
        for f in ('src/lib/positionRadar.ts', 'src/lib/positionalStatsConfig.ts'):
            txt = (RAIZ / f).read_text(encoding='utf-8')
            cuerpo = txt[txt.index('RADAR_TEMPLATES' if 'positionRadar' in f else 'POSITIONAL_CONFIGS'):]
            claves = set(re.findall(r'"((?:of|def|abp|comp)_[a-zA-Z0-9_]+)"', cuerpo))
            # Derivadas en la web (src/lib/positionalScoring.ts) de métricas comunes: goles + asistencias /90 y
            # % de los goles + asistencias del equipo (v3.9)
            derivadas = {'of_ga_p90': {'of_goles_p90', 'of_asistencia_gol_p90'},
                         'of_participacion_gol_pct': {'of_goles_p90', 'of_asistencia_gol_p90'}}
            for d, base in derivadas.items():
                if d in claves:
                    self.assertEqual(base - comunes, set(), d)
                    claves.discard(d)
            self.assertEqual(claves - comunes, set(), f)

    def test_obligatorias_siempre(self):
        """Pipeline — porteras: Goals Prevented y Save %; AMF, W y CF: Goal % y Shots on target %.
        Web (RATING_SPEC, DEFAULT_WEIGHTS): lo mismo en GK; en CF solo Goal % (Shots on target % salió al entrar
        Goal contributions /90); en AMF y W la spec las cambia por otras métricas."""
        for t, g in GRUPO_PLANTILLA.items():
            if g in OBLIGATORIAS and t != 'DMF' and t != 'CMF':
                self.assertTrue(OBLIGATORIAS[g] <= set(PLANTILLAS_POSICION[t]), t)
        txt = (RAIZ / 'src/lib/ratingCatalogue.ts').read_text(encoding='utf-8')
        cuerpo = txt[txt.index('export const DEFAULT_WEIGHTS'):]
        for t, claves in (('GK', {'rt_goals_prevented_p90', 'rt_save_pct'}),
                          ('CF', {'rt_conversion_pct'})):
            fila = re.search(r'^  ' + t + r': w\((.*)\),$', cuerpo, re.M)
            self.assertIsNotNone(fila, f'{t} no está en DEFAULT_WEIGHTS')
            pesos = {k: int(p) for k, p in re.findall(r'\["(rt_\w+)", (\d+)\]', fila.group(1))}
            for k in claves:
                self.assertGreater(pesos.get(k, 0), 0, f'{t} {k}')

    def test_metrica_solo_opta_no_mueve_la_nota(self):
        """Dos ligas idénticas salvo una métrica exclusiva de Opta (xCA): la nota global no cambia."""
        rng = np.random.default_rng(0)
        base = pd.DataFrame({
            'player_id': [f'p{i}' for i in range(30)], 'team_id': 't', 'demarcacion': 'Mediocentro',
            'grupo_demarcacion': 'Medios', 'minutes_played': 1500, 'matches_played': 18,
            'of_pases_buenos_p90': rng.normal(30, 5, 30), 'of_progresivos_p90': rng.normal(3, 1, 30),
            'def_entradas_p90': rng.normal(2, .5, 30), 'of_xA_p90': rng.normal(.1, .03, 30),
            '_heatmap': None, '_pases': None, '_demarcaciones': None,
        })
        con_xca = base.assign(of_xCA_p90=rng.normal(.3, .1, 30))
        a = puntuar_temporada(base.copy())['nota_global'].to_numpy()
        b = puntuar_temporada(con_xca)['nota_global'].to_numpy()
        np.testing.assert_allclose(a, b)


if __name__ == '__main__':
    unittest.main()
