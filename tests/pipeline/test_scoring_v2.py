"""Scoring v2 (§3.3): tiros a puerta, xGOT propio y resumen de partido."""
import unittest

from pipeline.extras_v2 import CAMPOS, escribir, leer, resumen_partido
from pipeline.psxg import tiros_a_puerta, xgot


def ev(tipo, **q):
    ids = {'gy': 102, 'gz': 103, 'pen': 9, 'propia': 28, 'bloq': 82}
    return {'typeId': tipo, 'periodId': q.pop('periodo', 1), 'contestantId': 'B', 'timeMin': 10, 'x': q.pop('x', 90), 'y': q.pop('y', 50),
            'qualifier': [{'qualifierId': ids[k], 'value': v} for k, v in q.items()]}


class TestPsxg(unittest.TestCase):
    def test_solo_tiros_a_puerta(self):
        evs = [ev(15, gy='50', gz='10'), ev(16, gy='54', gz='30'), ev(15, bloq=None, gy='50', gz='5'), ev(16, propia=None),
               ev(13, gy='60', gz='10'), ev(16, pen=None, gy='46', gz='3', periodo=5)]
        self.assertEqual([t['gol'] for t in tiros_a_puerta({'liveData': {'event': evs}})], [0, 1])

    def test_modelo(self):
        t = tiros_a_puerta({'liveData': {'event': [ev(15, gy='50', gz='15'), ev(15, gy='54.5', gz='3'), ev(15, gy='54.5', gz='3', x=70),
                                                   ev(16, pen=None, gy='50', gz='15'), ev(15)]}})
        centro, palo, lejos, penalti, sin = map(xgot, t)
        self.assertLess(centro, palo)
        self.assertLess(lejos, palo)
        self.assertTrue(0.7 < penalti < 0.95)
        self.assertIsNone(sin)

    def test_resumen_ida_y_vuelta(self):
        st = {'liveData': {'lineUp': [{'contestantId': 'A', 'player': [
            {'playerId': 'k', 'position': 'Substitute', 'subPosition': 'Goalkeeper', 'stat': [{'type': 'minsPlayed', 'value': '30'}, {'type': 'goalsConceded', 'value': '1'}, {'type': 'duelWon', 'value': '2'}]},
            {'playerId': 'no', 'position': 'Substitute', 'stat': []}]}]}}
        r = resumen_partido({'liveData': {'event': [ev(16, gy='50', gz='10')]}}, st)
        self.assertEqual(r['jug'], [['k', 'A', 30, 1, 1, 1, 0, 2] + [0] * (len(CAMPOS) - 1)])
        self.assertIn('p', leer(escribir({'m': {'id': 'm', **r}}))['m']['tiros'][0])


if __name__ == '__main__':
    unittest.main()
