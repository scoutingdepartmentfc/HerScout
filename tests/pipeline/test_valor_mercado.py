"""Valor de mercado de Soccerdonna: sin valor es None, nunca 0, y un valor retirado se borra."""
import unittest

from pipeline.soccerdonna import filas_jugadora


def _filas(texto, valores=()):
    datos = {"Market value": texto} if texto is not None else {}
    prof = {"datos": datos, "nacionalidades": [], "lesiones": [], "selecciones": [],
            "valores": [{"date": f, "market_value": v, "sd_club_id": None, "club_name": "", "age": 20} for f, v in valores]}
    r = filas_jugadora({"id": "p", "name": "P"}, {"sd_id": 1, "slug": "p"}, prof, [], "2026-12-16T00:00:00+00:00")
    return r["players"][0], r["player_market_values"]


class ValorMercado(unittest.TestCase):
    def test_valor_normal(self):
        j, h = _filas("45.000 €", [("2026-11-10", 45000)])
        assert j["market_value"] == 45000 and j["market_value_updated_at"] == "2026-11-10" and h[0]["market_value"] == 45000

    def test_valor_retirado_se_borra(self):
        j, h = _filas("unknown", [("2026-07-25", 400000), ("2026-12-13", 0)])
        assert "market_value" in j and j["market_value"] is None
        assert [v["market_value"] for v in h] == [400000, None]

    def test_ficha_sin_el_dato_no_toca_el_valor(self):
        assert "market_value" not in _filas(None)[0]


if __name__ == "__main__":
    unittest.main()
