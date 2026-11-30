"""
Puente determinista de identidades usando el registro abierto Reep (CC0).

Descarga y cachea `.cache/reep_bridges.csv.gz` (TTL 7 días) para resolver
IDs de jugadoras entre proveedores (Opta, FotMob, Soccerdonna, Wyscout, etc.)
sin depender de API keys ni heurísticas cuando existe cruce directo.
"""

from __future__ import annotations

import csv
import gzip
import logging
import os
import shutil
import time
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

REEP_BRIDGES_URL = "https://reep.football/downloads/csv/bridges"
CACHE_PATH = Path(".cache/reep_bridges.csv.gz")
CACHE_TTL_SECONDS = 7 * 24 * 3600
TARGET_PROVIDERS = {"opta", "fotmob", "soccerdonna", "transfermarkt", "wyscout", "sofascore", "api_football"}
TEAM_NAMESPACES = {"team", "verein", "club"}
MATCH_NAMESPACES = {"match", "spiel", "fixture"}
COMP_NAMESPACES = {"competition", "wettbewerb", "league"}
IGNORED_NAMESPACES = {"coach", "trainer", "referee", "stadium"}


def _ensure_cache(cache_path: Path = CACHE_PATH, ttl: int = CACHE_TTL_SECONDS) -> Optional[Path]:
    """Devuelve la ruta al snapshot cacheado, descargándolo si falta o caducó."""
    if cache_path.exists():
        age = time.time() - cache_path.stat().st_mtime
        if age < ttl:
            return cache_path

    tmp_seed = Path("/tmp/reep_bridges.csv.gz")
    if not cache_path.exists() and tmp_seed.exists():
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(tmp_seed, cache_path)
        return cache_path

    try:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        tmp_dl = cache_path.with_suffix(".tmp")
        logger.info("Descargando snapshot Reep (%s)...", REEP_BRIDGES_URL)
        req = urllib.request.Request(REEP_BRIDGES_URL, headers={"User-Agent": "HerScout/1.0"})
        with urllib.request.urlopen(req, timeout=60) as resp, open(tmp_dl, "wb") as out:
            shutil.copyfileobj(resp, out)
        tmp_dl.replace(cache_path)
        return cache_path
    except Exception as exc:
        logger.warning("No se pudo descargar Reep (%s); usando caché previa si existe", exc)
        return cache_path if cache_path.exists() else None


class ReepIndex:
    """Índice en memoria para resolver IDs de jugadoras, equipos, partidos y competiciones entre proveedores."""

    def __init__(self, cache_path: Optional[Path] = None) -> None:
        self._ext_to_reep: Dict[tuple[str, str], str] = {}
        self._reep_to_prov: Dict[str, Dict[str, str]] = defaultdict(dict)
        self._entity_ext_to_reep: Dict[tuple[str, str, str], str] = {}
        self._entity_reep_to_prov: Dict[tuple[str, str], Dict[str, str]] = defaultdict(dict)
        path = _ensure_cache(cache_path or CACHE_PATH)
        if path:
            self._load(path)

    @staticmethod
    def _kind_for_ns(ns: str) -> str:
        if ns in TEAM_NAMESPACES:
            return "team"
        if ns in MATCH_NAMESPACES:
            return "match"
        if ns in COMP_NAMESPACES:
            return "competition"
        return "player"

    def _load(self, path: Path) -> None:
        try:
            with gzip.open(path, mode="rt", encoding="utf-8", errors="replace") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    prov = (row.get("provider") or "").strip().lower()
                    if prov not in TARGET_PROVIDERS:
                        continue
                    ns = (row.get("namespace") or "").strip().lower()
                    if ns in IGNORED_NAMESPACES:
                        continue
                    reep_id = (row.get("reep_id") or "").strip()
                    ext_id = (row.get("external_id") or "").strip()
                    if not reep_id or not ext_id:
                        continue
                    kind = self._kind_for_ns(ns)
                    if kind == "player":
                        self._ext_to_reep[(prov, ext_id)] = reep_id
                        self._reep_to_prov[reep_id][prov] = ext_id
                    else:
                        self._entity_ext_to_reep[(kind, prov, ext_id)] = reep_id
                        self._entity_reep_to_prov[(kind, reep_id)][prov] = ext_id
            logger.info(
                "Reep cargado: %d jugadoras, %d entidades (equipos/partidos/ligas)",
                len(self._ext_to_reep),
                len(self._entity_ext_to_reep),
            )
        except Exception as exc:
            logger.warning("Error leyendo snapshot Reep %s: %s", path, exc)

    def resolve(self, source_provider: str, source_id: Any, target_provider: str) -> Optional[str]:
        if not source_id:
            return None
        reep_id = self._ext_to_reep.get((source_provider.lower(), str(source_id).strip()))
        if not reep_id:
            return None
        return self._reep_to_prov[reep_id].get(target_provider.lower())

    def resolve_entity(self, kind: str, source_provider: str, source_id: Any, target_provider: str) -> Optional[str]:
        """Resuelve IDs de `team`, `match` o `competition` entre proveedores."""
        if not source_id:
            return None
        reep_id = self._entity_ext_to_reep.get((kind, source_provider.lower(), str(source_id).strip()))
        if not reep_id:
            return None
        return self._entity_reep_to_prov[(kind, reep_id)].get(target_provider.lower())

    def resolve_team(self, source_provider: str, source_id: Any, target_provider: str) -> Optional[str]:
        return self.resolve_entity("team", source_provider, source_id, target_provider)

    def resolve_match(self, source_provider: str, source_id: Any, target_provider: str) -> Optional[str]:
        return self.resolve_entity("match", source_provider, source_id, target_provider)

    def resolve_competition(self, source_provider: str, source_id: Any, target_provider: str) -> Optional[str]:
        return self.resolve_entity("competition", source_provider, source_id, target_provider)

    def resolve_player(self, player: Dict[str, Any], target_provider: str) -> Optional[str]:
        """Intenta resolver `target_provider` a partir de opta_id, fotmob_id, sd_id o tm_id."""
        for col, prov in (
            ("opta_id", "opta"),
            ("fotmob_id", "fotmob"),
            ("sd_id", "soccerdonna"),
            ("tm_id", "transfermarkt"),
        ):
            val = player.get(col)
            if val:
                hit = self.resolve(prov, val, target_provider)
                if hit:
                    return hit
        return None


