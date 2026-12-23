"""
pipeline/psxg.py
xGOT propio (xG después del tiro) para "Goals prevented" en las ligas de Opta (SPEC_SCORING_V2 §3.3).

El feed público de Opta no trae xGOT (qualifiers 321/322), pero sí el punto de la portería al que va cada tiro
(102 = y, 103 = z). Con eso, el lugar del tiro y el tipo de remate se estima la probabilidad de gol de cada tiro a
puerta. Coherencia: los goles en propia puerta, los tiros bloqueados por una defensa y las tandas no entran en ningún
lado; los penaltis entran en los dos.

  goals prevented = xGOT recibido − goles encajados (los mismos tiros a los dos lados)

Entrenar (archivo de pipeline/extras_v2.py):  python -m pipeline.psxg partidos.jsonl.gz
"""

import json
import math
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

MODELO_PATH = Path(__file__).parent / 'modelos' / 'modelo_psxg.json'

Q_PENALTI, Q_CABEZA, Q_PROPIA, Q_BLOQUEADO, Q_BOCA_Y, Q_BOCA_Z = 9, 15, 28, 82, 102, 103
PARADA, GOL = 15, 16
TANDA = 5  # periodId de la tanda de penaltis


def _num(v) -> Optional[float]:
    try:
        return float(v)
    except (TypeError, ValueError):
        return None


def tiros_a_puerta(match_events: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Tiros a puerta de un partido (goles y paradas; sin bloqueados, propia puerta ni tanda)."""
    out = []
    for ev in ((match_events or {}).get('liveData') or {}).get('event', []) or []:
        tipo = ev.get('typeId')
        if tipo not in (PARADA, GOL) or ev.get('periodId') == TANDA:
            continue
        q = {int(z['qualifierId']): z.get('value') for z in ev.get('qualifier', []) or [] if z.get('qualifierId') is not None}
        if Q_PROPIA in q or (tipo == PARADA and Q_BLOQUEADO in q):
            continue
        out.append({'team': ev.get('contestantId'), 'min': ev.get('timeMin') or 0, 'gol': int(tipo == GOL),
                    'x': _num(ev.get('x')), 'y': _num(ev.get('y')), 'gy': _num(q.get(Q_BOCA_Y)), 'gz': _num(q.get(Q_BOCA_Z)),
                    'pen': int(Q_PENALTI in q), 'cab': int(Q_CABEZA in q)})
    return out


def variables(t: Dict[str, Any]) -> List[float]:
    """Entradas del modelo: a qué parte de la portería va, desde dónde y cómo se remata.
    Sin "ocasión clara" (214) a propósito: Opta la marca en el 19 % de los tiros de unas ligas y en el 36 % de otras,
    y eso desplazaba los goals prevented de ligas enteras (SWPL −0,30, NWSL +0,19)."""
    dx, dy = (100 - t['x']) * 1.05, (t['y'] - 50) * 0.68  # metros
    dist = math.hypot(dx, dy)
    ang = math.atan2(7.32 * dx, dx * dx + dy * dy - 13.4) % math.pi  # ángulo de portería que ve la tiradora
    lado = (t['gy'] - 50) / 4.8            # −1 … 1, poste a poste
    ay, z = abs(lado), t['gz'] / 38.0       # 0 … 1, suelo a larguero
    cruzado = -lado * dy / (dist + 1)      # > 0: al palo largo
    ld = math.log(dist + 1)
    return [ay, ay ** 2, ay ** 3, z, z ** 2, ay * z, ld, ld ** 2, ang, t['cab'], cruzado, ay * ld, z * ld, t['cab'] * ld]


@lru_cache(maxsize=1)
def _modelo() -> Dict[str, Any]:
    return json.loads(MODELO_PATH.read_text())


def xgot(t: Dict[str, Any], m: Optional[Dict[str, Any]] = None) -> Optional[float]:
    """Probabilidad de gol de un tiro a puerta; None si faltan las coordenadas."""
    m = m or _modelo()
    if t['pen']:
        return m['penalti']
    if any(t[k] is None for k in ('x', 'y', 'gy', 'gz')):
        return None
    s = m['b0'] + sum(b * (v - mu) / sd for b, v, mu, sd in zip(m['b'], variables(t), m['media'], m['sd']))
    return 1 / (1 + math.exp(-s))


def _ajustar(tiros: List[Dict[str, Any]]) -> Dict[str, Any]:
    import numpy as np
    from sklearn.linear_model import LogisticRegression
    juego = [t for t in tiros if not t['pen'] and None not in (t['x'], t['y'], t['gy'], t['gz'])]
    pen = [t['gol'] for t in tiros if t['pen']]
    X, y = np.array([variables(t) for t in juego]), np.array([t['gol'] for t in juego])
    mu, sd = X.mean(0), X.std(0)
    lr = LogisticRegression(C=1.0, max_iter=2000).fit((X - mu) / sd, y)
    return {'b0': float(lr.intercept_[0]), 'b': lr.coef_[0].tolist(), 'media': mu.tolist(), 'sd': sd.tolist(),
            'penalti': float(np.mean(pen)), 'tiros': len(juego), 'penaltis': len(pen)}


def entrenar(partidos: List[Dict[str, Any]]):
    """Ajusta con todos los tiros. Antes informa del error en partidos que el modelo no ha visto (5 partes)."""
    import numpy as np
    from sklearn.metrics import log_loss, roc_auc_score
    y, p, comp = [], [], []
    for k in range(5):
        m = _ajustar([t for i, r in enumerate(partidos) if i % 5 != k for t in r['tiros']])
        for i, r in enumerate(partidos):
            if i % 5 == k:
                for t in r['tiros']:
                    v = xgot(t, m)
                    if v is not None:
                        y.append(t['gol']); p.append(v); comp.append(r['comp'])
    y, p, comp = np.array(y), np.array(p), np.array(comp)
    print(f'{len(y)} tiros · goles {y.sum()} · xGOT {p.sum():.0f} · AUC {roc_auc_score(y, p):.3f} · log-loss {log_loss(y, p):.3f}'
          f' (sin modelo {log_loss(y, np.full(len(y), y.mean())):.3f})')
    for a, b in zip(np.arange(0, 1, .1), np.arange(.1, 1.01, .1)):
        s = (p >= a) & (p < b)
        if s.any():
            print(f'  xGOT {a:.1f}–{b:.1f}: {s.sum():6d} tiros · previsto {p[s].mean():.3f} · real {y[s].mean():.3f}')
    for c in np.unique(comp):
        s = comp == c
        if s.sum() > 300:
            print(f'  {c} {s.sum():6d} tiros · goles {y[s].sum()} · xGOT {p[s].sum():.0f}')
    m = _ajustar([t for r in partidos for t in r['tiros']])
    MODELO_PATH.write_text(json.dumps(m, indent=1))


if __name__ == '__main__':
    import gzip
    import sys
    with gzip.open(sys.argv[1], 'rt') as fh:
        entrenar([r for r in map(json.loads, fh) if r.get('ev')])
