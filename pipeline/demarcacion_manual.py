"""
pipeline/demarcacion_manual.py
Demarcación fijada a mano desde /players (players.manual_overrides.primary_position). Manda sobre la calculada
con los partidos de Opta y sobre la del Excel de Wyscout: la jugadora se puntúa con la plantilla y contra las
jugadoras de esa demarcación en su liga, y el pipeline no la vuelve a pisar.

Uso (lo lanza PATCH /api/players/[id]/position tras guardar la demarcación):
    python -m pipeline.demarcacion_manual <player_id>      # recalcula sus ligas-temporada con el motor real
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
    for p in store.select_all("players", "id,manual_overrides"):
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


def recalcular_jugadora(store: Store, player_id: str) -> Dict[str, Any]:
    """Vuelve a puntuar, con el motor real, cada liga-temporada en la que tiene estadísticas (la nota depende de
    toda la liga: z frente a las jugadoras de su demarcación)."""
    from .ingest import IngestionPipeline
    from .wyscout_ligas import recalcular_notas

    filas = store.select_all("player_season_stats", "competition_id,season_id", player_id=player_id)
    pares = sorted({(f["competition_id"], f["season_id"]) for f in filas})
    comps = {c["id"]: c for c in store.select_all("competitions", "id,name,country")}
    hechas, pipe = [], None
    for cid in sorted({c for c, _ in pares if c.startswith("wyscout-")}):
        recalcular_notas(store, cid)
        hechas.append(cid)
    for cid, sid in pares:
        if cid.startswith("wyscout-"):
            continue
        cache = store.load_match_cache(sid)
        if cache.empty:
            logger.warning(f"{cid} {sid}: sin caché de partidos, no se recalcula")
            continue
        pipe = pipe or IngestionPipeline(skip_photos=True)
        comp = {**comps.get(cid, {"id": cid}), "id": cid, "season_id": sid}
        pipe.recalcular_temporada(comp, cache, {}, actualizar_jugadoras=False)
        hechas.append(f"{cid}/{sid}")
    return {"player_id": player_id, "recalculadas": hechas}


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s", stream=sys.stderr)
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("player_id")
    a = ap.parse_args()
    print(json.dumps(recalcular_jugadora(Store(get_supabase_client()), a.player_id), ensure_ascii=False), flush=True)


if __name__ == "__main__":
    main()
