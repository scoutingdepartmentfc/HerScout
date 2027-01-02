"""Repaso semanal de plantillas (pipeline/plantillas_semanal.py)."""
import unittest
from unittest import mock

from pipeline import plantillas_semanal as ps

CLUBES = {1: {"sd_id": 1, "slug": "a", "name": "Athletic Bilbao"}, 2: {"sd_id": 2, "slug": "b", "name": "Real Madrid"}}
JUGADORAS = [{"id": "p1", "name": "Uno", "sd_id": 11, "fm_team_name": "Athletic Bilbao"},
             {"id": "p2", "name": "Dos", "sd_id": 12, "fm_team_name": "Real Madrid"},
             {"id": "p3", "name": "Tres", "sd_id": None, "fm_team_name": None}]
POR_SD = {p["sd_id"]: p for p in JUGADORAS if p["sd_id"]}


def mov(sid, a, b, fecha):
    return {"sd_id": sid, "name": str(sid), "date": fecha, "sd_from": a, "sd_to": b, "club_from": str(a), "club_to": str(b)}


class TestSenales(unittest.TestCase):
    def test_fichajes(self):
        f = lambda *m: set(ps.senales_fichajes(list(m), CLUBES, POR_SD, "2026-11-01"))
        self.assertEqual(f(mov(11, 1, 442, "2027-01-01")), {1})          # baja pendiente
        self.assertEqual(f(mov(11, 1, 2, "2027-01-01")), {1, 2})         # entre dos equipos de la liga
        self.assertEqual(f(mov(99, 50, 2, "2027-01-01")), {2})           # alta que no está en la base
        self.assertEqual(f(mov(12, 50, 2, "2027-01-01")), set())         # ya reflejada
        self.assertEqual(f(mov(11, 1, 442, "2026-09-01")), set())        # antigua
        self.assertEqual(f(mov(11, 1, 50, "2026-12-01"), mov(11, 50, 1, "2026-12-20")), set())  # se fue y volvió

    def test_opta(self):
        part = lambda pid, t, f="2026-12-20": {"player_id": pid, "team_id": t, "match_date": f}
        por_id = {p["id"]: p for p in JUGADORAS}
        r = ps.senales_opta([part("p1", "t1"), part("p2", "t1"), part("p3", "t2"), part("p1", "otro", "2026-12-01")],
                            CLUBES, {"t1": "sd-1", "t2": "sd-2"}, por_id)
        self.assertEqual({k: len(v) for k, v in r.items()}, {1: 1, 2: 1})
        self.assertIn("sin ficha", r[2][0])

    def test_comparar(self):
        altas, bajas = ps.comparar([{"sd_id": 12}, {"sd_id": 99}], CLUBES[1], POR_SD, [JUGADORAS[0], JUGADORAS[2]])
        self.assertEqual([j["sd_id"] for j in altas], [12, 99])
        self.assertEqual([p["id"] for p in bajas], ["p1"])


class TestRepaso(unittest.TestCase):
    def repaso(self, aplicar, kader):
        tablas = {"sd_leagues": [{"code": "ESP1", "name": "Liga", "level": "Tier 1", "url": "/en/x/startseite/wettbewerb_ESP1.html"}],
                  "players": [{**p, "sd_league_code": "ESP1", "current_team_id": "t1"} for p in JUGADORAS],
                  "teams": [{"id": "t1", "name": "Athletic", "sd_team_id": "sd-1"}]}
        store, sd = mock.Mock(), mock.Mock(peticiones=0)
        store.select_all.side_effect = lambda t, *a, **k: tablas[t]
        sd.perfil.return_value = {"club_actual_id": 442, "club_actual_nombre": "Without Club", "club_actual_badge": None}
        with mock.patch.multiple(ps, clubes_liga=lambda *a: list(CLUBES.values()), plantilla=lambda *a: kader,
                                 leer_fichajes=lambda *a: [mov(11, 1, 442, ps.date.today().isoformat())]):
            tot = ps.Repaso(store, sd, aplicar, 60, 7).liga(tablas["sd_leagues"][0])
        return store, tot

    KADER = [{"sd_id": 11, "slug": "x", "name": "x"}]

    def test_baja(self):
        kader = [{"sd_id": 12, "slug": "x", "name": "x"}] * 11
        with mock.patch.object(ps.Repaso, "sigue_en_su_club", return_value=True):
            store, tot = self.repaso(False, kader)
            store.update.assert_not_called()                             # solo informe: no escribe
            self.assertEqual(tot["bajas"], 1)
            store, _ = self.repaso(True, kader)
        tabla, fila = store.update.call_args.args
        self.assertEqual((tabla, store.update.call_args.kwargs), ("players", {"id": "p1"}))
        self.assertEqual((fila["fm_team_name"], fila["current_team_id"], fila["sd_league_code"]), ("Without Club", None, None))

    def test_plantilla_a_medias_no_da_bajas(self):
        store, tot = self.repaso(True, self.KADER)
        store.update.assert_not_called()
        self.assertEqual((tot["bajas"], tot["no_leidos"]), (0, 1))

    def test_alta(self):
        kader = [{"sd_id": 12, "slug": "x", "name": "Dos"}] + [{"sd_id": 11, "slug": "x", "name": "Uno"}] * 11
        with mock.patch.multiple(ps, descargar=mock.DEFAULT, vincular=mock.DEFAULT) as m:
            tablas_equipo = mock.patch.object(ps.Repaso, "equipo_de", return_value="t9")
            with tablas_equipo, mock.patch.object(ps, "senales_fichajes", return_value={1: ["alta"]}):
                store, tot = self.repaso(True, kader)
        self.assertEqual((tot["altas"], tot["bajas"]), (1, 0))
        self.assertEqual(m["descargar"].call_args.kwargs["solo_clubes"], {1})
        store.update.assert_called_once_with("players", {"current_team_id": "t9"}, id="p2")
        m["vincular"].assert_called_once()


if __name__ == "__main__":
    unittest.main()
