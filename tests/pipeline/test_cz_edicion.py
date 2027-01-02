"""Edición actual de una liga de ceroacero (pipeline/cz_ligas.py)."""
import unittest
from unittest import mock

from pipeline.cz_ligas import edicion_actual, plantilla


class TestEdicion(unittest.TestCase):
    def test_no_coge_otra_liga(self):
        html = "".join(f'<a href="/edicion/{s}">' for s in (
            "torneo-apertura-femenina-2025/194935", "torneo-apertura-femenino-2026/212666", "torneo-clausura-2027/230708",
            "eliteserien-2026-27/230847", "-/229424"))
        cz = mock.Mock(**{"get.return_value": html})
        url = "https://www.ceroacero.es/competicion/torneo-apertura-femenina/1513"
        self.assertEqual(edicion_actual(cz, url), "/edicion/torneo-apertura-femenino-2026/212666")
        cz.get.return_value = '<a href="/edicion/eliteserien-2026-27/230847">'
        self.assertIsNone(edicion_actual(cz, url))

    def test_plantilla_sin_el_menu(self):
        cz = mock.Mock(**{"get.return_value": '<li class=" sub_item "><a href="/jugador/neymar-jr/54814"><div>N</div></a></li>'
                                              '<a href="/jugador/azul-muzio/25"><span style="x">Azul Muzio</span></a>'})
        self.assertEqual([j["name"] for j in plantilla(cz, {"slug": "x", "cz_id": 1}, "155")], ["Azul Muzio"])


if __name__ == "__main__":
    unittest.main()