_INDEX: Optional[ReepIndex] = None


def get_reep_index() -> ReepIndex:
    global _INDEX
    if _INDEX is None:
        _INDEX = ReepIndex()
    return _INDEX


def backfill_supabase(store: Any) -> Dict[str, int]:
    """Rellena `sd_id` y `fotmob_id` faltantes en `players` usando cruces exactos de Reep."""
    idx = get_reep_index()
    players = store.select_all("players", "id,name,opta_id,fotmob_id,sd_id,tm_id")
    used_sd = {int(p["sd_id"]) for p in players if p.get("sd_id")}
    used_fm = {int(p["fotmob_id"]) for p in players if p.get("fotmob_id")}

    updates: List[Dict[str, Any]] = []
    stats = {"sd_id": 0, "fotmob_id": 0}

    for p in players:
        patch: Dict[str, Any] = {}
        if not p.get("sd_id"):
            sd_str = idx.resolve_player(p, "soccerdonna")
            if sd_str and sd_str.isdigit():
                sd_int = int(sd_str)
                if sd_int not in used_sd:
                    used_sd.add(sd_int)
                    patch["sd_id"] = sd_int
                    stats["sd_id"] += 1
        if not p.get("fotmob_id"):
            fm_str = idx.resolve_player(p, "fotmob")
            if fm_str and fm_str.isdigit():
                fm_int = int(fm_str)
                if fm_int not in used_fm:
                    used_fm.add(fm_int)
                    patch["fotmob_id"] = fm_int
                    stats["fotmob_id"] += 1
        if patch:
            patch["id"] = p["id"]
            if p.get("name"):
                patch["name"] = p["name"]
            updates.append(patch)

    for i in range(0, len(updates), 200):
        batch = updates[i : i + 200]
        # Agrupar por conjunto de columnas para evitar nulls en upsert
        by_keys: Dict[tuple, List[Dict[str, Any]]] = defaultdict(list)
        for row in batch:
            by_keys[tuple(sorted(row.keys()))].append(row)
        for group in by_keys.values():
            store.upsert("players", group)

    return stats


if __name__ == "__main__":
    import argparse

    logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
    parser = argparse.ArgumentParser(description="Utilidades de Reep para HerScout")
    parser.add_argument("--backfill", action="store_true", help="Rellenar sd_id y fotmob_id faltantes en Supabase")
    args = parser.parse_args()

    if args.backfill:
        from .storage import Store
        res = backfill_supabase(Store())
        print(f"✓ Backfill Reep completado: {res}")
