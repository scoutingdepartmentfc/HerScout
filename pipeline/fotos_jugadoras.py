"""
pipeline/fotos_jugadoras.py
Fotos de jugadoras buscando por nombre (no por plantilla), por orden de preferencia:
1. FotMob (jugadoras de la liga y buscador: nombre + club) → {id}.png
2. Soccerdonna (buscador: nombre + club + edad)            → {id}_sd.jpg
3. Opta (foto oficial por equipo)                 → {id}_opta.jpg

Uso suelto:
    python -m pipeline.fotos_jugadoras [--comp-id ID] [--refresh-photos]
"""

import argparse
import logging
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

from . import fotos_365
from .config import BUCKET_PLAYER_PHOTOS, COMPETITIONS_CONFIG, FOTMOB_PLAYER_IMG
from .photos import FotMobClient
from .soccerdonna import SDClient, buscar_jugadora
from .storage import Store, get_supabase_client

logger = logging.getLogger("fotos_jugadoras")
LOTE = 25
DEFAULT_BATCH_LIMIT = int(os.environ.get("PHOTO_BATCH_LIMIT", "450"))
DEFAULT_COOLDOWN_DAYS = int(os.environ.get("PHOTO_COOLDOWN_DAYS", "30"))
DEFAULT_MAX_SECONDS = int(os.environ.get("PHOTO_MAX_SECONDS", "2400"))


