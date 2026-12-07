"""
pipeline/movimientos.py
Detección automática de movimientos (SPEC v3.8 §6.13) a partir del historial jugadora–club–liga por temporada.

- Club principal de una temporada = el club con más minutos. Nunca cuentan selecciones (de cualquier edad) ni
  filiales / B / juveniles (teams.team_type, que este script clasifica por nombre salvo que un admin lo fije).
- Se comparan TODOS los pares de temporadas consecutivas desde que empiezan los datos: si el club principal de N
  es distinto del de N−1 hay movimiento. Un cambio a mitad de temporada (dos clubes con minutos en la misma
  temporada) es un movimiento fechado en la primera aparición con el club nuevo.
- Tiers de liga y club como eran ESA temporada (tier_history). La temporada en curso sigue al tier actual; las
  pasadas se fijan la primera vez que se ven con tier y ya no cambian. Sin tier → 'untagged' (se recalcula solo
  cuando un admin lo pone).
- Cesiones: bandera de Soccerdonna (player_transfers.loan) o vuelta al club de origen la temporada siguiente.
- Resultado: éxito = ≥ 900' y nota media ≥ 6.5 (escala 1–10 del pipeline) en la primera temporada en el club
  nuevo; 'in_progress' mientras dura; 'no_data' sin nota en destino.
- Idempotente: (jugadora, temporada destino, club origen, club destino) es único; lo revisado por un admin
  (tipo corregido o ignorado) no se pisa.
- Respaldo: jugadoras sin minutos (no salen en player_season_stats) → diferencia de plantillas (squad_members).

Uso:
  python -m pipeline.movimientos            # detectar y guardar (relleno completo, se puede repetir)
  python -m pipeline.movimientos --dry-run  # solo contar
"""

import argparse
import logging
import re
import unicodedata
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, Iterable, List, Optional, Tuple

from .config import COMPETICIONES_SELECCIONES, es_internacional
from .storage import Store, get_supabase_client

logger = logging.getLogger(__name__)

MIN_EXITO = 900
NOTA_EXITO = 6.5
# Minutos mínimos con un segundo club en la misma temporada para contarlo como cambio a mitad de temporada
MIN_MITAD_TEMPORADA = 270

# ── Tipo de equipo por nombre ─────────────────────────────────────────────────────────────────
_RE_JUVENIL = re.compile(r"\b(u|sub|under)[\s-]?\d{2}\b|\bjuvenil|\bjunior|\byouth\b|\bacademy\b|\bacademia\b|\binfantil|\bcadete")
_RE_FILIAL = re.compile(r"\s(b|ii|iii|c)$|\breserves?\b|\bfilial\b|\bpromesas\b|\bsegundo equipo\b|\bdevelopment\b")


def _norm(s: Optional[str]) -> str:
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", s)).strip()


def grupo_posicion(grupo_demarcacion: Optional[str]) -> Optional[str]:
    """'Porteras' → GK, 'Centrales'/'Laterales' → DEF, 'Medios' → MID, 'Delanteras'/'Extremos' → FWD."""
    g = _norm(grupo_demarcacion)
    if not g:
        return None
    if "port" in g or "goalkeep" in g:
        return "GK"
    if "central" in g or "lateral" in g or "defens" in g or "carriler" in g:
        return "DEF"
    if "delanter" in g or "extrem" in g or "forward" in g or "punta" == g:
        return "FWD"
    if "medi" in g or "interior" in g or "pivot" in g or "midfield" in g:
        return "MID"
    return None


def tipo_equipo(nombre: Optional[str], es_seleccion: bool = False) -> str:
    """first | reserve | youth | national"""
    if es_seleccion:
        return "national"
    n = _norm(nombre)
    if _RE_JUVENIL.search(n):
        return "youth"
    if _RE_FILIAL.search(n):
        return "reserve"
    return "first"


# ── Temporadas ────────────────────────────────────────────────────────────────────────────────
def clave_temporada(nombre: Optional[str], inicio: Optional[str] = None) -> Optional[int]:
    """Año de inicio: '2025/2026' → 2025, '2025-26' → 2025, '2026' → 2026. Sin nombre, el año de start_date."""
    m = re.search(r"(\d{4})", nombre or "")
    if m:
        return int(m.group(1))
    if inicio:
        try:
            return int(str(inicio)[:4])
        except ValueError:
            return None
    return None


