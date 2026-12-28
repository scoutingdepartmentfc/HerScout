"""Página de últimos fichajes de Soccerdonna (pipeline/fichajes.py)."""
import unittest

from pipeline.fichajes import fila_traspaso, leer_fichajes, temporada, url_fichajes
from pipeline.soccerdonna import _id_traspaso


def club(cid, nombre):
    return (f'<td class="al"><a href="/en/x/startseite/verein_{cid}.html"  title="-"><img src="https://www.soccerdonna.de/'
            f'static/bilder_sd/wappen/{cid}.png" /></a><a href="/en/x/startseite/verein_{cid}.html" class="s10"  title="{nombre}">'
            f'{nombre[:6]} ...</a></td>')


def fila(sid, nombre, a, b, importe, fecha, cesion=False):
    return (f'<tr class="hell"><td><a href="/en/y/profil/spieler_{sid}.html" class=" s10 fb" title="{nombre}">{nombre}</a>'
            f'{"<b>*</b>" if cesion else ""}</td>{club(*a)}{club(*b)}<td class="ar wsnw">\n {importe} \n</td>'
            f'<td class="ar">{fecha}</td></tr>')


HTML = ("<table>" + fila(94421, "Taylor Warren", (15912, "Brighton &amp; Hove Albion U19"), (932, "Brighton &amp; Hove Albion"), "-", "30.11.2026")
        + fila(97436, "Ebonie Locke", (4112, "Hearts"), (65, "Birmingham City"), "-", "15.10.2026", True)
        + fila(35762, "Gift Monday", (5028, "Washington Spirit"), (14389, "Boston Legacy FC"), "446.000 €", "08.10.2026")
        + fila(1, "Sin Fecha", (1, "A"), (2, "B"), "-", "00.00.0000") + "</table>")


class TestFichajes(unittest.TestCase):
    def test_filas(self):
        a, b, c = leer_fichajes(HTML)
        self.assertEqual((a["sd_id"], a["sd_from"], a["sd_to"], a["date"], a["loan"]), (94421, 15912, 932, "2026-11-30", False))
        self.assertEqual(a["club_to"], "Brighton & Hove Albion")
        self.assertTrue(b["loan"])
        f = fila_traspaso(c, "p1")
        self.assertEqual((f["fee"], f["fee_text"], f["season"]), (446000, "446.000 €", "26/27"))
        self.assertEqual(f["tm_transfer_id"], _id_traspaso(35762, "2026-10-08", 5028, 14389))  # el mismo que en la ficha
        self.assertIsNone(fila_traspaso(a, "p2")["fee_text"])
        self.assertEqual(leer_fichajes(""), [])

    def test_url_y_temporada(self):
        self.assertEqual(url_fichajes("/en/nwsl/startseite/wettbewerb_NWSL.html"), "/en/nwsl/letztetransfers/wettbewerb_NWSL.html")
        self.assertIsNone(url_fichajes("/en/x/startseite/pokalwettbewerb_CL.html"))
        self.assertIsNone(url_fichajes(None))
        self.assertEqual((temporada("2027-01-01"), temporada("2026-07-01")), ("26/27", "26/27"))


if __name__ == "__main__":
    unittest.main()