def es_foto_fotmob(photo_url: Any) -> bool:
    return bool(photo_url) and re.search(r"/[^/_]+\.png(\?|$)", str(photo_url)) is not None


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def sincronizar_fotos_jugadoras(store: Store, fotmob: FotMobClient, sd: SDClient,
                                jugadoras: List[Dict[str, Any]], clubes: Dict[str, str],
                                refrescar: bool = False, liga_fotmob: Optional[int] = None,
                                solo_fotmob: bool = False,
                                max_jugadoras: Optional[int] = DEFAULT_BATCH_LIMIT,
                                cooldown_days: int = DEFAULT_COOLDOWN_DAYS,
                                max_seconds: int = DEFAULT_MAX_SECONDS) -> Dict[str, int]:
    """`jugadoras`: filas de players (id, name, match_name, first_name, last_name, birth_date, photo_url, current_team_id).
    `clubes`: {team_id: nombre}. Sin `refrescar` solo se buscan las que no tienen foto de FotMob.
    `solo_fotmob`: sin foto en FotMob la jugadora se queda sin foto (no se usa Soccerdonna ni Opta).
    Procesa en lotes con cooldown (`photo_checked_at`) y tope de tiempo para no exceder el timeout de CI."""
    totales = {"soccerdonna": 0, "fotmob": 0, "api_football": 0, "sofascore": 0, "365scores": 0, "opta": 0, "sin_foto": 0}
    filas: List[Dict[str, Any]] = []
    fotmob.cargar_asignados(store)

    cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=cooldown_days)).isoformat()
    pendientes: List[Dict[str, Any]] = []
    for p in jugadoras:
        actual = p.get("photo_url")
        if es_foto_fotmob(actual) and not refrescar:
            continue
        checked_at = p.get("photo_checked_at")
        if not refrescar and checked_at and str(checked_at) > cutoff_iso:
            continue
        pendientes.append(p)

    # Prioridad: nunca comprobadas (photo_checked_at NULL) primero, luego las más antiguas
    pendientes.sort(key=lambda p: (0 if not p.get("photo_checked_at") else 1, str(p.get("photo_checked_at") or "")))
    if max_jugadoras and max_jugadoras > 0 and not refrescar:
        pendientes = pendientes[:max_jugadoras]

    started = time.monotonic()
    for n, p in enumerate(pendientes, 1):
        if max_seconds > 0 and (time.monotonic() - started) >= max_seconds:
            logger.info(f"    Fotos: límite de tiempo ({max_seconds}s) alcanzado en {n - 1}/{len(pendientes)}")
            break
        actual = p.get("photo_url")
        club = clubes.get(p.get("current_team_id"))
        url, fuente, fm_id = None, None, None

        # 1) Puente determinista Reep (o fotmob_id ya conocido) antes de búsqueda heurística
        reep_fm = p.get("fotmob_id")
        if not reep_fm:
            from .reep import get_reep_index
            resolved = get_reep_index().resolve_player(p, "fotmob")
            if resolved and resolved.isdigit():
                reep_fm = int(resolved)
        if reep_fm and fotmob.libre(reep_fm, p["id"]):
            img = fotmob.image(FOTMOB_PLAYER_IMG.format(id=int(reep_fm)))
            if img:
                url = store.upload(BUCKET_PLAYER_PHOTOS, f"{p['id']}.png", img, "image/png")
                fuente, fm_id = "fotmob", int(reep_fm)

        # 2) Fallback heurístico en FotMob
        if not url:
            m = fotmob.buscar_jugador(p, club, liga_fotmob)
            if m:
                img = fotmob.image(FOTMOB_PLAYER_IMG.format(id=m["id"]))
                url = store.upload(BUCKET_PLAYER_PHOTOS, f"{p['id']}.png", img, "image/png") if img else None
                fuente, fm_id = "fotmob", (int(m["id"]) if img else None)

        # 3) Fallback vía Reep → API-Football y Sofascore
        if not url:
            from .reep import get_reep_index
            import urllib.request
            idx = get_reep_index()
            for prov, tpl in (
                ("api_football", "https://media.api-sports.io/football/players/{id}.png"),
                ("sofascore", "https://img.sofascore.com/api/v1/player/{id}/image"),
            ):
                ext_id = idx.resolve_player(p, prov)
                if ext_id:
                    try:
                        req = urllib.request.Request(tpl.format(id=ext_id), headers={"User-Agent": "Mozilla/5.0"})
                        with urllib.request.urlopen(req, timeout=10) as resp:
                            img = resp.read()
                        if img and len(img) > 500:
                            url = store.upload(BUCKET_PLAYER_PHOTOS, f"{p['id']}.png", img, "image/png")
                            if url:
                                fuente = prov
                                break
                    except Exception:
                        pass

        # Sin FotMob: se conserva la de Soccerdonna/Opta que ya tuviera
        if not url and actual and not refrescar:
            continue
        if not url:
            url, fuente = fotos_365.subir_foto(store, p, club), "365scores"
        if not url and solo_fotmob:
            totales["sin_foto"] += 1
            continue

        if not url:
            c = buscar_jugadora(sd, p, club)
            if c and c.get("foto"):
                img = sd.image(c["foto"])
                url = store.upload(BUCKET_PLAYER_PHOTOS, f"{p['id']}_sd.jpg", img, "image/jpeg") if img else None
                fuente = "soccerdonna"
        if not url:
            url = fotmob.subir_foto_opta(store, p["id"], (p.get("current_team_id"),))
            fuente = "opta"

        if url:
            # ?v= evita que el navegador muestre la foto anterior guardada en la misma ruta
            filas.append({"id": p["id"], "name": p["name"], "photo_url": f"{url}?v={int(time.time())}",
                          "photo_updated_at": now_iso(), "photo_checked_at": now_iso(), "fotmob_id": fm_id})
            totales[fuente] += 1
        else:
            filas.append({"id": p["id"], "name": p["name"], "photo_checked_at": now_iso()})
            totales["sin_foto"] += 1
        if len(filas) >= LOTE:
            store.upsert("players", filas)
            filas = []
            logger.info(f"    Fotos: {n}/{len(pendientes)} revisadas {totales}")
    if filas:
        store.upsert("players", filas)
    return totales


def jugadoras_objetivo(store: Store, comps: List[Dict[str, Any]]):
    """Jugadoras de los equipos de `comps` (sin equipo actual: el de su última temporada) y {team_id: nombre}."""
    from .storage import dorsales_actuales
    comp_ids = {c["id"] for c in comps}
    clubes = {t["id"]: t["name"] for t in store.select_all("teams", "id,name,competition_id")
              if t.get("competition_id") in comp_ids}
    ultimo = {}
    orden = {c["season_id"]: i for i, c in enumerate(comps)}
    filas = store.select_all("squad_members", "player_id,team_id,season_id") + \
        store.select_all("player_season_stats", "player_id,team_id,season_id")
    for r in sorted(filas, key=lambda r: orden.get(r["season_id"], -1)):
        if r.get("team_id"):
            ultimo[r["player_id"]] = r["team_id"]
    dorsales = dorsales_actuales(store, comps)
    jugadoras = []
    for p in store.select_all("players", "id,name,match_name,first_name,last_name,birth_date,place_of_birth,photo_url,"
                                  "photo_checked_at,current_team_id,country,citizenship,fotmob_id"):
        p["shirt_number"] = dorsales.get(p["id"])
        p["current_team_id"] = p.get("current_team_id") if p.get("current_team_id") in clubes else ultimo.get(p["id"])
        if p["current_team_id"] in clubes:
            jugadoras.append(p)
    return jugadoras, clubes