# ── Detección (pura, sin base de datos: se prueba en tests/pipeline/test_movimientos.py) ───────
@dataclass
class Estancia:
    """Minutos de una jugadora con un club en una temporada (sumados sobre competiciones)."""
    team_id: str
    temporada: int
    minutos: int = 0
    # Competición doméstica principal del club esa temporada (la de más minutos, sin copas internacionales)
    competition_id: Optional[str] = None
    minutos_comp: Dict[str, int] = field(default_factory=dict)
    nota_x_min: float = 0.0
    min_con_nota: int = 0
    inicio: Optional[str] = None       # primera aparición (o inicio de la temporada de la competición)
    fuente: str = "opta"
    minutos_grupo: Dict[str, int] = field(default_factory=dict)

    @property
    def grupo(self) -> Optional[str]:
        return max(self.minutos_grupo.items(), key=lambda kv: kv[1])[0] if self.minutos_grupo else None

    @property
    def nota(self) -> Optional[float]:
        return round(self.nota_x_min / self.min_con_nota, 2) if self.min_con_nota else None


@dataclass
class Movimiento:
    player_id: str
    season_from: int
    season_to: int
    desde: Estancia
    hasta: Estancia
    move_date: Optional[str]
    mitad_temporada: bool = False


def detectar(estancias: Iterable[Estancia], player_id: str) -> List[Movimiento]:
    """Movimientos de una jugadora a partir de sus estancias (ya sin selecciones ni filiales)."""
    por_temp: Dict[int, List[Estancia]] = defaultdict(list)
    for e in estancias:
        if e.minutos > 0:
            por_temp[e.temporada].append(e)
    if not por_temp:
        return []

    movs: List[Movimiento] = []
    principal: Dict[int, Estancia] = {}
    for t in sorted(por_temp):
        lista = sorted(por_temp[t], key=lambda e: (-e.minutos, e.team_id))
        principal[t] = lista[0]
        # Cambio a mitad de temporada: otro club con minutos de verdad. Orden por primera aparición.
        relevantes = [e for e in lista if e.minutos >= MIN_MITAD_TEMPORADA]
        if len(relevantes) > 1:
            cron = sorted(relevantes, key=lambda e: (e.inicio or "9999", -e.minutos))
            for a, b in zip(cron, cron[1:]):
                if a.team_id != b.team_id:
                    movs.append(Movimiento(player_id, t, t, a, b, b.inicio, mitad_temporada=True))

    temps = sorted(principal)
    for prev, cur in zip(temps, temps[1:]):
        a, b = principal[prev], principal[cur]
        if a.team_id == b.team_id:
            continue
        # Ya contado como cambio a mitad de temporada (p. ej. calendario año natural → temporada europea)
        if any(m.mitad_temporada and m.hasta.team_id == b.team_id and m.desde.team_id == a.team_id for m in movs):
            continue
        movs.append(Movimiento(player_id, prev, cur, a, b, b.inicio))
    return movs


def tipar(movs: List[Movimiento]) -> List[str]:
    """Tipo por la secuencia: A→B y B→A la temporada siguiente = cesión + regreso. El resto, 'unknown'
    (los datos del proveedor lo afinan después)."""
    tipos: List[str] = []
    for i, m in enumerate(movs):
        tipo = "unknown"
        # Vuelta al club de origen justo después: el primero fue cesión y este es el regreso
        prev = movs[i - 1] if i else None
        if prev and prev.hasta.team_id == m.desde.team_id and prev.desde.team_id == m.hasta.team_id \
                and m.season_to - prev.season_to <= 1:
            tipo = "return"
            if tipos[i - 1] in ("unknown", "permanent"):
                tipos[i - 1] = "loan"
        tipos.append(tipo)
    return tipos


def resultado(m: Movimiento, temporada_actual: int) -> str:
    """success | fail | in_progress | no_data (primera temporada en el club nuevo)."""
    h = m.hasta
    if h.nota is None:
        return "in_progress" if m.season_to >= temporada_actual else "no_data"
    if h.minutos >= MIN_EXITO and h.nota >= NOTA_EXITO:
        return "success"
    return "in_progress" if m.season_to >= temporada_actual else "fail"


# ── Base de datos ─────────────────────────────────────────────────────────────────────────────
def _select_opcional(store: Store, table: str, columns: str) -> List[Dict[str, Any]]:
    """Tablas de la migración v3.8: si aún no está aplicada, se trabaja como si estuvieran vacías."""
    try:
        return store.select_all(table, columns)
    except Exception as e:
        logger.warning(f"{table}: no disponible ({str(e)[:80]}). ¿Falta aplicar la migración 20261207120000?")
        return []


