"""
pipeline/wyscout_ligas.py
Estadísticas de Wyscout (Excel de "búsqueda avanzada", una fila por jugadora) para las ligas que no tienen
estadísticas de jugadora en Opta (solo calendario): Bélgica, Noruega, Suecia, WSL 2...

Por cada archivo:
1. Liga y temporada salen del nombre del archivo (`Belgium_super_league_25_26.xlsx` → Super League 2025/2026,
   `Norway_Toppserien_2026.xlsx` → Toppserien 2026). Ver LIGAS.
2. Cada fila se vincula con la jugadora que ya existe (Soccerdonna, ceroacero, Opta o una importación Wyscout
   anterior): nombre de Wyscout ("H. Damman") + club en la temporada ("Team within selected timeframe") + edad +
   país. Si no hay ninguna, se crea una ficha "wyscout-p-…".
3. Rating igual que Opta: `scoring.puntuar_temporada` (nota_global, notas por categoría, score_*, percentile_*,
   radar_data) frente al resto de la liga-temporada.
4. Se guarda en la competición `wyscout-<liga>` / temporada `wyscout-<liga>-<temporada>`. Volver a importar
   un archivo REEMPLAZA esa liga-temporada (sirve para actualizar las temporadas en curso).

Las ligas NCAA (EE. UU.) usan el mismo vínculo, rating y reemplazo desde pipeline/wyscout_excel.py.

Uso:
    python -m pipeline.wyscout_ligas --dir ~/Downloads/Wyscout_Leagues_2026-12-03
    python -m pipeline.wyscout_ligas --file Belgium_super_league_26_27.xlsx [--dry-run]
    python -m pipeline.wyscout_ligas --detectar Belgium_super_league_26_27.xlsx
"""

import argparse
import hashlib
import json
import logging
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from rapidfuzz import fuzz

from .config import NOTA_MEDIA_LIGA
from .photos import _edad, normalizar, normalizar_club, sim_nombre
from .storage import Store, get_supabase_client

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("wyscout_ligas")

# Prefijo del nombre de archivo (normalizado, sin temporada) → liga. `sd` = código de sd_leagues (nombre, país,
# tier y fechas de temporada de su competición Opta). El nombre es el de Soccerdonna, para que el filtro de ligas
# de la web agrupe estas estadísticas con las fichas de la liga.
LIGAS: Dict[str, Dict[str, str]] = {
    "belgium_super_league": {"clave": "BEL_SUPER_LEAGUE", "sd": "SLV", "nombre": "Super League", "pais": "Belgium"},
    "brasil_brasileirao": {"clave": "BRA_BRASILEIRAO_A1", "sd": "BRA1", "nombre": "Brasileiro Feminino A1", "pais": "Brazil"},
    "brazil_brasileirao_a1": {"clave": "BRA_BRASILEIRAO_A1", "sd": "BRA1", "nombre": "Brasileiro Feminino A1", "pais": "Brazil"},
    "china_chinese_women_s_super_league": {"clave": "CHN_WOMENS_SUPER_LEAGUE", "sd": "CWSL",
                                           "nombre": "Chinese Women’s Super League", "pais": "China"},
    "china_womens_super_league": {"clave": "CHN_WOMENS_SUPER_LEAGUE", "sd": "CWSL",
                                  "nombre": "Chinese Women’s Super League", "pais": "China"},
    "czechia_1_liga": {"clave": "CZE_1_LIGA", "sd": "CZE1", "nombre": "1. liga žen", "pais": "Czech Republic"},
    "denmark_a_league": {"clave": "DNK_A_LIGA", "sd": "3FL", "nombre": "A-Liga", "pais": "Denmark"},
    "denmark_a_liga": {"clave": "DNK_A_LIGA", "sd": "3FL", "nombre": "A-Liga", "pais": "Denmark"},
    "england_wsl_2": {"clave": "ENG_WSL_2", "sd": "ENG2", "nombre": "Women’s Super League 2", "pais": "England"},
    "finland_kansallinen_liiga": {"clave": "FIN_KANSALLINEN_LIIGA", "sd": "NYKK", "nombre": "Kansallinen Liiga",
                                  "pais": "Finland"},
    "iceland_besta_league": {"clave": "ISL_BESTA_DEILD", "sd": "ISL1", "nombre": "Besta deild kvenna", "pais": "Iceland"},
    "iceland_besta_deild": {"clave": "ISL_BESTA_DEILD", "sd": "ISL1", "nombre": "Besta deild kvenna", "pais": "Iceland"},
    "japan_we_league": {"clave": "JPN_WE_LEAGUE", "sd": "JAPW", "nombre": "WE League", "pais": "Japan"},
    "norway_1_divisjon": {"clave": "NOR_1_DIVISJON", "sd": "NOR2", "nombre": "1. Divisjon", "pais": "Norway"},
    "norway_toppserien": {"clave": "NOR_TOPPSERIEN", "sd": "NOR1", "nombre": "Toppserien", "pais": "Norway"},
    "poland_ekstraliga": {"clave": "POL_EKSTRALIGA", "sd": "PL1", "nombre": "Ekstraliga", "pais": "Poland"},
    "portugal_1a_divisao": {"clave": "PRT_LIGA_BPI", "sd": "LNF", "nombre": "Campeonato Nacional Feminino",
                            "pais": "Portugal"},
    "portugal_liga_bpi": {"clave": "PRT_LIGA_BPI", "sd": "LNF", "nombre": "Campeonato Nacional Feminino",
                          "pais": "Portugal"},
    "russia_super_league": {"clave": "RUS_SUPER_LEAGUE", "sd": "RUS1", "nombre": "Superliga", "pais": "Russia"},
    "scotland_swpl_2": {"clave": "SCO_SWPL_2", "sd": "SWP2", "nombre": "SWPL 2", "pais": "Scotland"},
    "sweden_damallsvenskan": {"clave": "SWE_DAMALLSVENSKAN", "sd": "SWE1", "nombre": "Damallsvenskan", "pais": "Sweden"},
    "sweden_elitettan": {"clave": "SWE_ELITETTAN", "sd": "SWE2", "nombre": "Elitettan", "pais": "Sweden"},
    "ukraine_premier_league": {"clave": "UKR_PREMIER_LEAGUE", "sd": "UWL", "nombre": "Prime League", "pais": "Ukraine"},
}

