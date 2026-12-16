"""Cortes de conexión con la BD: se reintenta lo que se puede repetir (leer, update, delete) y nada más."""
import unittest
from unittest.mock import MagicMock, patch

import httpx

from pipeline.storage import REINTENTOS_BD, Store


def store_con(efectos):
    q = MagicMock()
    q.eq.return_value = q
    q.execute.side_effect = efectos
    client = MagicMock()
    client.table.return_value.update.return_value = q
    client.table.return_value.delete.return_value = q
    return Store(client), q


@patch("pipeline.storage.time.sleep")
class ReintentosBD(unittest.TestCase):
    corte = httpx.WriteError("[Errno 104] Connection reset by peer")

    def test_update_y_delete_se_recuperan_de_un_corte(self, _):
        for op in (lambda s: s.update("players", {"a": 1}, id="x"), lambda s: s.delete("players", id="x")):
            store, q = store_con([self.corte, MagicMock()])
            op(store)
            self.assertEqual(q.execute.call_count, 2)

    def test_si_no_vuelve_la_conexion_falla(self, _):
        store, q = store_con([self.corte] * REINTENTOS_BD)
        with self.assertRaises(httpx.WriteError):
            store.update("players", {"a": 1}, id="x")
        self.assertEqual(q.execute.call_count, REINTENTOS_BD)

    def test_un_error_de_la_consulta_no_se_reintenta(self, _):
        store, q = store_con([ValueError("columna que no existe")])
        with self.assertRaises(ValueError):
            store.update("players", {"a": 1}, id="x")
        self.assertEqual(q.execute.call_count, 1)


if __name__ == "__main__":
    unittest.main()
