"""
pipeline/plantillas_semanal.py
Repaso semanal de plantillas: solo se actualizan los equipos con movimientos.
  1. Fichajes   Página "Latest transfers" de Soccerdonna de cada liga (una petición por liga): altas y bajas de los
                últimos --dias-fichajes que la base aún no refleja.
  2. Opta       Partidos de los últimos --dias-opta ya descargados: jugadoras que jugaron con un equipo sin estar en su
                plantilla.
  3. Equipos    Plantilla de Soccerdonna de los equipos señalados por 1 o 2, comparada con la base: altas (ficha
                completa, con sd_ligas.descargar) y bajas (club de hoy según su ficha; la descarga normal solo mira a
                quien está en una plantilla, así que una baja sin nuevo club se quedaba en el antiguo).

Ligas de ceroacero (Argentina, Brasil): no hay página de fichajes con fechas, así que se comparan las plantillas de todos
los equipos y solo se abren las fichas de las que cambian.

Uso:
    python -m pipeline.plantillas_semanal --liga ESP1             Solo informe: no escribe en la base
    python -m pipeline.plantillas_semanal --liga ESP1 --aplicar   Guarda los cambios
"""

import argparse
import logging
import re
import time
from datetime import date, timedelta
from typing import Any, Dict, List, Optional

from . import cz_ligas, traducciones as en
from .ceroacero import BloqueadoError, CZClient
from .fichajes import FRESCO_DIAS, leer_fichajes, url_fichajes
from .photos import normalizar_club
from .sd_ligas import (clubes_liga, descargar, es_copa_internacional, liga_de_club, plantilla, vincular)
from .soccerdonna import SD_CLUB_RETIRADA, SDClient, now_iso
from .storage import Store, get_supabase_client

logger = logging.getLogger("plantillas_semanal")
SD_SIN_CLUB = 442  # "club" de Soccerdonna para las que no tienen equipo
CAMPOS = "id,name,sd_id,sd_url,cz_id,cz_url,fm_team_name,current_team_id,sd_league_code"


def mismo_nombre(a: Optional[str], b: Optional[str]) -> bool:
    return bool(a and b) and normalizar_club(a) == normalizar_club(b)


def senales_fichajes(movs: List[Dict[str, Any]], clubes: Dict[int, Dict[str, Any]], por_sd: Dict[int, Dict[str, Any]],
                     desde: str) -> Dict[int, List[str]]:
    """Club → motivos. Solo cuenta el último movimiento de cada jugadora y solo si la base aún no lo refleja."""
    ultimo: Dict[int, Dict[str, Any]] = {}
    for m in movs:
        if m["date"] >= desde and m["date"] > ultimo.get(m["sd_id"], {}).get("date", ""):
            ultimo[m["sd_id"]] = m
    res: Dict[int, List[str]] = {}
    for m in ultimo.values():
        club = (por_sd.get(m["sd_id"]) or {}).get("fm_team_name")
        txt = f"{m['date']} {m['name']}: {m['club_from']} → {m['club_to']}"
        if m["sd_to"] in clubes and not mismo_nombre(club, clubes[m["sd_to"]]["name"]):
            res.setdefault(m["sd_to"], []).append("alta " + txt)
        if m["sd_from"] in clubes and mismo_nombre(club, clubes[m["sd_from"]]["name"]):
            res.setdefault(m["sd_from"], []).append("baja " + txt)
    return res


def senales_opta(partidos: List[Dict[str, Any]], clubes: Dict[int, Dict[str, Any]], equipo_sd: Dict[str, str],
                 por_id: Dict[str, Dict[str, Any]]) -> Dict[int, List[str]]:
    """Club → jugadoras que han jugado con él (Opta) y que en la base no son de su plantilla."""
    ultimo: Dict[str, Dict[str, Any]] = {}
    for r in partidos:
        if (r["match_date"] or "") > (ultimo.get(r["player_id"], {}).get("match_date") or ""):
            ultimo[r["player_id"]] = r
    res: Dict[int, List[str]] = {}
    for pid, r in ultimo.items():
        sd_team = str(equipo_sd.get(r["team_id"]) or "")
        cid = int(sd_team[3:]) if re.fullmatch(r"sd-\d+", sd_team) else None
        p = por_id.get(pid) or {}
        if cid not in clubes or mismo_nombre(p.get("fm_team_name"), clubes[cid]["name"]):
            continue
        estado = p.get("fm_team_name") or "sin club"
        res.setdefault(cid, []).append(f"opta {str(r['match_date'])[:10]} {p.get('name') or pid} (base: {estado}"
                                       f"{'' if p.get('sd_id') else ', sin ficha de Soccerdonna'})")
    return res