# Columnas que se suman al unir dos filas de la misma jugadora (cambio de club a mitad de temporada); las
# "per 90", "%" y medias se promedian ponderando por minutos.
TOTALES = {"Matches played", "Minutes played", "Goals", "xG", "Assists", "xA", "Yellow cards", "Red cards",
           "Non-penalty goals", "Head goals", "Shots", "Conceded goals", "Shots against", "Clean sheets",
           "xG against", "Prevented goals", "Penalties taken"}
FIJAS = {"Age", "Height", "Weight"}


def slugify(text: str) -> str:
    s = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "x"


def _clave_archivo(texto: str) -> str:
    s = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "_", s).strip("_")


def detectar(nombre_archivo: str) -> Optional[Dict[str, Any]]:
    """Liga y temporada a partir del nombre del archivo. None si no se reconoce.
    `25_26` / `2025-26` / `2025_2026` → '2025/2026' (año futbolístico); `2025` → '2025' (año natural).
    NCAA ('NCAA SEC NOV 16TH 2026.xlsx') → {'ncaa': True, 'conferencia': 'Sec', ...}."""
    stem = re.sub(r"(\.xlsx?|\.csv)+$", "", Path(nombre_archivo).name, flags=re.I)
    stem = re.sub(r"xlsx$", "", stem, flags=re.I)
    clave = _clave_archivo(stem)
    ncaa = re.match(r"^ncaa_(.+)$", clave)
    if ncaa:
        resto = re.sub(r"_(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(_.*)?$", "", ncaa.group(1))
        anio = re.search(r"(20\d{2})(?!.*20\d{2})", clave)
        resto = re.sub(r"_?20\d{2}.*$", "", resto)
        conf = " ".join(w.capitalize() for w in resto.split("_") if w)
        return {"ncaa": True, "conferencia": conf, "temporada": anio.group(1) if anio else str(date.today().year),
                "pais": "United States", "nombre": "NCAA"}
    m = re.match(r"^(.*?)_((?:19|20)?\d{2})_((?:19|20)?\d{2})$", clave)
    if m and len(m.group(3)) in (2, 4):
        base, a, b = m.group(1), m.group(2), m.group(3)
        a = int(a) + (2000 if len(a) == 2 else 0)
        b = int(b) + (2000 if len(b) == 2 else 0)
        if b != a + 1:
            return None
        temporada, tipo = f"{a}/{b}", "futbolistico"
    else:
        m = re.match(r"^(.*?)_((?:19|20)\d{2})$", clave)
        if not m:
            return None
        base, temporada, tipo = m.group(1), m.group(2), "natural"
    liga = LIGAS.get(base)
    if not liga:
        return None
    return {**liga, "ncaa": False, "base": base, "temporada": temporada, "tipo": tipo}


# ── Lectura y unión de filas ─────────────────────────────────────────────────

def leer_excel(path: str) -> List[Dict[str, Any]]:
    from .wyscout_excel import read_wyscout_excel
    return read_wyscout_excel(path)


def _f(v: Any) -> Optional[float]:
    try:
        x = float(v)
        return None if x != x else x
    except (TypeError, ValueError):
        return None


