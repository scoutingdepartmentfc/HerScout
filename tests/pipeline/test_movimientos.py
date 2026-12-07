"""Detección automática de movimientos (SPEC v3.8 §6.13)."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipeline.movimientos import (Estancia, clave_temporada, detectar, grupo_posicion, resultado, tipar,  # noqa: E402
                                  tipo_equipo)


def est(team, temp, mins, nota=None, inicio=None):
    e = Estancia(team, temp, minutos=mins, inicio=inicio)
    if nota is not None:
        e.nota_x_min, e.min_con_nota = nota * mins, mins
    return e


class TestTipoEquipo(unittest.TestCase):
    def test_tipos(self):
        self.assertEqual(tipo_equipo("FC Barcelona"), "first")
        self.assertEqual(tipo_equipo("FC Barcelona B"), "reserve")
        self.assertEqual(tipo_equipo("Real Madrid II"), "reserve")
        self.assertEqual(tipo_equipo("Chelsea Reserves"), "reserve")
        self.assertEqual(tipo_equipo("Spain U19"), "youth")
        self.assertEqual(tipo_equipo("Brasil Sub-20"), "youth")
        self.assertEqual(tipo_equipo("Spain", es_seleccion=True), "national")
        # Nombres que contienen letras sueltas pero no son filiales
        self.assertEqual(tipo_equipo("Club Atlético de Madrid"), "first")
        self.assertEqual(tipo_equipo("AC Milan"), "first")


class TestGrupo(unittest.TestCase):
    def test_grupos(self):
        self.assertEqual(grupo_posicion("Porteras"), "GK")
        self.assertEqual(grupo_posicion("Centrales"), "DEF")
        self.assertEqual(grupo_posicion("Laterales"), "DEF")
        self.assertEqual(grupo_posicion("Medios"), "MID")
        self.assertEqual(grupo_posicion("Mediapuntas"), "MID")
        self.assertEqual(grupo_posicion("Delanteros"), "FWD")
        self.assertEqual(grupo_posicion("Extremos"), "FWD")
        self.assertIsNone(grupo_posicion(None))


class TestTemporada(unittest.TestCase):
    def test_clave(self):
        self.assertEqual(clave_temporada("2025/2026"), 2025)
        self.assertEqual(clave_temporada("2025-26"), 2025)
        self.assertEqual(clave_temporada("2026"), 2026)
        self.assertEqual(clave_temporada(None, "2024-08-01"), 2024)
        self.assertIsNone(clave_temporada(None))


class TestDetectar(unittest.TestCase):
    def test_club_principal_por_minutos(self):
        # 2025: Valencia principal; 2026: PSG principal (una cesión corta con 100' no cuenta)
        movs = detectar([est("VAL", 2025, 1800), est("PSG", 2026, 1500), est("X", 2026, 100)], "p")
        self.assertEqual(len(movs), 1)
        self.assertEqual((movs[0].desde.team_id, movs[0].hasta.team_id), ("VAL", "PSG"))
        self.assertEqual((movs[0].season_from, movs[0].season_to), (2025, 2026))

    def test_todos_los_pares_consecutivos(self):
        movs = detectar([est("A", 2023, 900), est("B", 2024, 900), est("B", 2025, 900), est("C", 2026, 900)], "p")
        self.assertEqual([(m.desde.team_id, m.hasta.team_id) for m in movs], [("A", "B"), ("B", "C")])

    def test_mismo_club_sin_movimiento(self):
        self.assertEqual(detectar([est("A", 2024, 900), est("A", 2025, 900)], "p"), [])

    def test_mitad_de_temporada(self):
        movs = detectar([est("A", 2025, 800, inicio="2025-08-01"), est("B", 2025, 700, inicio="2026-01-10"),
                         est("B", 2026, 1500)], "p")
        self.assertEqual(len(movs), 1)
        self.assertTrue(movs[0].mitad_temporada)
        self.assertEqual(movs[0].move_date, "2026-01-10")

    def test_cesion_y_regreso(self):
        movs = detectar([est("A", 2024, 900), est("B", 2025, 900), est("A", 2026, 900)], "p")
        self.assertEqual(tipar(movs), ["loan", "return"])


class TestResultado(unittest.TestCase):
    def test_exito_y_fracaso(self):
        ok = detectar([est("A", 2024, 900), est("B", 2025, 1200, nota=6.8)], "p")[0]
        ko = detectar([est("A", 2024, 900), est("B", 2025, 600, nota=7.2)], "p")[0]
        self.assertEqual(resultado(ok, 2026), "success")
        self.assertEqual(resultado(ko, 2026), "fail")
        # Temporada en curso: aún no se juzga si no ha llegado al éxito
        self.assertEqual(resultado(ko, 2025), "in_progress")

    def test_sin_nota(self):
        m = detectar([est("A", 2024, 900), est("B", 2025, 1200)], "p")[0]
        self.assertEqual(resultado(m, 2026), "no_data")


if __name__ == "__main__":
    unittest.main()
