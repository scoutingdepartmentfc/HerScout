"""xA: el modelo se entrenó con el xA de Opta, que valora todos los pases completados (no solo los pases clave)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from pipeline.events import events_to_dataframe
from pipeline.xg_model import aplicar_xg_xa


def _pase(eid, outcome, clave=False, tipo=1):
    q = [{'qualifierId': 140, 'value': '92'}, {'qualifierId': 141, 'value': '50'}, {'qualifierId': 212, 'value': '15'}]
    if clave:
        q.append({'qualifierId': 210, 'value': '15'})
    return {'eventId': eid, 'typeId': tipo, 'periodId': 1, 'timeMin': 1, 'timeSec': eid, 'contestantId': 'A',
            'playerId': 'p', 'playerName': 'P', 'outcome': outcome, 'x': 80, 'y': 40, 'qualifier': q}


class XaEnTodosLosPases(unittest.TestCase):
    def setUp(self):
        eventos = [_pase(1, 1), _pase(2, 1, clave=True), _pase(3, 0), _pase(4, 1, tipo=61)]
        df = aplicar_xg_xa(events_to_dataframe({'matchInfo': {'id': 'm'}, 'liveData': {'event': eventos}}))
        self.xa = df.set_index('EventId')['Expected Assist']

    def test_pase_completado_sin_remate_suma_igual_que_el_pase_clave(self):
        self.assertGreater(self.xa[1], 0)
        self.assertAlmostEqual(self.xa[1], self.xa[2])

    def test_pase_fallado_y_otros_eventos_no_suman(self):
        self.assertEqual(self.xa[3], 0)
        self.assertEqual(self.xa[4], 0)


if __name__ == '__main__':
    unittest.main()