def unir_filas(filas: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Una sola fila para la misma jugadora con dos o más filas (cambio de club en la temporada): totales
    sumados, p90 y porcentajes ponderados por minutos; textos (club, posición) de la fila con más minutos."""
    if len(filas) == 1:
        return filas[0]
    mins = [max(_f(r.get("Minutes played")) or 0.0, 0.0) for r in filas]
    total = sum(mins) or 1.0
    base = dict(filas[mins.index(max(mins))])
    for col in base:
        vals = [_f(r.get(col)) for r in filas]
        if col in FIJAS or all(v is None for v in vals) or isinstance(base[col], str):
            continue
        if col in TOTALES:
            base[col] = sum(v or 0.0 for v in vals)
        else:
            base[col] = sum((v or 0.0) * m for v, m in zip(vals, mins)) / total
    return base


# ── Vínculo con las jugadoras existentes ─────────────────────────────────────

def _tokens(*textos: Any) -> List[str]:
    out: List[str] = []
    for t in textos:
        out.extend(normalizar(t).split())
    return out


# Letras cirílicas/griegas que Wyscout mete a veces en lugar de las latinas ("А. Janssens")
_HOMOGLIFOS = str.maketrans("АВЕКМНОРСТХаеорсухΑΒΕΚΜΝΟΡΤΧ", "ABEKMHOPCTXaeopcyxABEKMNOPTX")
# Nombres de país distintos entre Wyscout y las fichas
PAISES = {"republic of ireland": "ireland", "korea republic": "south korea", "korea dpr": "north korea",
          "china pr": "china", "czechia": "czech republic", "turkiye": "turkey", "usa": "united states",
          "cote d ivoire": "ivory coast", "bosnia herzegovina": "bosnia and herzegovina",
          "congo dr": "dr congo", "cape verde islands": "cape verde"}


def _pais(texto: Any) -> str:
    n = normalizar(texto)
    return PAISES.get(n, n)


def parecido_wyscout(p: Dict[str, Any], nombre_wy: str) -> float:
    """Parecido 0-100 entre la ficha y el nombre de Wyscout, que suele venir abreviado ('H. Damman',
    'M. J. Smith'): la inicial debe ser la de un nombre de pila y los apellidos los de la ficha. 96 = todos los
    apellidos; 86 = solo parte de un apellido compuesto ('P. Tchidjo Bomie' / 'Paola Tchidjo'), que solo vale
    con el club."""
    wt = normalizar(str(nombre_wy or "").translate(_HOMOGLIFOS)).split()
    if not wt:
        return 0.0
    iniciales = []
    while len(wt) > 1 and len(wt[0]) == 1:
        iniciales.append(wt.pop(0))
    if not iniciales:
        return sim_nombre(p, " ".join(wt))
    toks = set(_tokens(p.get("name"), p.get("first_name"), p.get("last_name"), p.get("match_name")))
    usados = set()
    for a in wt:
        t = next((t for t in toks if t not in usados and (t == a or (len(a) > 3 and fuzz.ratio(t, a) >= 88))), None)
        if t:
            usados.add(t)
    completo = len(usados) == len(wt)
    if not usados or (not completo and not any(len(t) >= 4 for t in usados)):
        return 0.0
    pila = _tokens(p.get("first_name")) or _tokens(p.get("name"))[:-1] or []
    if not (any(t.startswith(iniciales[0]) for t in pila if t not in usados) or
            any(t.startswith(iniciales[0]) for t in toks - usados)):
        return 0.0
    return 96.0 if completo else 86.0


class Emparejador:
    """Índice de todas las jugadoras (por apellido) para vincular filas de Wyscout con fichas existentes."""

    def __init__(self, store: Store, comp_id: str, sd_code: Optional[str] = None, pais: Optional[str] = None,
                 estricto: bool = False):
        """`estricto`: solo con el mismo club o una importación anterior de la competición (NCAA: en EE. UU.
        edad + país no distingue a nadie)."""
        self.comp_id, self.sd_code, self.pais, self.estricto = comp_id, sd_code, pais, estricto
        self.jugadoras: Dict[str, Dict[str, Any]] = {}
        self.indice: Dict[str, set] = defaultdict(set)
        self.equipos = {t["id"]: t for t in store.select_all(
            "teams", "id,name,country,sd_league_code,competition_id,league_name,badge_url")}
        # Clubes de la jugadora en esta competición en importaciones anteriores (temporadas pasadas o la misma)
        self.previas: Dict[str, set] = defaultdict(set)
        # Club de Wyscout (normalizado) → nombres de los equipos que le corresponden en la BD, aprendido de las
        # jugadoras ya vinculadas (Soccerdonna llama "SC Vier-und Marschlande" al Gent)
        self.alias: Dict[str, set] = defaultdict(set)
        for r in store.select_all("player_season_stats", "player_id,team_id", competition_id=comp_id):
            self.previas[r["player_id"]].add(r.get("team_id"))
        for p in store.select_all("players", "id,name,first_name,last_name,match_name,birth_date,country,"
                                             "current_team_id,sd_league_code,sd_id,cz_id,primary_position,grupo_demarcacion"):
            self.anadir(p)

    def anadir(self, p: Dict[str, Any]):
        self.jugadoras[p["id"]] = p
        for t in set(_tokens(p.get("name"), p.get("last_name"), p.get("match_name"))):
            if len(t) >= 3:
                self.indice[t].add(p["id"])

    def _clubes(self, p: Dict[str, Any]) -> List[str]:
        ids = {p.get("current_team_id")} | self.previas.get(p["id"], set())
        return [self.equipos[i]["name"] for i in ids if i in self.equipos and self.equipos[i].get("name")]

    def candidatos(self, rec: Dict[str, Any], clubes_fila: List[str]) -> List[Tuple[float, str]]:
        nombre = str(rec.get("Player") or "").strip()
        wt = [t for t in normalizar(nombre.translate(_HOMOGLIFOS)).split() if len(t) >= 3]
        ids = set()
        for t in wt:
            ids |= self.indice.get(t, set())
        edad_wy = _f(rec.get("Age"))
        paises = {_pais(x) for c in ("Passport country", "Birth country")
                  for x in str(rec.get(c) or "").split(",") if x.strip()}
        clubes_norm = [normalizar_club(c) for c in clubes_fila if c]
        clubes_norm += [normalizar_club(a) for c in clubes_norm for a in self.alias.get(c, ())]
        out = []
        for pid in ids:
            p = self.jugadoras[pid]
            sim = parecido_wyscout(p, nombre)
            if sim < 85:
                continue
            edad = _edad(p.get("birth_date"))
            dif = abs(edad - edad_wy) if (edad is not None and edad_wy) else None
            if dif is not None and dif >= 4:
                continue
            edad_ok = dif is not None and dif <= 1
            club = max((fuzz.token_set_ratio(a, normalizar_club(b)) for a in clubes_norm for b in self._clubes(p)),
                       default=0)
            club_ok = club >= 85
            if (dif is not None and dif >= 3 and not club_ok) or (sim < 90 and not club_ok):
                continue
            pais_ok = bool(p.get("country")) and _pais(p["country"]) in paises
            previa = pid in self.previas
            liga_ok = bool(self.sd_code) and p.get("sd_league_code") == self.sd_code
            if self.estricto and not (club_ok or previa):
                continue
            if not (club_ok or (previa and (edad_ok or sim >= 95)) or (edad_ok and pais_ok)
                    or (edad_ok and (liga_ok or sim >= 96))):
                continue
            ficha = bool(p.get("sd_id") or p.get("cz_id"))  # visible en la web
            puntos = sim + 60 * club_ok + 40 * edad_ok + 15 * pais_ok + 30 * previa + 10 * liga_ok + 5 * ficha
            out.append((puntos, pid))
        return sorted(out, reverse=True)

    def _asignar(self, filas: List[Tuple[Dict[str, Any], List[str]]], log: bool) -> List[Optional[str]]:
        propuestas = []
        for i, (rec, clubes) in enumerate(filas):
            cands = self.candidatos(rec, clubes)
            if not cands:
                continue
            if len(cands) > 1 and cands[0][0] - cands[1][0] < 10:
                if log:
                    logger.info(f"  Ambigua: {rec.get('Player')} ({', '.join(clubes)}) → "
                                f"{[self.jugadoras[c[1]]['name'] for c in cands[:3]]}")
                continue
            propuestas.append((cands[0][0], i, cands[0][1]))
        out: List[Optional[str]] = [None] * len(filas)
        duena: Dict[str, Tuple[str, Any]] = {}
        for puntos, i, pid in sorted(propuestas, reverse=True):
            rec = filas[i][0]
            firma = (normalizar(rec.get("Player")), _f(rec.get("Age")))
            if pid in duena:
                (n0, e0), (n1, e1) = duena[pid], firma
                if n0 != n1 or (e0 and e1 and abs(e0 - e1) > 1):
                    continue
                if e1 is None:
                    firma = duena[pid]
            duena[pid] = firma
            out[i] = pid
        return out

    def aprender_clubes(self, filas: List[Tuple[Dict[str, Any], List[str]]], asignadas: List[Optional[str]],
                        min_votos: int = 3):
        """Club de Wyscout → equipo de la BD que tienen la mayoría (>= 50 % y >= min_votos) de sus jugadoras
        ya vinculadas, contando solo las que siguen en el mismo club (Team == Team within selected timeframe)."""
        votos: Dict[str, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
        for (rec, clubes), pid in zip(filas, asignadas):
            if not pid or len(clubes) != 1:
                continue
            tid = self.jugadoras[pid].get("current_team_id")
            if tid in self.equipos:
                votos[normalizar_club(clubes[0])][tid] += 1
        self.club_equipo: Dict[str, str] = {}
        for club, v in votos.items():
            tid, n = max(v.items(), key=lambda x: x[1])
            if n >= min_votos and n * 2 >= sum(v.values()):
                self.alias[club].add(self.equipos[tid]["name"])
                self.club_equipo[club] = tid

    def asignar(self, filas: List[Tuple[Dict[str, Any], List[str]]]) -> List[Optional[str]]:
        """Una ficha por fila (o None). Dos filas no pueden quedarse la misma ficha (salvo la misma jugadora
        repetida por cambio de club: mismo nombre y edad); si dos fichas empatan, ninguna. Dos pasadas: la
        segunda con los clubes aprendidos de la primera."""
        primera = self._asignar(filas, log=False)
        self.aprender_clubes(filas, primera)
        return self._asignar(filas, log=True)


# ── Equipos ──────────────────────────────────────────────────────────────────

def resolver_equipo(emp: Emparejador, nombre: str, pais: Optional[str], sd_code: Optional[str],
                    comp_ids: set) -> Optional[Dict[str, Any]]:
    """Equipo existente con el mismo nombre (club de Soccerdonna de la liga, o de Opta/Wyscout del país)."""
    n = normalizar_club(nombre)
    if not n:
        return None
    votado = emp.equipos.get(getattr(emp, "club_equipo", {}).get(n))
    if votado and ((sd_code and votado.get("sd_league_code") == sd_code) or votado.get("competition_id") in comp_ids):
        return votado
    mejor, puntos = None, 0.0
    for t in emp.equipos.values():
        de_liga = (sd_code and t.get("sd_league_code") == sd_code) or t.get("competition_id") in comp_ids
        if not de_liga and (not pais or t.get("country") != pais):
            continue
        tn = normalizar_club(t.get("name"))
        s = 100.0 if tn == n else max(fuzz.token_set_ratio(n, tn) - 4, fuzz.ratio(n, tn))
        s += 3 * bool(de_liga) + 1 * bool(t.get("badge_url"))
        if s > puntos:
            mejor, puntos = t, s
    return mejor if puntos >= 90 else None


# ── Temporada, filas de player_season_stats y guardado ───────────────────────

def filas_pss(df: pd.DataFrame, comp_id: str, season_id: str, ts: str) -> List[Dict[str, Any]]:
    """Mismo formato que scoring.filas_season_stats (Opta)."""
    def r1(v):
        return round(float(v), 1) if pd.notna(v) else None
    out = []
    for _, r in df.iterrows():
        mins, pj = int(r["minutes_played"]), int(r["matches_played"])
        out.append({
            "player_id": r["player_id"], "season_id": season_id, "competition_id": comp_id,
            "team_id": r["team_id"], "demarcacion": r["demarcacion"], "grupo_demarcacion": r["grupo_demarcacion"],
            "matches_played": pj, "matches_70m": min(pj, int(mins // 70)), "starts": min(pj, int(round(mins / 85))),
            "minutes_played": mins, "starter_pct": round(min(100.0, mins / 85 / pj * 100), 1) if pj else 0.0,
            **{c: float(r[c]) for c in ("score_general", "score_ofensivo", "score_defensivo",
                                        "score_comportamiento", "score_abp")},
            **{c: float(r[c]) for c in ("percentile_general", "percentile_ofensivo", "percentile_defensivo",
                                        "percentile_comportamiento", "percentile_abp")},
            **{c: r1(r[c]) for c in ("nota_global", "nota_ataque", "nota_construccion", "nota_defensa",
                                     "nota_balon_parado", "nota_disponibilidad")},
            "goals_p90": round(float(r["_goals_p90"]), 3), "assists_p90": round(float(r["_assists_p90"]), 3),
            "xg_p90": round(float(r["_xg_p90"]), 3), "xa_p90": round(float(r["_xa_p90"]), 3),
            "passes_p90": round(float(r["_passes_p90"]), 3), "passes_pct": round(float(r["_passes_pct"]), 2),
            "progressive_passes_p90": round(float(r["_progressive_passes_p90"]), 3),
            "takeons_p90": round(float(r["_takeons_p90"]), 3), "takeons_pct": round(float(r["_takeons_pct"]), 2),
            "tackles_p90": round(float(r["_tackles_p90"]), 3), "tackles_pct": round(float(r["_tackles_pct"]), 2),
            "interceptions_p90": round(float(r["_interceptions_p90"]), 3),
            "aerials_p90": round(float(r["_aerials_p90"]), 3), "aerials_pct": round(float(r["_aerials_pct"]), 2),
            "radar_data": r["radar_data"], "updated_at": ts,
        })
    return out


def reemplazar_temporada(store: Store, comp_id: str, season_id: str, pss: List[Dict[str, Any]]) -> int:
    """Sustituye la liga-temporada entera (reimportar = actualizar). Las fichas "wyscout-p-" que se quedan sin
    ninguna estadística (p. ej. ahora vinculadas a su ficha de Soccerdonna) se borran. Devuelve cuántas."""
    antes = {r["player_id"] for r in store.select_all("player_season_stats", "player_id",
                                                       competition_id=comp_id, season_id=season_id)}
    store.delete("player_season_stats", competition_id=comp_id, season_id=season_id)
    store.upsert("player_season_stats", pss, on_conflict="player_id,season_id,demarcacion", batch=200)
    ahora = {r["player_id"] for r in pss}
    borradas = 0
    for pid in sorted(p for p in antes - ahora if p.startswith("wyscout-p-")):
        if store.select_all("player_season_stats", "player_id", player_id=pid):
            continue
        try:
            store.delete("players", id=pid)
            borradas += 1
        except Exception as e:  # referenciada (informes, seguimiento...): se deja
            logger.info(f"  {pid} sin estadísticas pero referenciada, se mantiene ({e})")
    return borradas


def completar_demarcaciones(store: Store, pss: List[Dict[str, Any]], ts: str) -> int:
    """Fichas vinculadas sin demarcación (de Soccerdonna sin partidos de Opta: 'Desconocida'): toman la de Wyscout
    (la de más minutos). Nunca pisa una demarcación conocida."""
    from .demarcaciones import SIN_DEMARCACION
    mejor: Dict[str, Dict[str, Any]] = {}
    for r in pss:
        if r.get("demarcacion") and (r["player_id"] not in mejor
                                     or (r.get("minutes_played") or 0) > (mejor[r["player_id"]].get("minutes_played") or 0)):
            mejor[r["player_id"]] = r
    if not mejor:
        return 0
    sin = {p["id"] for p in store.select_all("players", "id,primary_position")
           if p["id"] in mejor and p.get("primary_position") in SIN_DEMARCACION}
    for pid in sin:
        r = mejor[pid]
        store.update("players", {"primary_position": r["demarcacion"], "grupo_demarcacion": r.get("grupo_demarcacion"),
                                 "updated_at": ts}, id=pid)
    return len(sin)


def fechas_temporada(store: Store, opta_comp: Optional[str], nombre: str, tipo: str) -> Tuple[str, str]:
    if opta_comp:
        for s in store.select_all("seasons", "name,start_date,end_date", competition_id=opta_comp):
            if s.get("name") == nombre and s.get("start_date") and s.get("end_date"):
                return s["start_date"], s["end_date"]
    a = int(nombre[:4])
    return (f"{a}-08-01", f"{a + 1}-06-30") if tipo == "futbolistico" else (f"{a}-03-01", f"{a}-12-15")


def guardar_competicion(store: Store, comp: Dict[str, Any], season: Dict[str, Any]):
    """Competición y temporada; la temporada activa es la más reciente importada."""
    previas = store.select_all("seasons", "id,name,start_date", competition_id=comp["id"])
    todas = {s["id"]: s for s in previas}
    todas[season["id"]] = season
    activa = max(todas.values(), key=lambda s: (str(s.get("start_date") or ""), str(s.get("name"))))["id"]
    ts = datetime.now(timezone.utc).isoformat()
    store.upsert("competitions", [{**comp, "active_season_id": activa, "updated_at": ts}], on_conflict="id")
    store.upsert("seasons", [{**season, "is_active": season["id"] == activa, "updated_at": ts}], on_conflict="id")
    for s in previas:
        if s["id"] != season["id"]:
            store.update("seasons", {"is_active": s["id"] == activa}, id=s["id"])
    return activa


def _progreso(on: bool, pct: int, paso: str, detalle: str = ""):
    if on:
        print(f"PROGRESS:{json.dumps({'pct': pct, 'step': paso, 'detail': detalle}, ensure_ascii=False)}", flush=True)


# ── Importación de una liga-temporada ────────────────────────────────────────

def importar(path: str, meta: Dict[str, Any], dry_run: bool = False, progress: bool = False,
             store: Optional[Store] = None) -> Dict[str, Any]:
    from .scoring import puntuar_temporada
    from .wyscout_excel import build_metric_row, map_wyscout_position

    nombre_arch = meta.get("archivo") or Path(path).name
    store = store or Store(get_supabase_client())
    escribir = not dry_run
    _progreso(progress, 5, "Leyendo Excel", nombre_arch)
    registros = leer_excel(path)
    if not registros:
        raise ValueError(f"{nombre_arch}: sin filas de jugadoras")

    sd_liga = {}
    if meta.get("sd"):
        sd_liga = next(iter(store.select_all("sd_leagues", "code,name,country,opta_competition_id",
                                             code=meta["sd"])), {}) or {}
    pais = meta["pais"]
    nombre_liga = meta.get("nombre") or sd_liga.get("name")
    comp_id = f"wyscout-{slugify(meta['clave'])}"
    season_id = f"{comp_id}-{slugify(meta['temporada'])}"
    opta_comp = sd_liga.get("opta_competition_id")
    tier = None
    if opta_comp:
        tier = next(iter(store.select_all("competitions", "tier", id=opta_comp)), {}).get("tier")

    _progreso(progress, 12, "Cargando jugadoras para vincular", f"{nombre_liga} {meta['temporada']} · {len(registros)} filas")
    emp = Emparejador(store, comp_id, meta.get("sd"), pais)
    comp_ids = {comp_id, opta_comp} - {None}

    # 1. Equipos (club en la temporada y club actual)
    ts = datetime.now(timezone.utc).isoformat()
    equipos_nuevos: Dict[str, Dict[str, Any]] = {}
    cache_eq: Dict[str, str] = {}

    def equipo(nombre: str) -> Optional[str]:
        nombre = (nombre or "").strip()
        if not nombre:
            return None
        if nombre not in cache_eq:
            t = resolver_equipo(emp, nombre, pais, meta.get("sd"), comp_ids)
            if t:
                cache_eq[nombre] = t["id"]
            else:
                tid = f"wyscout-t-{slugify(pais)}-{slugify(nombre)}"
                equipos_nuevos[tid] = {"id": tid, "name": nombre, "short_name": nombre, "country": pais,
                                       "competition_id": comp_id, "league_name": nombre_liga,
                                       "sd_league_code": meta.get("sd"), "updated_at": ts}
                emp.equipos[tid] = equipos_nuevos[tid]
                cache_eq[nombre] = tid
        return cache_eq[nombre]

    filas = []
    for rec in registros:
        en_temporada = str(rec.get("Team within selected timeframe") or rec.get("Team") or "").strip()
        actual = str(rec.get("Team") or "").strip()
        filas.append((rec, [c for c in dict.fromkeys([en_temporada, actual]) if c]))

    # 2. Vínculo con fichas existentes
    _progreso(progress, 30, "Vinculando jugadoras", f"{len(filas)} filas de Wyscout")
    asignadas = emp.asignar(filas)

    # 3. Fichas nuevas para las que no existen; las filas repetidas de una jugadora se unen
    por_jugadora: Dict[str, List[Dict[str, Any]]] = defaultdict(list)
    club_temporada: Dict[str, str] = {}
    nuevas: Dict[str, Dict[str, Any]] = {}
    for (rec, clubes), pid in zip(filas, asignadas):
        nombre = str(rec.get("Player") or "").strip()
        if not pid:
            edad = _f(rec.get("Age"))
            anio = date.today().year - int(edad) if edad else None
            h = hashlib.md5(f"{comp_id}:{normalizar(nombre)}:{anio}:{normalizar_club(clubes[0])}".encode()).hexdigest()[:12]
            pid = f"wyscout-p-{h}"
            if pid not in nuevas and pid not in emp.jugadoras:
                dem, grupo = map_wyscout_position(rec.get("Position"))
                altura, peso = _f(rec.get("Height")) or 0, _f(rec.get("Weight")) or 0
                nuevas[pid] = {
                    "id": pid, "sd_id": -int(h, 16), "name": nombre, "match_name": nombre,
                    "country": str(rec.get("Passport country") or rec.get("Birth country") or "").split(",")[0].strip() or None,
                    "birth_date": f"{anio}-01-01" if anio else None,
                    "height": int(altura) if altura > 0 else None, "weight": int(peso) if peso > 0 else None,
                    "primary_position": dem, "grupo_demarcacion": grupo,
                    "current_team_id": equipo(clubes[-1]), "current_league_name": nombre_liga,
                    "sd_league_code": meta.get("sd"), "updated_at": ts,
                }
                emp.anadir(nuevas[pid])
        por_jugadora[pid].append(rec)
    vinculadas = sum(1 for pid in por_jugadora if not pid.startswith("wyscout-p-") or pid in emp.previas)

    metricas = []
    for pid, recs in por_jugadora.items():
        rec = unir_filas(recs)
        tid = equipo(str(rec.get("Team within selected timeframe") or rec.get("Team") or ""))
        club_temporada[pid] = tid
        metricas.append(build_metric_row(rec, pid, tid))

    # 4. Rating tipo Opta frente a la liga-temporada
    _progreso(progress, 55, "Calculando ratings tipo Opta", f"{len(metricas)} jugadoras")
    from .demarcacion_manual import aplicar, demarcaciones_manuales
    df = puntuar_temporada(aplicar(pd.DataFrame(metricas), demarcaciones_manuales(store)), nivel=NOTA_MEDIA_LIGA)
    pss = filas_pss(df, comp_id, season_id, ts)

    # 5. Guardar
    inicio, fin = fechas_temporada(store, opta_comp, meta["temporada"], meta.get("tipo", "natural"))
    borradas = 0
    if escribir:
        _progreso(progress, 75, "Guardando en Supabase", f"{len(pss)} filas de temporada")
        activa = guardar_competicion(
            store,
            {"id": comp_id, "name": nombre_liga, "country": pais, "code": meta["clave"][:16],
             **({"tier": tier} if tier else {})},
            {"id": season_id, "competition_id": comp_id, "name": meta["temporada"], "start_date": inicio,
             "end_date": fin})
        # Club actual de las fichas "wyscout-p-" ya existentes (solo con la temporada activa). Se resuelve ANTES de
        # guardar los equipos: puede crear equipos nuevos, que deben existir antes que la ficha (clave foránea)
        cambios = []
        if activa == season_id:
            for pid in [p for p in por_jugadora if p.startswith("wyscout-p-") and p not in nuevas]:
                rec = unir_filas(por_jugadora[pid])
                cambios.append((pid, equipo(str(rec.get("Team") or "")) or club_temporada[pid]))
        store.upsert("teams", list(equipos_nuevos.values()), on_conflict="id")
        store.upsert("players", list(nuevas.values()), on_conflict="id")
        for pid, tid in cambios:
            store.update("players", {"current_team_id": tid, "current_league_name": nombre_liga, "updated_at": ts}, id=pid)
        _progreso(progress, 88, "Reemplazando estadísticas de la temporada", f"{len(pss)} filas")
        borradas = reemplazar_temporada(store, comp_id, season_id, pss)
        completar_demarcaciones(store, pss, ts)

    top = sorted(({"name": emp.jugadoras[r["player_id"]]["name"], "rating": r["nota_global"]}
                  for r in pss if r["nota_global"] is not None), key=lambda x: -x["rating"])[:5]
    _progreso(progress, 100, "Completado", f"{nombre_liga} {meta['temporada']}")
    res = {
        "archivo": nombre_arch, "competition_id": comp_id, "season_id": season_id,
        "league_name": f"{nombre_liga} ({pais}) {meta['temporada']}", "filas": len(registros),
        "players": len(pss), "vinculadas": vinculadas, "nuevas": len(nuevas),
        "teams": len(set(club_temporada.values())), "equipos_nuevos": len(equipos_nuevos),
        "crests_matched": 0, "photos_found": 0, "fichas_borradas": borradas,
        "top_sample": top, "dry_run": dry_run,
    }
    logger.info(f"✔ {res['league_name']}: {len(pss)} jugadoras ({vinculadas} vinculadas, {len(nuevas)} nuevas), "
                f"{len(equipos_nuevos)} equipos nuevos")
    return res


def importar_archivo(path: str, nombre_original: Optional[str] = None, dry_run: bool = False,
                     progress: bool = False, store: Optional[Store] = None, **ncaa) -> Dict[str, Any]:
    """Detecta la liga por el nombre y la importa (NCAA → wyscout_excel.import_wyscout_excel)."""
    nombre = nombre_original or Path(path).name
    meta = detectar(nombre)
    if not meta and ncaa.get("league"):
        meta = {"ncaa": True, "nombre": ncaa["league"], "conferencia": ncaa.get("conference", ""),
                "temporada": ncaa.get("season") or str(date.today().year), "pais": ncaa.get("country") or "USA"}
    if not meta:
        raise ValueError(f"No se reconoce la liga del archivo '{nombre}'. Formato esperado País_Liga_Temporada "
                         f"(ej. Belgium_super_league_25_26.xlsx) o NCAA_<conferencia>; añade la liga a LIGAS en "
                         f"pipeline/wyscout_ligas.py.")
    if meta["ncaa"]:
        from .wyscout_excel import import_wyscout_excel
        res = import_wyscout_excel(
            file_path=path, league_name=meta["nombre"], conference=meta["conferencia"],
            country=meta["pais"], season_name=meta["temporada"],
            espn_url=ncaa.get("espn_url") or "https://www.espn.com/soccer/teams/_/league/usa.ncaa.w.1",
            fetch_photos=bool(ncaa.get("photos")), dry_run=dry_run, progress=progress)
        res["archivo"] = nombre
        return res
    meta["archivo"] = nombre
    return importar(path, meta, dry_run=dry_run, progress=progress, store=store)


def migrar_metricas_legado(met: Dict[str, Any]) -> Dict[str, Any]:
    """Métricas de Wyscout guardadas con el mapeo antiguo → significado de Opta: "Assists" estaba en
    of_asistencias_p90 (en Opta = pases clave) y "Head goals" en of_remates_cabeza_p90 (en Opta = remates)."""
    met = dict(met)
    if "of_asistencia_gol_p90" not in met and "of_asistencias_p90" in met:
        met["of_asistencia_gol_p90"] = met.pop("of_asistencias_p90")
    if "of_goles_cabeza_p90" not in met and "of_remates_cabeza_p90" in met:
        met["of_goles_cabeza_p90"] = met.pop("of_remates_cabeza_p90")
    return met


def recalcular_notas(store: Store, comp: Optional[str] = None, dry_run: bool = False) -> int:
    """Recalcula las notas de las temporadas de Wyscout ya importadas (tras cambiar la escala en config.py) con los
    valores p90 guardados en radar_data.metricas: sin Excel ni nuevo vínculo de jugadoras. Solo reescribe notas,
    scores, percentiles y radar_data (conserva los similares)."""
    from .scoring import puntuar_temporada
    rating_cols = [f"{p}_{k}" for p in ("score", "percentile")
                   for k in ("general", "ofensivo", "defensivo", "comportamiento", "abp")]
    nota_cols = ["nota_global", "nota_ataque", "nota_construccion", "nota_defensa", "nota_balon_parado",
                 "nota_disponibilidad"]
    comps = [c["id"] for c in store.select_all("competitions", "id") if c["id"].startswith("wyscout-")
             and (not comp or c["id"] == comp)]
    from .demarcacion_manual import aplicar, demarcaciones_manuales
    manuales = demarcaciones_manuales(store)
    total = 0
    for cid in sorted(comps):
        filas = store.select_all("player_season_stats", "*", competition_id=cid)
        for sid in sorted({f["season_id"] for f in filas}):
            fs = [f for f in filas if f["season_id"] == sid]
            entrada = []
            for f in fs:
                rd = f.get("radar_data") or {}
                met = migrar_metricas_legado({k: v[0] for k, v in (rd.get("metricas") or {}).items()
                                              if not k.startswith("_") and isinstance(v, list) and v and v[0] is not None})
                entrada.append({**met, "player_id": f["player_id"], "team_id": f.get("team_id"),
                                "demarcacion": f.get("demarcacion"), "grupo_demarcacion": f.get("grupo_demarcacion"),
                                "minutes_played": int(f.get("minutes_played") or 0),
                                "matches_played": int(f.get("matches_played") or 0),
                                "_heatmap": rd.get("heatmap"), "_pases": rd.get("pases"),
                                "_demarcaciones": rd.get("demarcaciones")
                                or {f.get("demarcacion"): {"min": int(f.get("minutes_played") or 0),
                                                           "pj": int(f.get("matches_played") or 0)}}})
            df = puntuar_temporada(aplicar(pd.DataFrame(entrada), manuales), nivel=NOTA_MEDIA_LIGA)
            ts = datetime.now(timezone.utc).isoformat()
            nuevas, viejas = [], []
            for f, (_, r) in zip(fs, df.iterrows()):
                rd_viejo = f.get("radar_data") or {}
                rd = dict(r["radar_data"])
                if "similares" in rd_viejo:
                    rd["similares"] = rd_viejo["similares"]
                fila = {k: v for k, v in f.items() if k not in ("id", "perfil")}
                if r["demarcacion"] != f.get("demarcacion"):  # demarcación manual: la fila cambia de clave
                    fila.update({"demarcacion": r["demarcacion"], "grupo_demarcacion": r["grupo_demarcacion"]})
                    viejas.append(f["id"])
                fila.update({c: float(r[c]) for c in rating_cols})
                fila.update({c: (round(float(r[c]), 1) if pd.notna(r[c]) else None) for c in nota_cols})
                fila.update({"radar_data": rd, "updated_at": ts})
                nuevas.append(fila)
            antes = sorted((f.get("nota_global") or 0 for f in fs), reverse=True)[:3]
            despues = sorted((n["nota_global"] or 0 for n in nuevas), reverse=True)[:3]
            logger.info(f"{cid} {sid}: {len(nuevas)} filas · top3 {antes} → {despues}")
            if not dry_run:
                store.upsert("player_season_stats", nuevas, on_conflict="player_id,season_id,demarcacion", batch=50)
                if viejas:
                    store.delete_in("player_season_stats", "id", viejas, batch=50)
                completar_demarcaciones(store, nuevas, ts)
            total += len(nuevas)
    return total


def _orden(path: Path) -> Tuple[str, str]:
    m = detectar(path.name) or {}
    return (m.get("clave", path.name), m.get("temporada", ""))


def main():
    ap = argparse.ArgumentParser(description="Importar estadísticas de Wyscout (Excel) por liga-temporada")
    ap.add_argument("--file", action="append", default=[], help="Archivo .xlsx (se puede repetir)")
    ap.add_argument("--dir", help="Carpeta con los .xlsx (los que no se reconocen se saltan)")
    ap.add_argument("--nombre", help="Nombre original del archivo (si --file es un temporal)")
    ap.add_argument("--detectar", help="Solo muestra liga/temporada detectadas para este nombre")
    ap.add_argument("--recalcular", action="store_true",
                    help="Recalcula las notas de las temporadas ya importadas (sin Excel); con --comp, solo esa")
    ap.add_argument("--comp", help="Con --recalcular: id de la competición (wyscout-...)")
    ap.add_argument("--dry-run", action="store_true", help="Lee la BD y vincula, pero no escribe")
    ap.add_argument("--progress", action="store_true", help="Emitir progreso por stdout (panel /admin)")
    # Archivos NCAA / no reconocidos (panel /admin)
    ap.add_argument("--league", default="")
    ap.add_argument("--conference", default="")
    ap.add_argument("--country", default="")
    ap.add_argument("--season", default="")
    ap.add_argument("--espn-url", default="")
    ap.add_argument("--photos", action="store_true")
    a = ap.parse_args()

    if a.detectar:
        print(json.dumps(detectar(a.detectar), ensure_ascii=False))
        return
    if a.recalcular:
        n = recalcular_notas(Store(get_supabase_client()), a.comp, a.dry_run)
        logger.info(f"✔ Notas recalculadas: {n} filas{' (dry-run)' if a.dry_run else ''}")
        return
    rutas = [Path(f) for f in a.file]
    if a.dir:
        rutas += sorted((p for p in Path(a.dir).expanduser().glob("*.xlsx")
                         if not p.name.startswith(("~$", "00_")) and detectar(p.name)), key=_orden)
    if not rutas:
        ap.error("indica --file o --dir")
    ncaa = {"league": a.league, "conference": a.conference, "country": a.country, "season": a.season,
            "espn_url": a.espn_url, "photos": a.photos}
    store = Store(get_supabase_client())
    resultados, errores = [], []
    for i, p in enumerate(rutas, 1):
        logger.info(f"[{i}/{len(rutas)}] {p.name}")
        try:
            resultados.append(importar_archivo(str(p), a.nombre if len(rutas) == 1 else None, a.dry_run,
                                               a.progress, store, **ncaa))
        except Exception as e:
            logger.error(f"{p.name}: {e}", exc_info=not isinstance(e, ValueError))
            errores.append({"archivo": p.name, "error": str(e)})
    if len(rutas) == 1 and resultados:
        print(json.dumps(resultados[0], ensure_ascii=False, default=str), flush=True)
    else:
        print(json.dumps({"resultados": resultados, "errores": errores}, ensure_ascii=False, default=str), flush=True)
    if errores and not resultados:
        raise SystemExit(errores[0]["error"] if len(rutas) == 1 else 1)


if __name__ == "__main__":
    main()
