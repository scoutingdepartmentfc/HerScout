"""Demarcación fijada a mano en /players: manda sobre la de los partidos / Excel y se puntúa con su plantilla."""

import sys
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipeline.demarcacion_manual import aplicar  # noqa: E402
from pipeline.scoring import puntuar_temporada  # noqa: E402


def _liga():
    rng = np.random.default_rng(1)
    filas = []
    for i in range(24):
        grupo, dem = (('Medios', 'Mediocentro') if i < 12 else ('Delanteros', 'Delantero'))
        filas.append({'player_id': f'p{i}', 'team_id': 't', 'demarcacion': dem, 'grupo_demarcacion': grupo,
                      'minutes_played': 1500, 'matches_played': 18,
                      'of_goles_p90': rng.uniform(0, .6), 'of_tiros_p90': rng.uniform(1, 3),
                      'of_pases_buenos_p90': rng.uniform(15, 40), 'of_progresivos_p90': rng.uniform(1, 5),
                      'def_entradas_p90': rng.uniform(1, 4), 'of_xA_p90': rng.uniform(0, .2),
                      '_heatmap': None, '_pases': None,
                      '_demarcaciones': {dem: {'min': 1500, 'pj': 18}}})
    return pd.DataFrame(filas)


class TestDemarcacionManual(unittest.TestCase):
    def test_aplicar_cambia_demarcacion_y_grupo(self):
        df = aplicar(_liga(), {'p0': 'Delantero'})
        self.assertEqual(df.loc[0, 'demarcacion'], 'Delantero')
        self.assertEqual(df.loc[0, 'grupo_demarcacion'], 'Delanteros')
        self.assertTrue(df.loc[0, '_manual'])
        self.assertFalse(df.loc[1, '_manual'])

    def test_sin_manuales_no_cambia(self):
        df = _liga()
        pd.testing.assert_frame_equal(aplicar(df, {}), df)

    def test_se_puntua_como_su_nueva_demarcacion(self):
        """Una mediocentro pasada a delantera se compara con las delanteras: su nota cambia."""
        antes = puntuar_temporada(_liga()).set_index('player_id')
        despues = puntuar_temporada(aplicar(_liga(), {'p0': 'Delantero'})).set_index('player_id')
        self.assertEqual(despues.at['p0', 'grupo_demarcacion'], 'Delanteros')
        self.assertNotAlmostEqual(antes.at['p0', 'nota_global'], despues.at['p0', 'nota_global'], places=1)


if __name__ == '__main__':
    unittest.main()
