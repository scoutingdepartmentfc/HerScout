"""
pipeline/fichajes.py
Últimos fichajes de cada liga activa en /admin, de la página "Latest transfers" de Soccerdonna
(/en/<liga>/letztetransfers/wettbewerb_<código>.html, los 100 más recientes). Se guardan en player_transfers y los
lee el recuadro Moves del Hub. Una petición por liga: recoge a diario lo que las fichas (cada 30 días) aún no traen.

Uso:
    python -m pipeline.fichajes [--liga ENG1] [--dias 60] [--prueba]

Solo jugadoras que ya están en la base (players.sd_id) y solo traspasos nuevos: el id es el mismo que el de las
fichas (_id_traspaso), así que nunca se duplican ni se pisan.
"""

import argparse
import logging
import re
from datetime import date, timedelta
from html import unescape
from typing import Any, Dict, List, Optional

from . import traducciones as en
from .soccerdonna import SD_BADGE, SDClient, _euros, _fecha, _id_traspaso, _texto
from .storage import Store, get_supabase_client

logger = logging.getLogger("fichajes")
FRESCO_DIAS = 0.4  # la página cambia a diario


def url_fichajes(url_liga: Optional[str]) -> Optional[str]:
    """Página de últimos fichajes de una liga. None en copas, selecciones y ligas que no son de Soccerdonna."""
    if not url_liga or not re.search(r"^/\w\w/[^/]+/startseite/wettbewerb_\w+\.html$", url_liga):
        return None
    return url_liga.replace("/startseite/", "/letztetransfers/")


def temporada(fecha: str) -> str:
    """'2026-11-30' → '26/27' (de julio a junio, como en las fichas)."""
    a, m = int(fecha[:4]), int(fecha[5:7])
    ini = a if m >= 7 else a - 1
    return f"{ini % 100:02d}/{(ini + 1) % 100:02d}"


def leer_fichajes(html: str) -> List[Dict[str, Any]]:
    """Filas de la tabla: jugadora, club de origen, club de destino, importe y fecha. El asterisco es una cesión."""
    res = []
    for fila in re.split(r'<tr class="(?:hell|dunkel)">', html or "")[1:]:
        jug = re.search(r'/profil/spieler_(\d+)\.html"[^>]*title="([^"]+)"', fila)
        clubes = re.findall(r'/startseite/verein_(\d+)\.html"\s+class="s10"\s+title="([^"]*)"', fila)
        celdas = [_texto(c) for c in re.findall(r'<td class="ar[^"]*">(.*?)</td>', fila, re.S)]
        fecha = _fecha(celdas[-1]) if celdas else None
        if not jug or len(clubes) != 2 or not fecha:
            continue
        res.append({"sd_id": int(jug.group(1)), "name": unescape(jug.group(2)), "date": fecha,
                    "sd_from": int(clubes[0][0]), "club_from": unescape(clubes[0][1]).strip(),
                    "sd_to": int(clubes[1][0]), "club_to": unescape(clubes[1][1]).strip(),
                    "loan": bool(re.search(r">\s*\*\s*<", fila)), "fee_text": celdas[-2] if len(celdas) > 1 else None})
    return res


def fila_traspaso(t: Dict[str, Any], player_id: str) -> Dict[str, Any]:
    return {"tm_transfer_id": _id_traspaso(t["sd_id"], t["date"], t["sd_from"], t["sd_to"]), "player_id": player_id,
            "date": t["date"], "season": temporada(t["date"]),
            "club_from": en.club(t["club_from"]), "club_to": en.club(t["club_to"]),
            "club_from_badge_url": SD_BADGE.format(id=t["sd_from"]), "club_to_badge_url": SD_BADGE.format(id=t["sd_to"]),
            "fee": _euros(t["fee_text"]) if t["fee_text"] and "€" in t["fee_text"] else None,
            "fee_text": en.traspaso(t["fee_text"]), "loan": t["loan"], "upcoming": False}


def fichajes(store: Store, sd: SDClient, liga: Optional[str] = None, dias: int = 60, prueba: bool = False) -> int:
    desde = (date.today() - timedelta(days=dias)).isoformat()
    ligas = [l for l in store.select_all("sd_leagues", "code,name,url,enabled")
             if (l["code"] == liga if liga else l.get("enabled")) and url_fichajes(l.get("url"))]
    jugadoras = {int(p["sd_id"]): p["id"] for p in store.select_all("players", "id,sd_id") if p.get("sd_id")}
    filas: Dict[int, Dict[str, Any]] = {}
    fuera, vacias = set(), []
    for l in ligas:
        leidos = leer_fichajes(sd.get(url_fichajes(l["url"]), FRESCO_DIAS) or "")
        if not leidos:
            vacias.append(l["code"])
        for t in leidos:
            if t["date"] < desde:
                continue
            pid = jugadoras.get(t["sd_id"])
            if not pid:
                fuera.add(t["sd_id"])
                continue
            f = fila_traspaso(t, pid)
            filas[f["tm_transfer_id"]] = f
    ids = list(filas)
    ya = set()
    for i in range(0, len(ids), 100):
        r = store.client.table("player_transfers").select("tm_transfer_id").in_("tm_transfer_id", ids[i:i + 100]).execute()
        ya |= {int(x["tm_transfer_id"]) for x in r.data or []}
    nuevos = [f for k, f in filas.items() if k not in ya]
    if nuevos and not prueba:
        store.upsert("player_transfers", nuevos, on_conflict="tm_transfer_id")
    logger.info(f"Fichajes desde {desde}: {len(ligas)} ligas, {len(filas)} de jugadoras de la base, {len(nuevos)} nuevos"
                f"{' (prueba: no se guardan)' if prueba else ''}, {len(fuera)} jugadoras que no están en la base"
                f"{'; sin datos: ' + ', '.join(vacias) if vacias else ''}")
    if ligas and len(vacias) == len(ligas):  # la web ha cambiado o no responde: que se vea en la ejecución
        raise SystemExit("Fichajes: ninguna liga ha devuelto fichajes")
    return len(nuevos)


def main():
    parser = argparse.ArgumentParser(description="Últimos fichajes de Soccerdonna → player_transfers")
    parser.add_argument("--liga", help="Código de liga de Soccerdonna (ENG1...). Por defecto, las activas")
    parser.add_argument("--dias", type=int, default=60)
    parser.add_argument("--prueba", action="store_true", help="No guarda nada")
    a = parser.parse_args()
    fichajes(Store(get_supabase_client()), SDClient(), a.liga, a.dias, a.prueba)


if __name__ == "__main__":
    main()