def _hoy() -> str:
    return datetime.now(timezone.utc).isoformat()


def clasificar_equipos(store: Store, teams: List[Dict[str, Any]], equipos_seleccion: set, dry: bool) -> Dict[str, str]:
    """teams.team_type automático (salvo los fijados a mano). Devuelve {team_id: tipo}."""
    tipos, cambios = {}, []
    for t in teams:
        tipo = t.get("team_type") or "first"
        if not t.get("team_type_manual"):
            nuevo = tipo_equipo(t.get("name"), t["id"] in equipos_seleccion)
            if nuevo != tipo:
                cambios.append({"id": t["id"], "name": t["name"], "team_type": nuevo})
                tipo = nuevo
        tipos[t["id"]] = tipo
    logger.info(f"Tipo de equipo: {len(cambios)} cambios "
                f"({sum(1 for v in tipos.values() if v != 'first')} selecciones/filiales/juveniles en total)")
    if cambios and not dry:
        for c in cambios:
            store.update("teams", {"team_type": c["team_type"]}, id=c["id"])
    return tipos


def snapshots_tier(store: Store, teams, comps, temporadas_vistas: Dict[str, set], temporada_actual: int,
                   dry: bool) -> Dict[Tuple[str, str, int], Optional[str]]:
    """tier_history: la temporada en curso sigue el tier actual; las pasadas se fijan una vez y ya no cambian."""
    existentes = {(r["entity"], r["entity_id"], r["season"]): r["tier"]
                  for r in _select_opcional(store, "tier_history", "entity, entity_id, season, tier")}
    actual = {("club", t["id"]): t.get("tier") for t in teams}
    actual.update({("league", c["id"]): c.get("tier") for c in comps})
    nuevos = []
    for (entidad, eid), tier in actual.items():
        if not tier:
            continue
        for temp in temporadas_vistas.get(f"{entidad}:{eid}", ()):
            k = (entidad, eid, temp)
            if temp >= temporada_actual:
                if existentes.get(k) != tier:
                    nuevos.append(k + (tier,))
            elif k not in existentes:
                nuevos.append(k + (tier,))
    for entidad, eid, temp, tier in nuevos:
        existentes[(entidad, eid, temp)] = tier
    logger.info(f"tier_history: {len(nuevos)} instantáneas nuevas o actualizadas")
    if nuevos and not dry:
        store.upsert("tier_history", [{"entity": e, "entity_id": i, "season": s, "tier": t, "set_by": "auto",
                                       "set_at": _hoy()} for e, i, s, t in nuevos],
                     on_conflict="entity,entity_id,season")
    return existentes


def primeras_apariciones(store: Store, pares: List[Tuple[str, str]]) -> Dict[Tuple[str, str], str]:
    """Fecha del primer partido de una jugadora con un club (solo para los cambios a mitad de temporada)."""
    out = {}
    if not store.online:
        return out
    for pid, tid in pares:
        try:
            r = (store.client.table("player_match_stats").select("match_date").eq("player_id", pid)
                 .eq("team_id", tid).order("match_date").limit(1).execute().data)
            if r and r[0].get("match_date"):
                out[(pid, tid)] = str(r[0]["match_date"])[:10]
        except Exception as e:  # la fecha es un extra: sin ella vale el inicio de temporada
            logger.debug(f"Primera aparición {pid}/{tid}: {e}")
    return out


