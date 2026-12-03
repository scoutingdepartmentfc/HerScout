"""
pipeline/auditar_metricas.py
Genera categorias.METRICAS_RATING: las métricas que puntúan en cada grupo de demarcación, iguales para Opta y
Wyscout. Una métrica entra en un grupo si, entre las jugadoras con >= MIN_MINUTOS minutos de ese grupo:
  - existe en >= MIN_COBERTURA de las filas de CADA fuente (Opta y Wyscout), y
  - es distinta de 0 en >= MIN_NO_CERO de las filas de CADA fuente (fuera las que son casi siempre 0), y
  - no está en NO_EQUIVALENTES (misma clave pero el proveedor la mide distinto).
Así la nota se calcula con las mismas métricas venga la liga de donde venga.

Uso:
    python -m pipeline.auditar_metricas            # imprime el diccionario para categorias.py y la cobertura
"""

import argparse
from collections import defaultdict
from typing import Dict, List

from .categorias import JERARQUIA, JERARQUIA_PORTEROS
from .storage import Store, get_supabase_client
from .wyscout_ligas import migrar_metricas_legado

MIN_MINUTOS = 450
MIN_COBERTURA = 0.90
MIN_NO_CERO = 0.20
# Misma clave, distinta medida entre proveedores: no puntúan aunque las dos fuentes las tengan
NO_EQUIVALENTES = {
    'of_pases_filtrados_p90',   # Opta casi siempre 0 (definición estricta); Wyscout ~0,3/90
    'of_pases_filtrados_pct',
    'comp_disciplina_malus',    # Wyscout sin faltas hasta reimportar (solo tarjetas)
}
GRUPOS = ['Porteros', 'Centrales', 'Laterales', 'Medios', 'Mediapuntas', 'Extremos', 'Delanteros']


def _metricas(grupo: str) -> List[str]:
    jer = JERARQUIA_PORTEROS if grupo == 'Porteros' else JERARQUIA
    return [m for _, _, subs in jer for _, _, ms in subs for m in ms]


def calcular(store: Store) -> Dict[str, Dict]:
    filas = store.select_all('player_season_stats', 'competition_id,grupo_demarcacion,minutes_played,radar_data->metricas')
    # cuenta[grupo][fuente] = [n, {metrica: con_dato}, {metrica: no_cero}]
    cuenta = defaultdict(lambda: defaultdict(lambda: [0, defaultdict(int), defaultdict(int)]))
    for f in filas:
        if (f.get('minutes_played') or 0) < MIN_MINUTOS or f.get('grupo_demarcacion') not in GRUPOS:
            continue
        wy = f['competition_id'].startswith('wyscout-')
        met = {k: v[0] for k, v in (f.get('metricas') or {}).items()
               if not k.startswith('_') and isinstance(v, list) and v and v[0] is not None}
        if wy:
            met = migrar_metricas_legado(met)
        c = cuenta[f['grupo_demarcacion']]['W' if wy else 'O']
        c[0] += 1
        for k, v in met.items():
            c[1][k] += 1
            c[2][k] += v != 0
    out = {}
    for g in GRUPOS:
        detalle, dentro = {}, []
        for m in _metricas(g):
            d = {}
            for src in 'OW':
                n, con, nz = cuenta[g][src]
                d[src] = (con[m] / n if n else 0.0, nz[m] / n if n else 0.0)
            detalle[m] = d
            if (m not in NO_EQUIVALENTES and all(d[s][0] >= MIN_COBERTURA for s in 'OW')
                    and all(d[s][1] >= MIN_NO_CERO for s in 'OW')):
                dentro.append(m)
        out[g] = {'metricas': dentro, 'detalle': detalle}
    return out


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    res = calcular(Store(get_supabase_client()))
    print('METRICAS_RATING: Dict[str, frozenset] = {')
    for g in GRUPOS:
        ms = res[g]['metricas']
        print(f"    '{g}': frozenset({{")
        for i in range(0, len(ms), 3):
            print('        ' + ' '.join(f"'{m}'," for m in ms[i:i + 3]))
        print('    }),')
    print('}')
    print('\n# Excluidas por grupo (cobertura / no-cero Opta | Wyscout):')
    for g in GRUPOS:
        fuera = [(m, d) for m, d in res[g]['detalle'].items() if m not in res[g]['metricas']]
        print(f'# {g}: ' + ', '.join(m for m, _ in fuera))


if __name__ == '__main__':
    main()
