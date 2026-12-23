"""
pipeline/extras_v2.py
Datos por partido que necesita Scoring v2 (SPEC_SCORING_V2) y que no guarda player_season_stats. Solo ligas de Opta.

  · % con aciertos e intentos reales (§3.4): la media por partido contaba como 0 % los partidos sin ningún intento
    (duelos aéreos: 55–69 % de los partidos; pases largos: 27–39 %).
  · Porteras (§3.3): xGOT recibido y goles encajados, contados con los mismos tiros (pipeline/psxg.py).
  · Rachas de ceros (§3.2): 5+ partidos seguidos a 0 en una métrica que casi nunca es 0 en un partido.

Vive aparte (Storage app-cache/scoring-v2/partidos.jsonl.gz), así que las notas actuales no cambian. Incremental: solo
descarga los partidos que faltan. Lo lee scripts/recompute_scores_v2.mjs.

  python -m pipeline.extras_v2 [--local archivo.jsonl.gz] [--hilos 6]
"""

import argparse
import gzip
import json
import logging
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List

from .psxg import MODELO_PATH, tiros_a_puerta, xgot

logger = logging.getLogger(__name__)
BUCKET, RUTA = 'app-cache', 'scoring-v2/partidos.jsonl.gz'

# Orden fijo de los conteos de cada jugadora. Lo repite src/lib/scoringV2/extras.ts (CAMPOS): cambiar los dos.
CAMPOS = ['duelWon', 'duelLost', 'aerialWon', 'aerialLost', 'accurateCrossNocorner', 'totalCrossNocorner',
          'accurateLongBalls', 'totalLongBalls', 'accuratePass', 'totalPass', 'successfulFinalThirdPasses',
          'accurateFwdZonePass', 'goodHighClaim', 'totalHighClaim', 'accurateLaunches', 'saves']


def _f(v) -> float:
    try:
        return float(v)
    except (TypeError, ValueError):
        return 0.0


def resumen_partido(match_events, match_stats) -> Dict[str, Any]:
    """{'tiros': tiros a puerta, 'jug': [[id, equipo, minutos, suplente, portera, encajados, propia puerta, conteos…]]}"""
    jug: List[list] = []
    for t in ((match_stats or {}).get('liveData') or {}).get('lineUp', []) or []:
        for p in t.get('player', []) or []:
            s = {x.get('type'): x.get('value') for x in p.get('stat', []) or []}
            mins = _f(s.get('minsPlayed'))
            if mins <= 0:
                continue
            pos, sub = p.get('position'), p.get('subPosition')
            jug.append([p.get('playerId'), t.get('contestantId'), int(mins), int(pos == 'Substitute'),
                        int('Goalkeeper' in (pos, sub)), int(_f(s.get('goalsConceded'))), int(_f(s.get('ownGoalsConceded')))]
                       + [int(_f(s.get(c))) for c in CAMPOS])
    return {'ev': bool(match_events), 'tiros': tiros_a_puerta(match_events), 'jug': jug}


def actualizar(store, api, previos: Dict[str, dict], hilos: int = 6, guardar=None) -> Dict[str, dict]:
    """Añade a `previos` los partidos con datos que faltan. Los que ya no existen en `matches` se quitan."""
    vivos = {m['id']: m for m in store.select_all('matches', 'id,competition_id,season_id,match_date,has_stats')
             if m.get('has_stats') and not str(m['competition_id']).startswith('wyscout')}
    out = {k: v for k, v in previos.items() if k in vivos and v.get('jug')}
    faltan = [m for k, m in vivos.items() if k not in out]
    logger.warning('Scoring v2: %d partidos guardados, %d por descargar', len(out), len(faltan))

    def uno(m):
        r = resumen_partido(api.get_match_events(m['id']), api.get_match_stats(m['id']))
        return {'id': m['id'], 'comp': m['competition_id'], 'season': m['season_id'], 'fecha': m['match_date'], **r}

    with ThreadPoolExecutor(hilos) as pool:
        for i, r in enumerate(pool.map(uno, faltan), 1):
            if r['jug']:  # sin estadísticas (fallo de red): se reintenta en la siguiente ejecución
                out[r['id']] = r
            if i % 250 == 0:
                logger.warning('%d / %d', i, len(faltan))
                if guardar:
                    guardar(out)
    return out


def leer(datos: bytes) -> Dict[str, dict]:
    return {r['id']: r for r in map(json.loads, gzip.decompress(datos).decode().splitlines())}


def escribir(partidos: Dict[str, dict]) -> bytes:
    if MODELO_PATH.exists():  # siempre con el modelo actual: al reentrenarlo cambian todos a la vez
        for r in partidos.values():
            for t in r['tiros']:
                p = xgot(t)
                t['p'] = None if p is None else round(p, 4)
    return gzip.compress('\n'.join(json.dumps(r, separators=(',', ':')) for r in partidos.values()).encode())


def main():
    from dotenv import load_dotenv
    from .adapter import OptaSDAPIAdapter
    from .storage import Store, get_supabase_client
    load_dotenv(Path(__file__).parent.parent / '.env.local')
    ap = argparse.ArgumentParser()
    ap.add_argument('--local', type=Path, help='leer y guardar en este archivo en vez de en Storage')
    ap.add_argument('--hilos', type=int, default=6)
    a = ap.parse_args()
    client = get_supabase_client()
    if a.local:
        previos = leer(a.local.read_bytes()) if a.local.exists() else {}
        guardar = lambda p: a.local.write_bytes(escribir(p))
    else:
        # Un fallo de lectura no puede acabar en un archivo a medias: solo "no existe" cuenta como vacío
        try:
            previos = leer(client.storage.from_(BUCKET).download(RUTA))
        except Exception as e:
            if 'not found' not in str(e).lower() and '404' not in str(e):
                raise
            previos = {}
        guardar = lambda p: client.storage.from_(BUCKET).upload(
            RUTA, escribir(p), {'content-type': 'application/gzip', 'upsert': 'true', 'cache-control': '0'})
    final = actualizar(Store(client), OptaSDAPIAdapter(), previos, a.hilos, guardar)
    guardar(final)
    logger.warning('Guardados %d partidos', len(final))


if __name__ == '__main__':
    logging.basicConfig(level=logging.ERROR, format='%(message)s')
    logger.setLevel(logging.WARNING)
    main()