def comparar(kader: List[Dict[str, Any]], club: Dict[str, Any], por_sd: Dict[int, Dict[str, Any]],
             de_la_base: List[Dict[str, Any]]):
    """(altas, bajas) de un club: plantilla de Soccerdonna contra la de la base."""
    ids = {j["sd_id"] for j in kader}
    altas = [j for j in kader if not mismo_nombre((por_sd.get(j["sd_id"]) or {}).get("fm_team_name"), club["name"])]
    return altas, [p for p in de_la_base if p.get("sd_id") and p["sd_id"] not in ids]


def leer_partidos(store: Store, comp: Optional[str], dias: int) -> List[Dict[str, Any]]:
    if not comp:
        return []
    desde, out = (date.today() - timedelta(days=dias)).isoformat(), []
    while True:
        filas = (store.client.table("player_match_stats").select("id,player_id,team_id,match_date,match_id")
                 .eq("competition_id", comp).gte("match_date", desde).order("id")
                 .range(len(out), len(out) + 999).execute().data or [])
        out += filas
        if len(filas) < 1000:
            return out


class Repaso:
    def __init__(self, store: Store, sd: SDClient, aplicar: bool, dias_fichajes: int, dias_opta: int):
        self.store, self.sd, self.aplicar = store, sd, aplicar
        self.dias_fichajes, self.dias_opta = dias_fichajes, dias_opta
        self.ligas = {l["code"]: l for l in store.select_all(
            "sd_leagues", "code,name,country,level,logo_url,url,enabled,opta_competition_id")}
        self.cargar()

    def cargar(self):
        self.jugadoras = self.store.select_all("players", CAMPOS)
        self.por_id = {p["id"]: p for p in self.jugadoras}
        self.por_cz = {int(p["cz_id"]): p for p in self.jugadoras if p.get("cz_id")}
        self.por_sd = {int(p["sd_id"]): p for p in self.jugadoras if p.get("sd_id")}
        equipos = self.store.select_all("teams", "id,name,sd_team_id,sd_league_code")
        self.equipos = {t["id"]: t for t in equipos}
        self.equipo_sd = {t["id"]: t["sd_team_id"] for t in equipos if t.get("sd_team_id")}
        self.opta_de = {v: k for k, v in self.equipo_sd.items()}

    def nivel(self, code: Optional[str]) -> str:
        n = (self.ligas.get(code or "") or {}).get("level") or "Z"
        return n if n.startswith("Tier") else "Z"

    def sigue_en_su_club(self, j: Dict[str, Any], club: Dict[str, Any], liga: Dict[str, Any], ficha) -> bool:
        """Está en dos plantillas y la buena es la que ya tiene la base: el primer equipo (canterana convocada) o, a
        igual nivel, la que dice su ficha."""
        p = self.por_sd.get(j["sd_id"])
        otro = next((t for t in self.equipos.values() if t["id"].startswith("sd-") and t.get("sd_league_code")
                     and mismo_nombre(t["name"], (p or {}).get("fm_team_name"))), None)
        if not otro or otro["id"] == f"sd-{club['sd_id']}":
            return False
        suyo, este = self.nivel(otro["sd_league_code"]), self.nivel(liga["code"])
        if suyo > este or (suyo == este and ficha and ficha.get("club_actual_id") == club["sd_id"]):
            return False
        return any(x["sd_id"] == j["sd_id"] for x in plantilla(self.sd, {"slug": "x", "sd_id": int(otro["id"][3:])}))

    def equipo_de(self, cid: Any) -> Optional[str]:
        """Fila de `teams` del club: la de Opta (estadísticas) si está vinculada; si no, la "sd-"."""
        clave = f"sd-{cid}"
        return self.opta_de.get(clave) or (clave if clave in self.equipos else None)

    def fila_baja(self, ficha: Dict[str, Any]) -> Dict[str, Any]:
        cid = ficha["club_actual_id"]
        fila = {"fm_team_name": en.club(ficha["club_actual_nombre"]), "fm_team_badge_url": ficha.get("club_actual_badge"),
                "current_team_id": self.equipo_de(cid)}
        l = {"code": None, "name": None, "logo_url": None}
        if cid not in (SD_SIN_CLUB, SD_CLUB_RETIRADA):
            l = liga_de_club(self.ligas, ficha, {})
            fila["fm_team_name"] = (self.equipos.get(f"sd-{cid}") or {}).get("name") or fila["fm_team_name"]
        return {**fila, "sd_league_code": l["code"], "current_league_name": l["name"],
                "current_league_logo_url": l["logo_url"], "updated_at": now_iso()}

    def liga(self, liga: Dict[str, Any]) -> Dict[str, Any]:
        t0, pet0 = time.time(), self.sd.peticiones
        clubes = {c["sd_id"]: c for c in clubes_liga(self.sd, liga["url"])}
        movs = leer_fichajes(self.sd.get(url_fichajes(liga["url"]), FRESCO_DIAS) or "")
        if not clubes or not movs:
            logger.warning(f"{liga['code']}: Soccerdonna no devuelve {'clubes' if not clubes else 'fichajes'}")
        fich = senales_fichajes(movs, clubes, self.por_sd, (date.today() - timedelta(days=self.dias_fichajes)).isoformat())
        partidos = leer_partidos(self.store, liga.get("opta_competition_id"), self.dias_opta)
        op = senales_opta(partidos, clubes, self.equipo_sd, self.por_id)
        t_detectar = time.time() - t0
        logger.info(f"▶ {liga['name']}: {len(clubes)} equipos, {len(movs)} fichajes leídos, "
                    f"{len({r['match_id'] for r in partidos})} partidos Opta → {len(set(fich) | set(op))} equipos por revisar")
        tot = {"equipos": len(set(fich) | set(op)), "altas": 0, "bajas": 0, "sin_cambios": 0, "no_leidos": 0}
        con_altas: Dict[int, List[Dict[str, Any]]] = {}
        fijas: Dict[int, int] = {}  # jugadora → otro club: descargar no la toca
        for cid in sorted(set(fich) | set(op), key=lambda c: clubes[c]["name"]):
            club = clubes[cid]
            logger.info(f"■ {club['name']}")
            for motivo in fich.get(cid, []) + op.get(cid, []):
                logger.info(f"    · {motivo}")
            kader = plantilla(self.sd, club)
            en_base = [p for p in self.jugadoras if p.get("sd_league_code") == liga["code"]
                       and mismo_nombre(p.get("fm_team_name"), club["name"])]
            # Página caída o a medias: sin esto, media plantilla saldría como baja
            if len(kader) < 11 or len(kader) < len(en_base) / 2:
                logger.warning(f"    plantilla no fiable ({len(kader)} en Soccerdonna, {len(en_base)} en la base): se salta")
                tot["no_leidos"] += 1
                continue
            altas, bajas = comparar(kader, club, self.por_sd, en_base)
            cambios = 0
            for j in altas:
                previa = self.por_sd.get(j["sd_id"])
                ficha = self.sd.perfil(j["slug"], j["sd_id"], 1 if previa else None)
                if previa and self.sigue_en_su_club(j, club, liga, ficha):
                    fijas[j["sd_id"]] = -1
                    continue
                con_altas.setdefault(cid, []).append(j)
                cambios += 1
                logger.info(f"    + {j['name']} ({'estaba en ' + str(previa.get('fm_team_name')) if previa else 'nueva'})")
            tot["altas"] += cambios
            for p in bajas:
                m = re.search(r"/en/([^/]+)/profil/spieler_(\d+)", p.get("sd_url") or "")
                ficha = self.sd.perfil(m.group(1) if m else "x", int(p["sd_id"]), 1)
                if not ficha or not ficha.get("club_actual_id") or ficha["club_actual_id"] == cid:
                    logger.info(f"    ? {p['name']}: no está en la plantilla, pero su ficha no dice otro club (se deja)")
                    continue
                fila = self.fila_baja(ficha)
                logger.info(f"    - {p['name']} → {fila['fm_team_name']} ({fila['current_league_name'] or 'sin liga'})")
                tot["bajas"] += 1
                cambios += 1
                if self.aplicar:
                    self.store.update("players", fila, id=p["id"])
            tot["sin_cambios"] += 0 if cambios else 1
        if self.aplicar and con_altas:
            self.guardar_altas(liga, con_altas, fijas)
        tot.update(peticiones=self.sd.peticiones - pet0, seg_detectar=round(t_detectar, 1), seg_total=round(time.time() - t0, 1))
        logger.info(f"✔ {liga['code']}: {tot}")
        return tot

    def liga_cz(self, liga: Dict[str, Any]) -> Dict[str, Any]:
        """Liga de ceroacero: plantilla de cada equipo contra la base."""
        t0, cz = time.time(), CZClient(cache_days=1)
        edicion = cz_ligas.edicion_actual(cz, liga["url"])
        if not edicion:
            raise RuntimeError(f"no se encuentra la edición actual en {liga['url']}")
        clubes, epoca = cz_ligas.clubes(cz, edicion)
        conocidos = {t["id"] for t in self.equipos.values() if t.get("sd_league_code") == liga["code"]}
        # Otra competición por error: ninguno (o casi ninguno) de sus equipos sería de esta liga
        if conocidos and len({f"sd-cz{c['cz_id']}" for c in clubes} & conocidos) < len(clubes) / 3:
            raise RuntimeError(f"los equipos de {edicion} no son los de {liga['name']}: no se toca nada")
        logger.info(f"▶ {liga['name']} (ceroacero {edicion}): {len(clubes)} equipos")
        tot = {"equipos": len(clubes), "altas": 0, "bajas": 0, "dudosas": 0, "sin_cambios": 0, "no_leidos": 0}
        kaders = {c["cz_id"]: cz_ligas.plantilla(cz, c, epoca) for c in clubes}
        en_alguna = {j["cz_id"] for k in kaders.values() for j in k}
        con_altas: Dict[int, List[Dict[str, Any]]] = {}
        for club in sorted(clubes, key=lambda c: c["name"]):
            kader = kaders[club["cz_id"]]
            en_base = [p for p in self.jugadoras if p.get("sd_league_code") == liga["code"]
                       and mismo_nombre(p.get("fm_team_name"), club["name"])]
            logger.info(f"■ {club['name']}: {len(kader)} en ceroacero, {len(en_base)} en la base")
            if len(kader) < 11 or len(kader) < len(en_base) / 2:
                logger.warning("    plantilla no fiable: se salta")
                tot["no_leidos"] += 1
                continue
            cambios = 0
            for j in kader:
                previa = self.por_cz.get(j["cz_id"])
                if mismo_nombre((previa or {}).get("fm_team_name"), club["name"]):
                    continue
                # La plantilla es la de toda la temporada (también quien ya se fue): manda el club actual de su ficha
                actual = (cz.perfil(j["slug"], j["cz_id"]) or {}).get("club")
                if not mismo_nombre(actual, club["name"]):
                    logger.info(f"    ? {j['name']}: en la plantilla, pero su ficha dice {actual or 'sin club'} (se deja)")
                    tot["dudosas"] += 1
                    continue
                logger.info(f"    + {j['name']} ({'estaba en ' + str(previa.get('fm_team_name')) if previa else 'nueva'})")
                con_altas.setdefault(club["cz_id"], []).append(j)
                tot["altas"] += 1
                cambios += 1
            for p in en_base:
                if not p.get("cz_id") or int(p["cz_id"]) in en_alguna:
                    continue
                m = re.search(r"/jugador/([^/?]+)/(\d+)", p.get("cz_url") or "")
                actual = (cz.perfil(m.group(1), int(m.group(2))) or {}).get("club") if m else None
                if not actual or mismo_nombre(actual, club["name"]):
                    logger.info(f"    ? {p['name']}: no está en la plantilla; su ficha dice {actual or 'sin club'} (se deja)")
                    tot["dudosas"] += 1
                    continue
                logger.info(f"    - {p['name']} → {actual}")
                tot["bajas"] += 1
                cambios += 1
                if self.aplicar:
                    self.store.update("players", {"fm_team_name": actual, "fm_team_badge_url": None, "current_team_id": None,
                                                  "sd_league_code": None, "current_league_name": None,
                                                  "current_league_logo_url": None, "updated_at": now_iso()}, id=p["id"])
            tot["sin_cambios"] += 0 if cambios else 1
        if self.aplicar and con_altas:
            cz_ligas.descargar_liga(self.store, liga, None, 30, solo={c: {j["cz_id"] for j in js} for c, js in con_altas.items()})
            self.poner_equipo({f"cz{c}": [self.por_cz.get(j["cz_id"]) for j in js] for c, js in con_altas.items()})
            vincular(self.store, liga["code"])
            self.cargar()
        tot.update(peticiones=cz.peticiones, seg_total=round(time.time() - t0, 1))
        logger.info(f"✔ {liga['code']}: {tot}")
        return tot

    def poner_equipo(self, altas: Dict[Any, List[Optional[Dict[str, Any]]]]):
        """Las ya unidas a Opta conservaban el equipo anterior en current_team_id y salían también en su página."""
        for cid, ps in altas.items():
            equipo = self.equipo_de(cid)
            for p in ps:
                if p and equipo and p.get("current_team_id") != equipo:
                    self.store.update("players", {"current_team_id": equipo}, id=p["id"])

    def guardar_altas(self, liga: Dict[str, Any], con_altas: Dict[int, List[Dict[str, Any]]], fijas: Dict[int, int]):
        descargar(self.store, self.sd, liga["code"], None, con_fotos=False, solo_clubes=set(con_altas), club_de=fijas)
        self.poner_equipo({c: [self.por_sd.get(j["sd_id"]) for j in js] for c, js in con_altas.items()})
        vincular(self.store, liga["code"])
        self.cargar()