def jugadoras_sin_club_sin_foto(store: Store, ids: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    """Jugadoras sin foto y sin club actual (agentes libres, o solo en plantillas de temporadas o copas antiguas).
    jugadoras_objetivo() solo mira las de los equipos de las competiciones actuales, así que estas nunca se buscaban.
    Sin club, buscar_jugador() solo las confirma con la fecha de nacimiento y un nombre muy parecido."""
    filas = store.select_all("players", "id,name,match_name,first_name,last_name,birth_date,place_of_birth,photo_url,"
                                        "photo_checked_at,current_team_id,country,citizenship,fotmob_id")
    return [p for p in filas if not p.get("photo_url") and not p.get("current_team_id")
            and p.get("birth_date") and (not ids or p["id"] in ids)]


def fotos_sin_club(store: Store, limit: Optional[int] = None) -> Dict[str, int]:
    """Paso del proceso semanal: foto para las jugadoras sin foto y sin club actual."""
    jugadoras = jugadoras_sin_club_sin_foto(store)[:limit]
    logger.info(f"Fotos (sin club): {len(jugadoras)} jugadoras")
    res = sincronizar_fotos_jugadoras(store, FotMobClient(), SDClient(), jugadoras, {})
    logger.info(f"Fotos (sin club) completado: {res}")
    return res


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
    parser = argparse.ArgumentParser(description="Fotos de jugadoras por nombre: FotMob > Soccerdonna > Opta")
    parser.add_argument("--comp-id", type=str, default=None)
    parser.add_argument("--refresh-photos", action="store_true", help="Volver a buscar todas las fotos")
    parser.add_argument("--sin-club", action="store_true", help="Jugadoras sin foto y sin club actual (agentes libres)")
    parser.add_argument("--id", action="append", default=None, help="Con --sin-club: solo estas jugadoras")
    parser.add_argument("--limit", type=int, default=DEFAULT_BATCH_LIMIT, help="Máximo de jugadoras por lote (0 = sin límite)")
    args = parser.parse_args()
    from .storage import competiciones_objetivo
    store = Store(get_supabase_client())
    if args.sin_club:
        if args.id:
            jugadoras = jugadoras_sin_club_sin_foto(store, args.id)
            logger.info(f"Fotos completado: {sincronizar_fotos_jugadoras(store, FotMobClient(), SDClient(), jugadoras, {})}")
        else:
            fotos_sin_club(store)
        return
    comps = [c for c in competiciones_objetivo(store) if not args.comp_id or c["id"] == args.comp_id]
    jugadoras, clubes = jugadoras_objetivo(store, comps)
    if not jugadoras:
        activas = {l["code"] for l in store.select_all("sd_leagues", "code,enabled") if l.get("enabled")}
        todas_p = store.select_all(
            "players",
            "id,name,match_name,first_name,last_name,birth_date,place_of_birth,photo_url,photo_checked_at,current_team_id,country,citizenship,fotmob_id,sd_league_code",
        )
        jugadoras = [p for p in todas_p if p.get("sd_league_code") in activas]
        equipos = store.select_all("teams", "id,name")
        clubes = {t["id"]: t["name"] for t in equipos}
    logger.info(f"Fotos: {len(jugadoras)} jugadoras")
    fotmob_comp_id = comps[-1]["fotmob_id"] if comps else None
    logger.info(f"Fotos completado: {sincronizar_fotos_jugadoras(store, FotMobClient(), SDClient(), jugadoras, clubes, args.refresh_photos, fotmob_comp_id, max_jugadoras=args.limit)}")
    try:
        from . import recortar_fotos
        recortar_fotos.main()
    except Exception as exc:
        logger.warning(f"Recorte/fondo de fotos omitido: {exc}")


if __name__ == "__main__":
    main()
