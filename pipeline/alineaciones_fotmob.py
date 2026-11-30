"""
pipeline/alineaciones_fotmob.py
Rellena `matches.lineups` en Supabase para partidos sin alineación Opta usando Reep + FotMob,
y guarda ratings (`player_match_scores`) y minutos/goles/asistencias (`player_match_stats`)
cuando FotMob los publica y no existen aún datos de Opta para ese partido.

Uso:
    python -m pipeline.alineaciones_fotmob [--limit 100]
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import time
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

from .reep import get_reep_index
from .storage import Store, get_supabase_client

logger = logging.getLogger("alineaciones_fotmob")

FOTMOB_MATCH_URL = "https://www.fotmob.com/api/matchDetails?matchId={id}"
FOTMOB_TEAM_URL = "https://www.fotmob.com/api/teams?id={id}"
API_FOOTBALL_LINEUPS_URL = "https://v3.football.api-sports.io/fixtures/lineups?fixture={id}"
API_FOOTBALL_PLAYERS_URL = "https://v3.football.api-sports.io/fixtures/players?fixture={id}"


def _fetch_api_football(url: str, api_key: str, timeout: int = 15) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(
            url,
            headers={"x-apisports-key": api_key, "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        logger.debug("Error API-Football %s: %s", url, exc)
        return None


def _api_football_to_lineups(
    lineups_resp: Dict[str, Any],
    players_resp: Optional[Dict[str, Any]],
    idx: Any,
    known_player_ids: set[str],
    match_meta: Dict[str, Any],
) -> Optional[Tuple[Dict[str, Any], List[Dict[str, Any]], List[Dict[str, Any]]]]:
    teams_lu = lineups_resp.get("response") or []
    if len(teams_lu) < 2:
        return None

    # Indexar ratings/stats por api_football player id si vino /fixtures/players
    pstats_by_afid: Dict[int, Dict[str, Any]] = {}
    for tb in (players_resp or {}).get("response") or []:
        for entry in tb.get("players") or []:
            af_pid = (entry.get("player") or {}).get("id")
            st = (entry.get("statistics") or [{}])[0]
            if af_pid:
                pstats_by_afid[int(af_pid)] = st

    score_rows: List[Dict[str, Any]] = []
    stat_rows: List[Dict[str, Any]] = []
    sides: Dict[str, Any] = {}

    for side_idx, (side_key, team_id_key) in enumerate((("home", "home_team_id"), ("away", "away_team_id"))):
        tb = teams_lu[side_idx]
        team_id = match_meta.get(team_id_key)
        players_out: List[Dict[str, Any]] = []

        def _add(item: Dict[str, Any], place: Optional[int], is_starter: bool) -> None:
            p = item.get("player") or {}
            af_pid = p.get("id")
            pid = idx.resolve("api_football", str(af_pid), "opta") if af_pid else None
            if not pid:
                pid = f"af_{af_pid}" if af_pid else None
            pos = (p.get("pos") or "Player") if is_starter else "Substitute"
            st = pstats_by_afid.get(int(af_pid)) if af_pid else None
            rating = None
            mins = 90 if is_starter else 0
            goals = assists = yellows = 0
            if st:
                games = st.get("games") or {}
                if games.get("minutes") is not None:
                    mins = int(games.get("minutes") or 0)
                try:
                    rv = float(games.get("rating"))
                    if 0.0 < rv <= 10.0:
                        rating = round(rv, 2)
                except (TypeError, ValueError):
                    pass
                goals = int((st.get("goals") or {}).get("total") or 0)
                assists = int((st.get("goals") or {}).get("assists") or 0)
                yellows = int((st.get("cards") or {}).get("yellow") or 0)

            out_entry: Dict[str, Any] = {
                "id": pid,
                "name": p.get("name") or "",
                "shirt": p.get("number"),
                "pos": pos,
                "side": None,
                "place": place,
            }
            if rating is not None:
                out_entry["rating"] = rating
            players_out.append(out_entry)

            if pid and pid in known_player_ids:
                if rating is not None:
                    score_rows.append({
                        "match_id": match_meta["id"],
                        "player_id": pid,
                        "demarcacion": pos,
                        "grupo_demarcacion": "General",
                        "score_general": rating,
                        "competition_id": match_meta.get("competition_id"),
                        "season_id": match_meta.get("season_id"),
                        "match_date": match_meta.get("match_date"),
                    })
                if is_starter or mins > 0 or rating is not None:
                    stat_rows.append({
                        "match_id": match_meta["id"],
                        "player_id": pid,
                        "team_id": team_id,
                        "competition_id": match_meta.get("competition_id"),
                        "season_id": match_meta.get("season_id"),
                        "match_date": match_meta.get("match_date"),
                        "formation": tb.get("formation"),
                        "slot": place,
                        "demarcacion": pos,
                        "grupo_demarcacion": "General",
                        "minutes_played": mins,
                        "is_starter": is_starter,
                        "goals": goals,
                        "assists": assists,
                        "yellow_cards": yellows,
                    })

        for place, item in enumerate(tb.get("startXI") or [], 1):
            _add(item, place, True)
        for item in tb.get("substitutes") or []:
            _add(item, None, False)

        sides[side_key] = {"formation": tb.get("formation"), "players": players_out}

    return sides, score_rows, stat_rows


def _fetch_json(url: str, timeout: int = 15) -> Optional[Dict[str, Any]]:
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        logger.debug("Error leyendo %s: %s", url, exc)
        return None


def _extract_rating(p: Dict[str, Any]) -> Optional[float]:
    perf = p.get("performance") or {}
    raw = perf.get("rating") if isinstance(perf, dict) else None
    if raw is None:
        raw = p.get("rating")
    try:
        val = float(raw)
        if 0.0 < val <= 10.0:
            return round(val, 2)
    except (TypeError, ValueError):
        pass
    return None


def _extract_events(p: Dict[str, Any]) -> Tuple[int, int, int]:
    """Devuelve (goals, assists, yellow_cards) desde los eventos de FotMob en la alineación."""
    perf = p.get("performance") or {}
    events = perf.get("events") if isinstance(perf, dict) else None
    goals = assists = yellows = 0
    if isinstance(events, list):
        for ev in events:
            t = str(ev.get("type") or "").lower()
            if t == "goal":
                goals += 1
            elif t == "assist":
                assists += 1
            elif "yellow" in t:
                yellows += 1
    return goals, assists, yellows


def _side_to_lineup(
    team_block: Dict[str, Any],
    fm_to_player: Dict[int, str],
    idx: Any,
    known_player_ids: set[str],
    match_meta: Dict[str, Any],
    team_id: str,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]], List[Dict[str, Any]]]:
    players: List[Dict[str, Any]] = []
    score_rows: List[Dict[str, Any]] = []
    stat_rows: List[Dict[str, Any]] = []

    starters = team_block.get("players") or []
    flat_starters: List[Dict[str, Any]] = []
    for item in starters:
        if isinstance(item, list):
            flat_starters.extend(item)
        elif isinstance(item, dict):
            flat_starters.append(item)

    def _process(p: Dict[str, Any], place: Optional[int], is_starter: bool) -> None:
        fm_id = p.get("id")
        pid = fm_to_player.get(int(fm_id)) if fm_id else None
        if not pid and fm_id:
            pid = idx.resolve("fotmob", str(fm_id), "opta") or f"fm_{fm_id}"
        name_obj = p.get("name") or {}
        full_name = name_obj.get("fullName") if isinstance(name_obj, dict) else str(name_obj or p.get("lastName") or "")
        pos = (p.get("positionStringShort") or p.get("role") or "Player") if is_starter else "Substitute"
        rating = _extract_rating(p)

        entry: Dict[str, Any] = {
            "id": pid,
            "name": full_name,
            "shirt": p.get("shirt") or p.get("shirtNumber"),
            "pos": pos,
            "side": None,
            "place": place,
        }
        if rating is not None:
            entry["rating"] = rating
        players.append(entry)

        if pid in known_player_ids:
            goals, assists, yellows = _extract_events(p)
            mins = p.get("minutesPlayed")
            if mins is None:
                mins = 90 if is_starter else 0
            try:
                mins_int = max(0, int(mins))
            except (TypeError, ValueError):
                mins_int = 90 if is_starter else 0

            if rating is not None:
                score_rows.append({
                    "match_id": match_meta["id"],
                    "player_id": pid,
                    "demarcacion": pos,
                    "grupo_demarcacion": "General",
                    "score_general": rating,
                    "competition_id": match_meta.get("competition_id"),
                    "season_id": match_meta.get("season_id"),
                    "match_date": match_meta.get("match_date"),
                })

            if is_starter or mins_int > 0 or rating is not None:
                stat_rows.append({
                    "match_id": match_meta["id"],
                    "player_id": pid,
                    "team_id": team_id,
                    "competition_id": match_meta.get("competition_id"),
                    "season_id": match_meta.get("season_id"),
                    "match_date": match_meta.get("match_date"),
                    "formation": team_block.get("formation"),
                    "slot": place,
                    "demarcacion": pos,
                    "grupo_demarcacion": "General",
                    "minutes_played": mins_int,
                    "is_starter": is_starter,
                    "goals": goals,
                    "assists": assists,
                    "yellow_cards": yellows,
                })

    for place, p in enumerate(flat_starters, 1):
        _process(p, place, True)

    for p in team_block.get("subs") or []:
        _process(p, None, False)

    return ({"formation": team_block.get("formation"), "players": players}, score_rows, stat_rows)


def completar_alineaciones_fotmob(store: Store, limit: int = 100) -> Dict[str, int]:
    idx = get_reep_index()
    stats = {"revisados": 0, "actualizados": 0, "ratings": 0, "sin_puente": 0, "sin_alineacion": 0}

    players = store.select_all("players", "id,fotmob_id")
    known_player_ids = {p["id"] for p in players}
    fm_to_player = {int(p["fotmob_id"]): p["id"] for p in players if p.get("fotmob_id")}

    teams = store.select_all("teams", "id,fotmob_id")
    team_fm = {t["id"]: int(t["fotmob_id"]) for t in teams if t.get("fotmob_id")}

    res = (
        store.client.table("matches")
        .select("id,home_team_id,away_team_id,competition_id,season_id,match_date,status")
        .eq("status", "Played")
        .is_("lineups", "null")
        .order("match_date", desc=True)
        .limit(limit)
        .execute()
    )
    matches = res.data or []
    team_schedule_cache: Dict[int, List[Dict[str, Any]]] = {}

    updates: List[Dict[str, Any]] = []
    all_scores: List[Dict[str, Any]] = []
    all_stats: List[Dict[str, Any]] = []

    for m in matches:
        stats["revisados"] += 1
        fm_match_id = idx.resolve_match("opta", m["id"], "fotmob")

        if not fm_match_id:
            for tid in (m.get("home_team_id"), m.get("away_team_id")):
                fm_tid = team_fm.get(tid) or (
                    int(r) if (r := idx.resolve_team("opta", tid, "fotmob")) and r.isdigit() else None
                )
                if not fm_tid:
                    continue
                if fm_tid not in team_schedule_cache:
                    tdata = _fetch_json(FOTMOB_TEAM_URL.format(id=fm_tid)) or {}
                    fx = tdata.get("fixtures", {}).get("allFixtures", {}).get("fixtures", [])
                    team_schedule_cache[fm_tid] = fx
                    time.sleep(0.3)
                target_day = str(m.get("match_date") or "")[:10]
                for fx in team_schedule_cache[fm_tid]:
                    utc = str(fx.get("status", {}).get("utcTime") or "")[:10]
                    if utc == target_day and fx.get("id"):
                        fm_match_id = str(fx["id"])
                        break
                if fm_match_id:
                    break

        af_key = os.environ.get("API_FOOTBALL_KEY", "").strip()
        af_match_id = idx.resolve_match("opta", m["id"], "api_football") if af_key else None

        if not fm_match_id and not af_match_id:
            stats["sin_puente"] += 1
            continue

        if fm_match_id:
            details = _fetch_json(FOTMOB_MATCH_URL.format(id=fm_match_id))
            time.sleep(0.35)
            lineup = (details or {}).get("content", {}).get("lineup") or {}
            home_lu = lineup.get("homeTeam")
            away_lu = lineup.get("awayTeam")
            if home_lu and away_lu:
                home_payload, h_scores, h_stats = _side_to_lineup(
                    home_lu, fm_to_player, idx, known_player_ids, m, m["home_team_id"]
                )
                away_payload, a_scores, a_stats = _side_to_lineup(
                    away_lu, fm_to_player, idx, known_player_ids, m, m["away_team_id"]
                )
                updates.append({"id": m["id"], "lineups": {"home": home_payload, "away": away_payload}})
                all_scores.extend(h_scores + a_scores)
                all_stats.extend(h_stats + a_stats)
                stats["actualizados"] += 1
                stats["ratings"] += len(h_scores) + len(a_scores)
                continue

        # Fallback: API-Football si hay API_FOOTBALL_KEY y puente en Reep
        if af_key and af_match_id:
            af_lu = _fetch_api_football(API_FOOTBALL_LINEUPS_URL.format(id=af_match_id), af_key)
            af_pl = _fetch_api_football(API_FOOTBALL_PLAYERS_URL.format(id=af_match_id), af_key)
            parsed = _api_football_to_lineups(af_lu or {}, af_pl, idx, known_player_ids, m)
            if parsed:
                sides, sc_rows, st_rows = parsed
                updates.append({"id": m["id"], "lineups": sides})
                all_scores.extend(sc_rows)
                all_stats.extend(st_rows)
                stats["actualizados"] += 1
                stats["ratings"] += len(sc_rows)
                continue

        stats["sin_alineacion"] += 1
        continue

    for row in updates:
        store.client.table("matches").update({"lineups": row["lineups"]}).eq("id", row["id"]).execute()

    # Solo inserta donde no haya ya datos de Opta (ignore_duplicates=True)
    for i in range(0, len(all_scores), 200):
        store.client.table("player_match_scores").upsert(
            all_scores[i : i + 200], on_conflict="match_id,player_id", ignore_duplicates=True
        ).execute()

    for i in range(0, len(all_stats), 200):
        store.client.table("player_match_stats").upsert(
            all_stats[i : i + 200], on_conflict="match_id,player_id", ignore_duplicates=True
        ).execute()

    return stats


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
    parser = argparse.ArgumentParser(description="Completar alineaciones y ratings faltantes vía Reep + FotMob")
    parser.add_argument("--limit", type=int, default=100, help="Máximo de partidos a revisar")
    args = parser.parse_args()
    store = Store(get_supabase_client())
    logger.info("Resultado alineaciones FotMob: %s", completar_alineaciones_fotmob(store, args.limit))