def main():
    parser = argparse.ArgumentParser(description="Repaso semanal: actualizar solo los equipos con movimientos")
    parser.add_argument("--liga", help="Código de Soccerdonna (ESP1...). Por defecto, todas las activas")
    parser.add_argument("--dias-fichajes", type=int, default=60, help="Los ya reflejados en la base no cuentan")
    parser.add_argument("--dias-opta", type=int, default=7)
    parser.add_argument("--aplicar", action="store_true", help="Guardar los cambios (sin esto, solo informe)")
    a = parser.parse_args()
    logging.getLogger("httpx").setLevel(logging.WARNING)
    r = Repaso(Store(get_supabase_client()), SDClient(), a.aplicar, a.dias_fichajes, a.dias_opta)
    ligas = [l for l in r.ligas.values() if (l["code"] == a.liga if a.liga else l.get("enabled"))
             and (url_fichajes(l.get("url")) or cz_ligas.es_ceroacero(l)) and not es_copa_internacional(l)
             and (l.get("level") or "Tier").startswith("Tier")]
    if not ligas:
        raise SystemExit("Ninguna liga de Soccerdonna o ceroacero que revisar")
    fallidas, bloqueadas, totales = [], [], {}
    for l in ligas:
        try:
            totales[l["code"]] = (r.liga_cz if cz_ligas.es_ceroacero(l) else r.liga)(l)
        except BloqueadoError as e:  # Cloudflare no deja leer ceroacero desde GitHub: se lanza desde el Mac
            bloqueadas.append(l["code"])
            logger.warning(f"{l['code']}: {e}")
        except Exception as e:  # una liga que falle no para las demás
            fallidas.append(l["code"])
            logger.exception(f"{l['code']}: fallo ({e})")
    suma = lambda k: sum(t[k] for t in totales.values())
    logger.info(f"Total: {len(totales)} ligas, {suma('altas')} altas, {suma('bajas')} bajas, {suma('no_leidos')} equipos "
                f"sin leer, {suma('seg_total') / 60:.0f} min")
    if bloqueadas:
        print(f"::warning::ceroacero bloqueado en {', '.join(bloqueadas)}: lanzar en local "
              f"python -m pipeline.plantillas_semanal --liga {bloqueadas[0]} --aplicar")
    if not a.aplicar:
        logger.info("Solo informe: no se ha guardado nada (usa --aplicar)")
    if fallidas:
        raise SystemExit(f"Fallaron: {', '.join(fallidas)}")


if __name__ == "__main__":
    main()
