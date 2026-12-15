"""
pipeline/demarcacion_manual.py
Demarcación fijada a mano desde /players (players.manual_overrides.primary_position). Manda sobre la calculada
con los partidos de Opta y sobre la del Excel de Wyscout: la jugadora se puntúa con la plantilla y contra las
jugadoras de esa demarcación en su liga, y el pipeline no la vuelve a pisar.

PATCH /api/players/[id]/position guarda la demarcación y la marca como pendiente (manual_overrides.position_pending);
el pipeline automático (pipeline.yml) las recalcula todas de una vez:
    python -m pipeline.demarcacion_manual --pendientes     # todas las pendientes, cada liga-temporada una vez
    python -m pipeline.demarcacion_manual <player_id>      # una jugadora, al momento
"""

import argparse
import json
import logging
import sys
from typing import Any, Dict, Optional

import pandas as pd

from .positions import get_grupo_demarcacion
from .storage import Store, get_supabase_client

logger = logging.getLogger("demarcacion_manual")
DEMARCACIONES = {'Portero', 'Lateral Derecho', 'Lateral Izquierdo', 'Central Derecho', 'Central Izquierdo',
                 'Mediocentro Defensivo', 'Mediocentro', 'Mediapunta', 'Extremo Derecho', 'Extremo Izquierdo',
                 'Delantero'}


def demarcaciones_manuales(store: Store) -> Dict[str, str]:
    """{player_id: demarcación} de las fichas con la demarcación fijada a mano."""
    if not store.client:
        return {}
    out = {}
    for p in store.select_all("players", "id,manual_overrides", no_nulo="manual_overrides->>primary_position"):
        dem = (p.get("manual_overrides") or {}).get("primary_position")
        if dem in DEMARCACIONES:
            out[p["id"]] = dem
    return out


def aplicar(df: pd.DataFrame, manuales: Optional[Dict[str, str]]) -> pd.DataFrame:
    """Tabla de temporada (una fila por jugadora): demarcación y grupo manuales donde los haya. `_manual` hace que
    la nota clave use solo la plantilla de esa demarcación (sin mezclar las de otras posiciones jugadas)."""
    if df.empty or not manuales or "player_id" not in df.columns:
        return df
    mask = df["player_id"].isin(manuales.keys())
    if not mask.any():
        return df
    df = df.copy()
    dems = df.loc[mask, "player_id"].map(manuales)
    df.loc[mask, "demarcacion"] = dems
    df.loc[mask, "grupo_demarcacion"] = dems.map(get_grupo_demarcacion)
    df["_manual"] = mask
    return df


def recalcular_pares(store: Store, pares) -> Dict[str, Any]:
    """Vuelve a puntuar, con el motor real, las ligas-temporada dadas [(competition_id, season_id)]: Wyscout por
    competición (todas sus temporadas) y Opta por temporada desde la caché de partidos. Cada una una sola vez."""
    from .ingest import IngestionPipeline
    from .wyscout_ligas import recalcular_notas

    pares = sorted(set(pares))
    comps = {c["id"]: c for c in store.select_all("competitions", "id,name,country")}
    hechas, fallidas, pipe = [], [], None
    for cid in sorted({c for c, _ in pares if c.startswith("wyscout-")}):
        try:
            recalcular_notas(store, cid)
            hechas.append(cid)
        except Exception as e:
            logger.exception(f"{cid}: {e}")
            fallidas.append(cid)
    for cid, sid in pares:
        if cid.startswith("wyscout-"):
            continue
        try:
            cache = store.load_match_cache(sid)
            if cache.empty:
                logger.warning(f"{cid} {sid}: sin caché de partidos, no se recalcula")
                continue
            pipe = pipe or IngestionPipeline(skip_photos=True)
            comp = {**comps.get(cid, {"id": cid}), "id": cid, "season_id": sid}
            pipe.recalcular_temporada(comp, cache, {}, actualizar_jugadoras=False)
            hechas.append(f"{cid}/{sid}")
        except Exception as e:
            logger.exception(f"{cid}/{sid}: {e}")
            fallidas.append(f"{cid}/{sid}")
    return {"recalculadas": hechas, "fallidas": fallidas}


def _pares_de(store: Store, player_ids) -> Dict[str, set]:
    """{player_id: {(competition_id, season_id)}} de sus estadísticas de temporada."""
    out: Dict[str, set] = {pid: set() for pid in player_ids}
    ids = list(player_ids)
    for i in range(0, len(ids), 50):
        filas = (store.client.table("player_season_stats").select("player_id,competition_id,season_id")
                 .in_("player_id", ids[i:i + 50]).execute().data or [])
        for f in filas:
            out[f["player_id"]].add((f["competition_id"], f["season_id"]))
    return out


def recalcular_jugadora(store: Store, player_id: str) -> Dict[str, Any]:
    """Una jugadora: recalcula cada liga-temporada en la que tiene estadísticas (la nota depende de toda la liga)."""
    return {"player_id": player_id, **recalcular_pares(store, _pares_de(store, [player_id])[player_id])}


def procesar_pendientes(store: Store) -> Dict[str, Any]:
    """Demarcaciones cambiadas a mano en /players y pendientes de recalcular (manual_overrides.position_pending):
    recalcula de una vez todas sus ligas-temporada (cada una una sola vez) y quita la marca a las que han quedado
    bien. Si la marca cambió mientras tanto (otro cambio de demarcación), se deja para la siguiente vez."""
    if not store.client:
        return {"pendientes": 0}
    marcas = {}
    for p in store.select_all("players", "id,manual_overrides", no_nulo="manual_overrides->>position_pending"):
        o = p.get("manual_overrides") or {}
        if o.get("position_pending"):
            marcas[p["id"]] = o["position_pending"]
    if not marcas:
        logger.info("Sin demarcaciones pendientes")
        return {"pendientes": 0}
    por_jugadora = _pares_de(store, marcas.keys())
    logger.info(f"{len(marcas)} demarcaciones pendientes en {len(set().union(*por_jugadora.values()))} ligas-temporada")
    res = recalcular_pares(store, set().union(*por_jugadora.values()))
    fallidas = set(res["fallidas"])
    hechas = []
    for pid, marca in marcas.items():
        if any(c in fallidas or f"{c}/{s}" in fallidas for c, s in por_jugadora[pid]):
            continue
        fila = store.client.table("players").select("manual_overrides").eq("id", pid).single().execute().data or {}
        o = dict(fila.get("manual_overrides") or {})
        if o.get("position_pending") != marca:
            continue
        o.pop("position_pending", None)
        store.client.table("players").update({"manual_overrides": o}).eq("id", pid).execute()
        hechas.append(pid)
    return {"pendientes": len(marcas), "aplicadas": len(hechas), **res}


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s", stream=sys.stderr)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("player_id", nargs="?")
    ap.add_argument("--pendientes", action="store_true", help="Recalcular todas las demarcaciones pendientes")
    a = ap.parse_args()
    if not a.pendientes and not a.player_id:
        ap.error("indica un player_id o --pendientes")
    store = Store(get_supabase_client())
    res = procesar_pendientes(store) if a.pendientes else recalcular_jugadora(store, a.player_id)
    print(json.dumps(res, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