def run(store: Store, dry: bool = False) -> Dict[str, Any]:
    teams = _select_opcional(store, "teams", "id, name, tier, team_type, team_type_manual") \
        or store.select_all("teams", "id, name, tier")
    comps = store.select_all("competitions", "id, name, country, tier")
    seasons = store.select_all("seasons", "id, competition_id, name, start_date")
    pss = store.select_all("player_season_stats",
                           "player_id, season_id, competition_id, team_id, minutes_played, score_general, "
                           "grupo_demarcacion")
    comp_by_id = {c["id"]: c for c in comps}
    temp_de = {s["id"]: clave_temporada(s.get("name"), s.get("start_date")) for s in seasons}
    inicio_de = {s["id"]: (str(s["start_date"])[:10] if s.get("start_date") else None) for s in seasons}
    if not pss:
        logger.info("Sin historial (player_season_stats vacío): nada que detectar")
        return {"moves": 0}

    equipos_seleccion = {r["team_id"] for r in pss if r["competition_id"] in COMPETICIONES_SELECCIONES}
    tipos = clasificar_equipos(store, teams, equipos_seleccion, dry)
    temporada_actual = max(t for t in temp_de.values() if t is not None)

    # Estancias por jugadora (solo primeros equipos; selecciones, filiales y juveniles fuera)
    estancias: Dict[str, Dict[Tuple[str, int], Estancia]] = defaultdict(dict)
    vistas: Dict[str, set] = defaultdict(set)
    descartadas = 0
    for r in pss:
        temp = temp_de.get(r["season_id"])
        cid, tid = r["competition_id"], r["team_id"]
        if temp is None or not tid:
            continue
        if tipos.get(tid, "first") != "first" or cid in COMPETICIONES_SELECCIONES:
            descartadas += 1
            continue
        mins = int(r.get("minutes_played") or 0)
        e = estancias[r["player_id"]].get((tid, temp))
        if e is None:
            e = estancias[r["player_id"]][(tid, temp)] = Estancia(
                tid, temp, fuente="wyscout" if str(cid).startswith("wyscout-") else "opta")
        elif (e.fuente == "wyscout") != str(cid).startswith("wyscout-"):
            e.fuente = "mixed"
        e.minutos += mins
        gp = grupo_posicion(r.get("grupo_demarcacion"))
        if gp:
            e.minutos_grupo[gp] = e.minutos_grupo.get(gp, 0) + mins
        comp = comp_by_id.get(cid) or {}
        if not es_internacional({"id": cid, "country": comp.get("country")}):
            e.minutos_comp[cid] = e.minutos_comp.get(cid, 0) + mins
            ini = inicio_de.get(r["season_id"])
            if ini and (e.inicio is None or ini < e.inicio):
                e.inicio = ini
        nota = r.get("score_general")
        if nota is not None and mins > 0:
            e.nota_x_min += float(nota) * mins
            e.min_con_nota += mins
    for por_jug in estancias.values():
        for e in por_jug.values():
            if e.minutos_comp:
                e.competition_id = max(e.minutos_comp.items(), key=lambda kv: kv[1])[0]
            vistas[f"club:{e.team_id}"].add(e.temporada)
            if e.competition_id:
                vistas[f"league:{e.competition_id}"].add(e.temporada)
    logger.info(f"Historial: {len(pss)} filas, {len(estancias)} jugadoras, {descartadas} filas de selección/filial "
                f"descartadas, temporadas {min(t for t in temp_de.values() if t)}–{temporada_actual}")

    tiers = snapshots_tier(store, teams, comps, vistas, temporada_actual, dry)

    # Cesiones de Soccerdonna por jugadora: (temporada, club destino normalizado, cesión, fee)
    transfers = store.select_all("player_transfers", "player_id, date, season, club_to, loan, fee_text")
    cesiones: Dict[str, List[Tuple[int, str, bool, str]]] = defaultdict(list)
    for t in transfers:
        temp = clave_temporada(t.get("season"), t.get("date"))
        if temp is not None:
            cesiones[t["player_id"]].append((temp, _norm(t.get("club_to")), bool(t.get("loan")), t.get("fee_text") or ""))
    nombre_equipo = {t["id"]: _norm(t["name"]) for t in teams}

    def tipo_proveedor(pid: str, m: Movimiento) -> Optional[str]:
        destino = nombre_equipo.get(m.hasta.team_id, "")
        for temp, club, loan, fee in cesiones.get(pid, ()):
            if abs(temp - m.season_to) <= 1 and club and destino and (club in destino or destino in club):
                if loan:
                    return "loan"
                if re.search(r"free|libre|ablosefrei|gratis", _norm(fee)):
                    return "free"
                return "permanent"
        return None

    detectados: List[Tuple[Movimiento, str]] = []
    for pid, por_jug in estancias.items():
        movs = detectar(por_jug.values(), pid)
        if not movs:
            continue
        tipos_m = tipar(movs)
        for m, tp in zip(movs, tipos_m):
            prov = tipo_proveedor(pid, m)
            if prov == "loan" or (prov and tp == "unknown"):
                tp = prov
            detectados.append((m, tp))

    fechas = primeras_apariciones(store, [(m.player_id, m.hasta.team_id) for m, _ in detectados if m.mitad_temporada])

    # Respaldo: jugadoras sin minutos en ninguna temporada → diferencia de plantillas
    squads = store.select_all("squad_members", "season_id, player_id, team_id")
    por_jug_sq: Dict[str, Dict[int, str]] = defaultdict(dict)
    for s in squads:
        temp, tid = temp_de.get(s["season_id"]), s.get("team_id")
        if temp is None or not tid or s["player_id"] in estancias or tipos.get(tid, "first") != "first":
            continue
        por_jug_sq[s["player_id"]][temp] = tid
    sq_movs: List[Movimiento] = []
    for pid, temps in por_jug_sq.items():
        orden = sorted(temps)
        for a, b in zip(orden, orden[1:]):
            if temps[a] != temps[b]:
                sq_movs.append(Movimiento(pid, a, b, Estancia(temps[a], a), Estancia(temps[b], b), None))
    respaldo = len(sq_movs)

    existentes = {(r["player_id"], r["season_to"], r["from_team_id"], r["to_team_id"]): r
                  for r in _select_opcional(store, "moves", "id, player_id, season_to, from_team_id, to_team_id, type, "
                                                     "status, reviewed_by")}
    filas = []
    team_tier = lambda tid, temp: tiers.get(("club", tid, temp))  # noqa: E731
    league_tier = lambda cid, temp: tiers.get(("league", cid, temp)) if cid else None  # noqa: E731
    for m, tp, por in [(m, tp, "history") for m, tp in detectados] + [(m, "unknown", "squad_diff") for m in sq_movs]:
        k = (m.player_id, m.season_to, m.desde.team_id, m.hasta.team_id)
        prev = existentes.get(k)
        fl = {
            "from_league_tier": league_tier(m.desde.competition_id, m.season_from),
            "to_league_tier": league_tier(m.hasta.competition_id, m.season_to),
            "from_club_tier": team_tier(m.desde.team_id, m.season_from),
            "to_club_tier": team_tier(m.hasta.team_id, m.season_to),
        }
        fila = {
            "player_id": m.player_id, "season_from": m.season_from, "season_to": m.season_to,
            "move_date": fechas.get((m.player_id, m.hasta.team_id)) or m.move_date,
            "from_team_id": m.desde.team_id, "to_team_id": m.hasta.team_id,
            "from_competition_id": m.desde.competition_id, "to_competition_id": m.hasta.competition_id,
            **fl,
            "untagged": any(v is None for v in fl.values()),
            "minutes_from": m.desde.minutos if por == "history" else None,
            "minutes_to": m.hasta.minutos if por == "history" else None,
            "rating_from": m.desde.nota,
            "rating_to": m.hasta.nota,
            "position_group": m.hasta.grupo or m.desde.grupo,
            "source": "mixed" if m.desde.fuente != m.hasta.fuente else m.hasta.fuente,
            "type": tp,
            "status": resultado(m, temporada_actual) if por == "history" else "no_data",
            "detected_by": por,
            "updated_at": _hoy(),
        }
        if prev and prev.get("reviewed_by"):
            # Lo revisado a mano (tipo corregido o ignorado) se respeta
            fila["type"] = prev["type"]
            if prev["status"] == "ignored":
                fila["status"] = "ignored"
        filas.append(fila)

    # Una sola fila por clave aunque coincidan dos detecciones
    unicas = {(f["player_id"], f["season_to"], f["from_team_id"], f["to_team_id"]): f for f in filas}
    filas = list(unicas.values())
    nuevas = sum(1 for k in unicas if k not in existentes)
    if not dry:
        store.upsert("moves", filas, on_conflict="player_id,season_to,from_team_id,to_team_id")

    resumen = {
        "moves": len(filas), "new": nuevas, "from_history": len(detectados), "from_squad_diff": respaldo,
        "mid_season": sum(1 for m, _ in detectados if m.mitad_temporada),
        "loans": sum(1 for f in filas if f["type"] == "loan"),
        "untagged": sum(1 for f in filas if f["untagged"]),
        "success": sum(1 for f in filas if f["status"] == "success"),
        "fail": sum(1 for f in filas if f["status"] == "fail"),
        "in_progress": sum(1 for f in filas if f["status"] == "in_progress"),
        "no_data": sum(1 for f in filas if f["status"] == "no_data"),
        "seasons": f"{min(t for t in temp_de.values() if t)}–{temporada_actual}",
    }
    logger.info("Movimientos: " + ", ".join(f"{k}={v}" for k, v in resumen.items()))
    return resumen


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--dry-run", action="store_true", help="Solo contar, sin escribir")
    args = ap.parse_args()
    store = Store(get_supabase_client())
    print(run(store, dry=args.dry_run))


if __name__ == "__main__":
    main()
