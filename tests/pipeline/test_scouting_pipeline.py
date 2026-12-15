"""
tests/test_scouting_pipeline.py
Pruebas unitarias de equivalencia y robustez para el motor de scouting.
Verifica:
1. Asignación de demarcaciones (tabla formación/slot y respaldo con la posición Opta).
2. Alineaciones: minutos reales, suplentes heredan el slot del "Player on", capitán.
3. Motor de métricas: goles, tarjetas, xG solo en tiros y xA solo en pases clave.
4. Escala 0-9.9, ponderaciones del score general y percentiles.
5. Emparejamiento de jugadores con FotMob.
"""

import unittest

import numpy as np
import pandas as pd

from pipeline.events import build_lineups, events_to_dataframe
from pipeline.metrics_engine import MetricsEngine
from pipeline.photos import emparejar_equipos, emparejar_jugador, normalizar
from pipeline.positions import asignar_demarcacion, demarcacion_por_posicion_opta, get_grupo_demarcacion
from pipeline.scoring import calcular_temporada, scale_0_10


def q(qid, value=None):
    d = {"qualifierId": qid}
    if value is not None:
        d["value"] = value
    return d


def partido_sintetico():
    """Partido mínimo: 4-2-3-1 (Opta id 8) vs 4-4-2, un gol con asistencia, una amarilla y un cambio."""
    eventos = [
        {"eventId": 1, "typeId": 34, "periodId": 16, "timeMin": 0, "timeSec": 0, "contestantId": "t1",
         "qualifier": [q(30, "gk1, st1, am1, lw1"), q(131, "1, 9, 10, 0"), q(130, "8"), q(194, "st1")]},
        {"eventId": 2, "typeId": 34, "periodId": 16, "timeMin": 0, "timeSec": 0, "contestantId": "t2",
         "qualifier": [q(30, "gk2, cb2"), q(131, "1, 5"), q(130, "2")]},
        {"eventId": 10, "typeId": 1, "periodId": 1, "timeMin": 10, "timeSec": 0, "contestantId": "t1", "playerId": "am1",
         "outcome": 1, "x": 60.0, "y": 50.0, "qualifier": [q(140, "88"), q(141, "50"), q(210, "16")]},
        {"eventId": 11, "typeId": 16, "periodId": 1, "timeMin": 10, "timeSec": 2, "contestantId": "t1", "playerId": "st1",
         "outcome": 1, "x": 90.0, "y": 50.0, "qualifier": [q(20)]},
        {"eventId": 12, "typeId": 1, "periodId": 1, "timeMin": 20, "timeSec": 0, "contestantId": "t1", "playerId": "am1",
         "outcome": 1, "x": 30.0, "y": 50.0, "qualifier": [q(140, "35"), q(141, "52")]},
        {"eventId": 13, "typeId": 17, "periodId": 2, "timeMin": 60, "timeSec": 0, "contestantId": "t2", "playerId": "cb2",
         "outcome": 1, "x": 0.0, "y": 0.0, "qualifier": [q(31)]},
        {"eventId": 14, "typeId": 7, "periodId": 2, "timeMin": 61, "timeSec": 0, "contestantId": "t2", "playerId": "cb2",
         "outcome": 1, "x": 20.0, "y": 40.0, "qualifier": []},
        {"eventId": 15, "typeId": 19, "periodId": 2, "timeMin": 70, "timeSec": 0, "contestantId": "t1", "playerId": "sub1",
         "outcome": 1, "x": 0.0, "y": 0.0, "qualifier": [q(145, "10")]},
        {"eventId": 16, "typeId": 1, "periodId": 2, "timeMin": 75, "timeSec": 0, "contestantId": "t1", "playerId": "sub1",
         "outcome": 0, "x": 70.0, "y": 30.0, "qualifier": [q(140, "80"), q(141, "30")]},
        {"eventId": 17, "typeId": 43, "periodId": 2, "timeMin": 80, "timeSec": 0, "contestantId": "t1", "playerId": "st1",
         "outcome": 1, "x": 90.0, "y": 50.0, "qualifier": []},
    ]

    def jugador(pid, slot, mins, pos, side, extra=None, sub=False):
        stats = [{"type": "minsPlayed", "value": str(mins)}] + (extra or [])
        if not sub:
            stats.append({"type": "gameStarted", "value": "1"})
        p = {"playerId": pid, "matchName": pid.upper(), "shirtNumber": 7, "stat": stats,
             "position": "Substitute" if sub else pos, "positionSide": side}
        if not sub:
            p["formationPlace"] = str(slot)
        return p

    stats = {
        "matchInfo": {"id": "m1", "date": "2026-10-18Z", "time": "16:00:00Z",
                      "contestant": [{"id": "t1", "name": "Uno", "position": "home"},
                                     {"id": "t2", "name": "Dos", "position": "away"}]},
        "liveData": {
            "matchDetails": {"scores": {"ft": {"home": 1, "away": 0}}},
            "lineUp": [
                {"contestantId": "t1", "formationUsed": "4231", "player": [
                    jugador("gk1", 1, 90, "Goalkeeper", "Centre"),
                    jugador("st1", 9, 90, "Striker", "Centre", [{"type": "goals", "value": "1"}, {"type": "totalScoringAtt", "value": "1"}]),
                    jugador("am1", 10, 70, "Attacking Midfielder", "Centre", [{"type": "goalAssist", "value": "1"}]),
                    jugador("lw1", 11, 90, "Attacking Midfielder", "Left"),
                    jugador("sub1", None, 20, None, None, sub=True),
                    jugador("unused", None, 0, None, None, sub=True),
                ]},
                {"contestantId": "t2", "formationUsed": "442", "player": [
                    jugador("gk2", 1, 90, "Goalkeeper", "Centre"),
                    jugador("cb2", 5, 90, "Defender", "Centre/Right", [{"type": "yellowCard", "value": "1"},
                                                                       {"type": "wonTackle", "value": "1"}]),
                ]},
            ],
        },
    }
    return {"matchInfo": {"id": "m1"}, "liveData": {"event": eventos}}, stats


class TestPositionsMapping(unittest.TestCase):
    def test_goalkeeper_slot(self):
        self.assertEqual(asignar_demarcacion('442', 1), 'Portero')
        self.assertEqual(asignar_demarcacion('433', 1), 'Portero')
        self.assertEqual(get_grupo_demarcacion('Portero'), 'Porteros')

    def test_fullbacks_slots(self):
        self.assertEqual(asignar_demarcacion(2, 2), 'Lateral Derecho')
        self.assertEqual(asignar_demarcacion(2, 3), 'Lateral Izquierdo')
        self.assertEqual(get_grupo_demarcacion('Lateral Derecho'), 'Laterales')

    def test_centerbacks(self):
        self.assertEqual(asignar_demarcacion(2, 5), 'Central Derecho')
        self.assertEqual(asignar_demarcacion(2, 6), 'Central Izquierdo')

    def test_strikers(self):
        self.assertEqual(asignar_demarcacion(2, 9), 'Delantero')
        self.assertEqual(asignar_demarcacion(2, 10), 'Delantero')

    def test_formation_id_y_string_equivalentes(self):
        self.assertEqual(asignar_demarcacion('4231', 7), asignar_demarcacion('8', 7))

    def test_hueco_tabla_devuelve_none(self):
        # 4-2-3-1 slots 10/11 no están en la tabla original: no se inventa demarcación
        self.assertIsNone(asignar_demarcacion(8, 10))

    def test_respaldo_posicion_opta(self):
        self.assertEqual(demarcacion_por_posicion_opta('Attacking Midfielder', 'Centre'), 'Mediapunta')
        self.assertEqual(demarcacion_por_posicion_opta('Attacking Midfielder', 'Left'), 'Extremo Izquierdo')
        self.assertEqual(demarcacion_por_posicion_opta('Defender', 'Left/Centre'), 'Central Izquierdo')
        self.assertEqual(demarcacion_por_posicion_opta('Defensive Midfielder', 'Centre/Right'), 'Mediocentro Defensivo')


class TestLineups(unittest.TestCase):
    def setUp(self):
        ev, st = partido_sintetico()
        self.lineups = build_lineups(st, events_to_dataframe(ev))

    def test_solo_jugadores_con_minutos(self):
        self.assertNotIn('unused', self.lineups)
        self.assertEqual(self.lineups['am1']['minutes'], 70)

    def test_demarcaciones_4231_con_respaldo(self):
        self.assertEqual(self.lineups['st1']['demarcacion'], 'Delantero')
        self.assertEqual(self.lineups['am1']['demarcacion'], 'Mediapunta')
        self.assertEqual(self.lineups['lw1']['demarcacion'], 'Extremo Izquierdo')

    def test_suplente_hereda_slot(self):
        sub = self.lineups['sub1']
        self.assertFalse(sub['is_starter'])
        self.assertEqual(sub['slot'], 10)
        self.assertEqual(sub['demarcacion'], 'Mediapunta')

    def test_capitan(self):
        self.assertTrue(self.lineups['st1']['is_captain'])
        self.assertFalse(self.lineups['gk1']['is_captain'])


class TestMetricsEngine(unittest.TestCase):
    def setUp(self):
        ev, st = partido_sintetico()
        self.rows = {r['player_id']: r for r in MetricsEngine(ev, st).process_match()}

    def test_goles_asistencias_y_tarjetas(self):
        self.assertEqual(self.rows['st1']['goals'], 1)
        self.assertEqual(self.rows['am1']['assists'], 1)
        self.assertEqual(self.rows['cb2']['yellow_cards'], 1)
        self.assertEqual(self.rows['cb2']['red_cards'], 0)

    def test_evento_borrado_no_cuenta(self):
        # 1 tiro en 90' (el evento borrado typeId 43 no suma; of_tiros no puntúa doble)
        self.assertEqual(self.rows['st1']['metrics']['of_tiros_p90'], 1.0)

    def test_matchstats_manda_sobre_eventos(self):
        # Opta omite las stats a 0: lo que no viene en matchstats cuenta como 0
        self.assertEqual(self.rows['st1']['metrics']['of_goles_p90'], 1.0)
        self.assertEqual(self.rows['gk1']['metrics']['of_tiros_p90'], 0.0)

    def test_solo_matchstats_sin_eventing(self):
        _, st = partido_sintetico()
        rows = {r['player_id']: r for r in MetricsEngine(None, st).process_match()}
        self.assertEqual(rows['st1']['demarcacion'], 'Delantero')
        self.assertEqual(rows['st1']['metrics']['of_tiros_p90'], 1.0)
        self.assertEqual(rows['st1']['xg'], 0.0)
        self.assertNotIn('of_xG_p90', rows['st1']['metrics'])

    def test_xg_y_xa(self):
        self.assertGreater(self.rows['st1']['xg'], 0)
        self.assertGreater(self.rows['am1']['xa'], 0)   # pase con qualifier 210 (pase clave)
        self.assertEqual(self.rows['gk1']['xa'], 0)
        self.assertEqual(self.rows['sub1']['xa'], 0)    # pase normal: sin xA

    def test_metricas_completas(self):
        m = self.rows['am1']['metrics']
        self.assertGreater(len(m), 100)
        self.assertTrue(all(np.isfinite(v) for v in m.values()))


class TestScoring(unittest.TestCase):
    def test_scale_bounds(self):
        s = scale_0_10(pd.Series([0, 1, 2, 3, 10, np.nan]))
        self.assertTrue(((s >= 0) & (s <= 10)).all())
        self.assertEqual(s.iloc[-1], 5.0)
        self.assertEqual(s.iloc[4], 10.0)
        self.assertEqual(s.iloc[0], 0.0)

    def test_scale_invert(self):
        s = scale_0_10(pd.Series([0, 5, 10]), invert=True)
        self.assertGreater(s.iloc[0], s.iloc[2])

    def test_xg_solo_con_minutos_de_partidos_con_eventos(self):
        """Champions: rondas previas sin eventos. El xG por 90 no se diluye con esos minutos y sin ninguno es None."""
        from pipeline.scoring import filas_season_stats
        ceros = {c: 0 for c in ['goals', 'assists', 'xa', 'xca', 'passes_completed', 'passes_total',
                                'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']}
        filas = [{'match_id': f'm{m}', 'player_id': p, 'team_id': 't', 'player_name': p,
                  'match_date': f'2026-10-{m + 10}T16:00:00Z', 'demarcacion': 'Delantero',
                  'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True, **ceros,
                  'xg': 0.5 if p == 'mixta' and m >= 2 else 0.0,
                  'of_xG_p90': 0.5 if p == 'mixta' and m >= 2 else np.nan, 'of_goles_p90': 0.0}
                 for m in range(4) for p in ('mixta', 'sin')]
        _, df_temp = calcular_temporada(pd.DataFrame(filas))
        out = {r['player_id']: r for r in filas_season_stats(df_temp, 'c', 's', 'ts')}
        self.assertEqual(out['mixta']['xg_p90'], 0.5)
        self.assertEqual(out['mixta']['radar_data']['metricas']['of_xG_p90'][0], 0.5)
        self.assertIsNone(out['sin']['xg_p90'])

    def test_eventos_nuevos(self):
        """Solo se vuelven a procesar los partidos guardados sin eventos que Opta ya los da."""
        from unittest import mock
        from pipeline.ingest import IngestionPipeline
        pipe = IngestionPipeline(dry_run=True)
        pipe.adapter = mock.Mock()
        pipe.adapter.get_match_events.side_effect = lambda mid: {'liveData': {}} if mid == 'b' else None
        cache = pd.DataFrame({'match_id': ['a', 'b', 'c'], 'of_xG_p90': [0.1, np.nan, np.nan]})
        self.assertEqual(pipe.eventos_nuevos(cache), {'b'})
        self.assertEqual(pipe.adapter.get_match_events.call_count, 2)  # el que ya tiene eventos no se pide
        self.assertEqual(pipe.eventos_nuevos(cache.drop(columns='of_xG_p90')), {'b'})

    def test_temporada(self):
        rng = np.random.default_rng(0)
        filas = []
        for m in range(6):
            for p in range(8):
                filas.append({
                    'match_id': f'm{m}', 'player_id': f'p{p}', 'team_id': 't', 'player_name': f'P{p}',
                    'match_date': f'2026-10-{m + 10}T16:00:00Z', 'demarcacion': 'Delantero',
                    'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True,
                    **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                      'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                      'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                    'of_goles_p90': rng.random() * (p + 1), 'def_entradas_p90': rng.random(),
                    'abp_lanzador_corner_p90': rng.random(), 'comp_minutos': 90.0,
                })
        df_sp, df_temp = calcular_temporada(pd.DataFrame(filas))
        self.assertEqual(len(df_sp), 48)
        self.assertEqual(len(df_temp), 8)
        for col in ['score_general', 'score_ofensivo', 'score_defensivo', 'score_comportamiento', 'score_abp']:
            self.assertTrue(df_temp[col].between(0, 10).all())
        self.assertTrue(df_temp['nota_global'].between(0, 100).all())
        self.assertAlmostEqual(df_temp.iloc[0]['score_general'], df_temp.iloc[0]['nota_global'] / 10, places=1)
        self.assertTrue(df_temp['percentile_general'].between(0, 100).all())  # v3.9 §1A.1: la mejor = 100
        met = df_temp.iloc[0]['radar_data']['metricas']
        self.assertIn('_cat_ataque', met)
        self.assertIn('_sub_finalizacion', met)
        # Sin métricas de construcción en los datos: categoría sin datos, no 0
        self.assertNotIn('_cat_construccion', met)

    def test_ea_no_empareja_solo_por_nombre_de_pila(self):
        """EA "Laura Sieger" (GK, 2000-02-18) no es "Laura Navajas Marín" (2000-02-21) aunque compartan nombre
        de pila y mes de nacimiento."""
        from pipeline.fm_fisico import emparejar
        navajas = {"id": "x", "name": "Laura Navajas Marín", "match_name": "Laura Navajas", "first_name": "Laura",
                   "last_name": "Navajas Marín", "birth_date": "2000-02-21", "fm_team_name": None, "teams": None}
        fila = {"fm_name": "Laura Sieger", "fm_club": "Hamburger SV", "fm_birth_date": "2000-02-18", "fm_age": None}
        j, _, metodo = emparejar(fila, [navajas], {"2000-02-21": [navajas]})
        self.assertIsNone(j, metodo)
        por_fecha = {"2000-02-21": [navajas]}
        # Con certeza: misma fecha exacta y nombre completo
        ok = {"fm_name": "Laura Navajas", "fm_club": "Otro", "fm_birth_date": "2000-02-21", "fm_age": None}
        self.assertEqual(emparejar(ok, [navajas], por_fecha)[0], navajas)
        # Nombre completo con la fecha con errata: solo si además es del mismo club
        casi = {**ok, "fm_birth_date": "2000-02-20"}
        self.assertIsNone(emparejar(casi, [navajas], por_fecha)[0])
        con_club = {**navajas, "teams": {"name": "Real Sociedad"}}
        self.assertEqual(emparejar({**casi, "fm_club": "Real Sociedad"}, [con_club], por_fecha)[0], con_club)
        # Misma fecha exacta y apellido en común ("Laura Navajas" → "Navajas")
        self.assertEqual(emparejar({**ok, "fm_name": "Navajas"}, [navajas], por_fecha)[0], navajas)
        self.assertEqual(emparejar({**ok, "fm_name": "Lau Navajas"}, [navajas], por_fecha)[0], navajas)
        # Gemela: misma fecha y apellido, otro nombre de pila
        self.assertIsNone(emparejar({**ok, "fm_name": "Lucía Navajas"}, [navajas], por_fecha)[0])
        # Sin fecha (FM con edad): nombre completo + mismo club
        sin_fecha = {"fm_name": "Laura Navajas", "fm_club": "Real Sociedad", "fm_birth_date": None, "fm_age": None}
        sin_f = {**navajas, "birth_date": None, "teams": {"name": "Real Sociedad Femenino"}}
        self.assertEqual(emparejar(sin_fecha, [sin_f], {})[0], sin_f)
        self.assertIsNone(emparejar({**sin_fecha, "fm_club": "Athletic"}, [sin_f], {})[0])

    def test_ea_ritmo_fisico_porteras(self):
        """Frohms (GK, EA FC 27): la carta trae Estirada 78 / Colocación 85 en pace/physicality."""
        from pipeline.ea_fc import ritmo_fisico
        r = ritmo_fisico({"acceleration": 42, "sprint_speed": 59, "jumping": 66, "stamina": 27,
                          "strength": 70, "aggression": 20})
        self.assertEqual(r, {"pace": 51, "physicality": 49})
        self.assertIsNone(ritmo_fisico({"acceleration": 42})["pace"])

    def test_rating_partido_por_posicion_y_minutos(self):
        """Rating por partido: media 6.5 en cada grupo de demarcación (una central no se mide en ataque con las
        delanteras) y quien juega pocos minutos queda cerca de la media."""
        from pipeline.scoring import scores_por_partido
        rng = np.random.default_rng(1)
        filas = []
        for m in range(10):
            for p in range(12):
                delantera = p < 6
                filas.append({
                    'match_id': f'm{m}', 'player_id': f'p{p}', 'demarcacion': 'Delantero' if delantera else 'Central',
                    'grupo_demarcacion': 'Delanteros' if delantera else 'Centrales',
                    'minutes_played': 10 if p in (5, 11) else 90,
                    'of_goles_p90': rng.random() * (3 if delantera else 0.2),
                    'def_entradas_p90': rng.random() * (1 if delantera else 5),
                    'abp_lanzador_corner_p90': 0.0, 'comp_disciplina_malus': 0.0,
                })
        df = pd.DataFrame(filas)
        # Escala de percentiles (la nota calibrada con FotMob tiene su propio test)
        sp = scores_por_partido(df, calibrada=False).merge(df[['match_id', 'player_id', 'minutes_played']],
                                                           on=['match_id', 'player_id'])
        self.assertTrue(sp['score_general'].between(3, 10).all())
        largos = sp[sp['minutes_played'] == 90]
        for _, g in largos.groupby('grupo_demarcacion'):
            self.assertAlmostEqual(g['score_general'].mean(), 6.5, delta=0.2)
        cortos = sp[sp['minutes_played'] == 10]
        self.assertLess((cortos['score_general'] - 6.5).abs().mean(), (largos['score_general'] - 6.5).abs().mean())
        # Nadie lanza córners: el balón parado no resta
        self.assertTrue((sp['score_abp'] == 6.5).all())

    def test_nota_partido_calibrada(self):
        """Nota calibrada con FotMob: los goles y asistencias suben la nota, un partido sin estadísticas
        (todo a 0) se queda sin nota y funciona aunque falte team_id."""
        from pipeline.scoring import nota_partido_modelo
        base = {'demarcacion': 'Delantero', 'grupo_demarcacion': 'Delanteros', 'minutes_played': 90,
                'is_starter': True, 'goals': 0, 'assists': 0, 'passes_completed': 20, 'passes_total': 25}
        df = pd.DataFrame([
            {**base, 'match_id': 'm1', 'player_id': 'gris', 'team_id': 'a'},
            {**base, 'match_id': 'm1', 'player_id': 'goleadora', 'team_id': 'a', 'goals': 2, 'assists': 1},
            {**base, 'match_id': 'm2', 'player_id': 'vacio', 'team_id': 'b', 'passes_completed': 0, 'passes_total': 0},
        ])
        n = nota_partido_modelo(df)
        self.assertIsNotNone(n, 'falta pipeline/modelos/nota_partido.json')
        self.assertGreater(n[1], n[0] + 1.5)
        self.assertTrue(5.5 <= n[0] <= 7.5)
        self.assertTrue(np.isnan(n[2]))
        sin_equipo = nota_partido_modelo(df.drop(columns='team_id'))
        self.assertGreater(sin_equipo[1], sin_equipo[0])

    def _liga_centrales(self, extra):
        """5 centrales con 20 partidos (media 2 entradas ganadas/90 (métrica común a Opta y Wyscout), titular a 4) + las filas de `extra`."""
        filas = []
        def partido(m, p, mins, recup, intercep=0.5):
            filas.append({'match_id': f'm{m}', 'player_id': p, 'team_id': 't', 'player_name': p,
                          'match_date': f'2026-10-{m + 10:02d}T16:00:00Z', 'demarcacion': 'Central Derecho',
                          'grupo_demarcacion': 'Centrales', 'minutes_played': mins, 'is_starter': mins > 45,
                          **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                            'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                            'tackles_total', 'interceptions', 'recoveries', 'aerials_won',
                                            'aerials_total']},
                          'def_entradas_p90': recup, 'def_intercepciones_p90': intercep, 'comp_minutos': float(mins)})
        for m in range(20):
            partido(m, 'titular', 90, 4.0)
            for k in range(4):
                partido(m, f'resto{k}', 90, 2.0 + k / 10)
        for args in extra:
            partido(*args)
        _, t = calcular_temporada(pd.DataFrame(filas))
        return t.set_index('player_id')

    def test_minutos_no_puntuan(self):
        """La nota es p90: mejor rendimiento por 90 en pocos minutos puntúa más en las categorías, pero la global
        se suaviza hacia la media (K_MINUTOS_TEMPORADA_SHRINK) y no supera a la titular con el mismo dominio en
        1800'; queda como muestra baja, sin top 10 y sin mover los percentiles de las demás."""
        t = self._liga_centrales([(m, 'suplente', 90, 6.0) for m in range(2)])   # 180' a 6 entradas/90
        self.assertGreater(t.at['suplente', 'nota_defensa'], t.at['titular', 'nota_defensa'])
        self.assertLess(t.at['suplente', 'nota_global'], t.at['titular', 'nota_global'])
        self.assertTrue(t.at['suplente', 'radar_data']['muestra_baja'])
        self.assertFalse(t.at['titular', 'radar_data']['muestra_baja'])
        self.assertEqual(t.at['suplente', 'radar_data']['top10'], {})
        self.assertEqual(t.at['titular', 'radar_data']['top10'].get('def_entradas_p90'), 1)

    def test_cero_sin_informacion_no_penaliza(self):
        """Un 0 en una acción rara (0.5/90) tras 100' no cuenta (se esperaba < 1); el mismo 0 en 1800', sí."""
        t = self._liga_centrales([(m, 'corta', 50, 2.5, 0.0) for m in range(2)] +
                                 [(m, 'larga', 90, 2.5, 0.0) for m in range(20)])
        self.assertGreater(t.at['corta', 'nota_global'], t.at['larga', 'nota_global'])

    def _liga_sintetica(self):
        filas = []
        for m in range(10):
            for p in range(20):
                filas.append({
                    'match_id': f'm{m}', 'player_id': f'p{p}', 'team_id': 't', 'player_name': f'P{p}',
                    'match_date': f'2026-10-{m + 10}T16:00:00Z', 'demarcacion': 'Delantero',
                    'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True,
                    **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                      'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                      'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                    'of_goles_p90': 0.1 + p / 10, 'def_entradas_p90': p / 5, 'comp_minutos': 90.0,
                })
        return pd.DataFrame(filas)

    def test_nivel_de_liga_desplaza_las_notas(self):
        """La misma actuación vale menos en una liga de menor nivel, en global y en cada métrica."""
        _, elite = calcular_temporada(self._liga_sintetica(), 66.0)
        _, menor = calcular_temporada(self._liga_sintetica(), 42.0)
        self.assertAlmostEqual(elite['nota_global'].mean() - menor['nota_global'].mean(), 24, delta=2)
        self.assertGreater(elite['nota_global'].max(), menor['nota_global'].max() + 10)
        top = lambda t: t.sort_values('nota_global').iloc[-1]['radar_data']['metricas']['of_goles_p90'][1]
        self.assertGreater(top(elite), top(menor))
        self.assertLess(menor['nota_global'].max(), 80)

    def test_techo_suave_de_la_escala(self):
        """Cada punto cuesta más arriba, sin llegar a 99; por debajo del umbral la escala es lineal."""
        from pipeline.config import NOTA_DESVIACION, NOTA_TECHO, NOTA_TECHO_INICIO
        from pipeline.scoring import _nota_desde_z
        n = _nota_desde_z(pd.Series([0.0, 1.0, 2.0, 3.0, 4.0, 10.0]), 62.0)
        self.assertEqual(n[0], 62.0)
        self.assertEqual(n[1], 62.0 + NOTA_DESVIACION)
        self.assertLessEqual(n[1], NOTA_TECHO_INICIO)
        self.assertTrue(n.is_monotonic_increasing)
        self.assertLess(n[4] - n[3], n[3] - n[2])
        self.assertLess(n[5], NOTA_TECHO)

    def test_portera_no_penalizada_por_xg_contra_equipo(self):
        """Una portera con muchas paradas y goles prevenidos positivos supera ampliamente a otra con peor
        rendimiento aunque su defensa conceda más xG en contra."""
        filas = []
        for m in range(10):
            # 6 porteras base con métricas medias
            for k in range(6):
                filas.append({
                    'match_id': f'm{m}', 'player_id': f'gk{k}', 'team_id': f't{k}', 'player_name': f'GK{k}',
                    'match_date': f'2026-10-{m + 10:02d}T16:00:00Z', 'demarcacion': 'Portero',
                    'grupo_demarcacion': 'Porteros', 'minutes_played': 90, 'is_starter': True,
                    **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                      'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                      'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                    'def_paradas_p90': 3.0, 'def_paradas_pct': 70.0, 'def_goles_encajados_p90': 1.2,
                    'def_xg_contra_p90': 1.2, 'def_goles_menos_xgc_p90': 0.0, 'def_paradas_area_p90': 2.0,
                    'def_salidas_libero_p90': 0.4, 'of_pases_buenos_p90': 25.0, 'of_envios_largos_p90': 1.5,
                    'of_saques_puerta_pct': 75.0, 'comp_minutos': 90.0,
                })
            # Katie-type: defensa débil (2.5 xGC/90) pero #1 en paradas (5.0) y goles prevenidos (-0.7)
            filas.append({
                'match_id': f'm{m}', 'player_id': 'atkinson', 'team_id': 't_weak', 'player_name': 'Atkinson',
                'match_date': f'2026-10-{m + 10:02d}T16:00:00Z', 'demarcacion': 'Portero',
                'grupo_demarcacion': 'Porteros', 'minutes_played': 90, 'is_starter': True,
                **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                  'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                  'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                'def_paradas_p90': 5.0, 'def_paradas_pct': 82.0, 'def_goles_encajados_p90': 1.8,
                'def_xg_contra_p90': 2.5, 'def_goles_menos_xgc_p90': -0.7, 'def_paradas_area_p90': 3.5,
                'def_salidas_libero_p90': 0.5, 'of_pases_buenos_p90': 22.0, 'of_envios_largos_p90': 1.6,
                'of_saques_puerta_pct': 75.0, 'comp_minutos': 90.0,
            })
        _, t = calcular_temporada(pd.DataFrame(filas))
        t = t.set_index('player_id')
        self.assertGreater(t.at['atkinson', 'nota_global'], 78.0)

    def test_shrinkage_muestra_corta(self):
        """Un cameo de 90' con stats infladas no debe superar a una titular élite de 1800'."""
        filas = []
        for m in range(20):
            filas.append({
                'match_id': f'm{m}', 'player_id': 'estrella', 'team_id': 't1', 'player_name': 'Estrella',
                'match_date': f'2026-10-{m + 10:02d}T16:00:00Z', 'demarcacion': 'Delantero',
                'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True,
                **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                  'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                  'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                'of_goles_p90': 0.85, 'of_xG_p90': 0.75, 'comp_minutos': 90.0,
            })
            for k in range(5):
                filas.append({
                    'match_id': f'm{m}', 'player_id': f'base{k}', 'team_id': f'tb{k}', 'player_name': f'B{k}',
                    'match_date': f'2026-10-{m + 10:02d}T16:00:00Z', 'demarcacion': 'Delantero',
                    'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True,
                    **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                                      'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                                      'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
                    'of_goles_p90': 0.2 + k * 0.05, 'of_xG_p90': 0.2 + k * 0.05, 'comp_minutos': 90.0,
                })
        filas.append({
            'match_id': 'm0', 'player_id': 'cameo', 'team_id': 't2', 'player_name': 'Cameo',
            'match_date': '2026-10-10T16:00:00Z', 'demarcacion': 'Delantero',
            'grupo_demarcacion': 'Delanteros', 'minutes_played': 90, 'is_starter': True,
            **{c: 0 for c in ['goals', 'assists', 'xg', 'xa', 'xca', 'passes_completed', 'passes_total',
                              'progressive_passes', 'takeons_successful', 'takeons_total', 'tackles_won',
                              'tackles_total', 'interceptions', 'recoveries', 'aerials_won', 'aerials_total']},
            'of_goles_p90': 1.0, 'of_xG_p90': 0.9, 'comp_minutos': 90.0,
        })
        _, t = calcular_temporada(pd.DataFrame(filas))
        t = t.set_index('player_id')
        self.assertGreater(t.at['estrella', 'nota_global'], t.at['cameo', 'nota_global'])

    def test_wyscout_prevented_goals_signo(self):
        from pipeline.wyscout_excel import build_metric_row
        row = build_metric_row({
            'Player': 'GK Test', 'Position': 'GK', 'Minutes played': 900, 'Matches played': 10,
            'Conceded goals per 90': 1.0, 'xG against per 90': 1.5, 'Save rate, %': 80.0,
            'Prevented goals per 90': 0.5, 'Exits per 90': 1.0,
        }, 'p1', 't1')
        self.assertEqual(row['def_goles_menos_xgc_p90'], -0.5)

    def test_similares_ignoran_el_nivel_de_liga(self):
        """Dos perfiles iguales en ligas de distinto nivel se parecen más que uno distinto de su misma liga."""
        from pipeline.scoring import calcular_similares
        fila = lambda pid, comp, *notas: {'player_id': pid, 'competition_id': comp, 'radar_data': {
            'metricas': {f'm{i}': [0, n] for i, n in enumerate(notas)}}}
        filas = [fila('a', 'elite', 8, 5, 5, 5), fila('b', 'elite', 5, 8, 5, 5), fila('c', 'elite', 5, 5, 8, 5),
                 fila('x', 'menor', 6, 3, 3, 3), fila('y', 'menor', 3, 6, 3, 3), fila('z', 'menor', 3, 3, 6, 3)]
        out = calcular_similares(filas, top=2)
        self.assertEqual(out['a'][0]['player_id'], 'x')

    def test_goalkeeper_matchstats_metrics(self):
        from pipeline.metrics_engine import metricas_matchstats
        gk_stats = {
            'minsPlayed': '90', 'saves': 4, 'goalsConceded': 1, 'savedIbox': 3,
            'cleanSheet': 1, 'punches': 2, 'accurateKeeperSweeper': 1
        }
        res_gk = metricas_matchstats(gk_stats, 90.0, 100.0, 0, 1, 1, dem='Portero')
        self.assertEqual(res_gk['def_paradas_p90'], 4.0)
        self.assertEqual(res_gk['def_goles_encajados_p90'], 1.0)
        self.assertEqual(res_gk['def_paradas_pct'], 80.0)
        self.assertEqual(res_gk['def_paradas_area_p90'], 3.0)
        self.assertEqual(res_gk['def_despejes_punos_p90'], 2.0)
        self.assertEqual(res_gk['def_salidas_libero_p90'], 1.0)
        self.assertEqual(res_gk['def_porteria_cero_pct'], 100.0)

        # Jugadora de campo sin stats de portera no tiene def_paradas_p90
        field_stats = {'minsPlayed': '90', 'totalPass': 30, 'accuratePass': 25}
        res_field = metricas_matchstats(field_stats, 90.0, 100.0, 0, 1, 1, dem='Delantero Centro')
        self.assertNotIn('def_paradas_p90', res_field)

    # ── Rating por posición (RATING_SPEC): datos nuevos ──
    def test_np_xg_con_flags_bool(self):
        """prep_eventos_secuenciales pasa 'Penalty' a bool: el NP xG no puede quedarse a 0."""
        from pipeline.metrics_engine import calc_metricas_jugador, prep_eventos_secuenciales
        df = pd.DataFrame([
            {'Event Name': 'Miss', 'Penalty': 'No', 'Expected Goals': 0.3},
            {'Event Name': 'Goal', 'Penalty': 'Sí', 'Expected Goals': 0.76},
        ]).assign(**{'Team ID': 't', 'playerId': 'p', 'outcome': 1, 'x': 90.0, 'y': 50.0, 'timeMin': 10,
                     'timeSec': 0, 'periodId': 1, 'timeStamp': '', 'EventId': [1, 2], 'Pass End X': None,
                     'Pass End Y': None, 'Expected Assist': 0.0})
        df = prep_eventos_secuenciales(df)
        m = calc_metricas_jugador(df, df, 'p', 't', 90.0, 100.0, 0, 1, 1, 'Delantero Centro', 1)
        self.assertAlmostEqual(m['of_xG_p90'], 1.06)
        self.assertAlmostEqual(m['of_xg_sin_penalti_p90'], 0.3)
        self.assertEqual(m['of_goles_sin_penalti_p90'], 0.0)

    def test_intercepciones_ajustadas_por_posesion(self):
        from pipeline.metrics_engine import metricas_posesion, posesion_equipos
        ms = {'liveData': {'lineUp': [{'contestantId': 'a', 'stat': [{'type': 'possessionPercentage', 'value': '75'}]},
                                      {'contestantId': 'b', 'stat': [{'type': 'possessionPercentage', 'value': '25'}]}]}}
        pos = posesion_equipos(ms)
        self.assertEqual(pos, {'a': 75.0, 'b': 25.0})
        # 75 % de posesión: defiende poco → 2 intercepciones valen el doble
        self.assertEqual(metricas_posesion({'interception': 2}, 90.0, pos['a'])['def_intercepciones_padj_p90'], 4.0)
        self.assertAlmostEqual(metricas_posesion({'interception': 3}, 90.0, pos['b'])['def_intercepciones_padj_p90'], 2.0)
        self.assertEqual(metricas_posesion({'interception': 3}, 90.0, None), {})

    def test_centros_sin_corner_y_pases_adelante_opta(self):
        from pipeline.metrics_engine import metricas_matchstats
        st = {'touches': 50, 'accurateCross': 4, 'totalCross': 8, 'accurateCrossNocorner': 1, 'totalCrossNocorner': 4,
              'accurateFwdZonePass': 10, 'totalFwdZonePass': 20}
        m = metricas_matchstats(st, 90.0, 100.0, 0, 1, 1, dem='Lateral Derecho')
        self.assertEqual(m['of_centros_buenos_p90'], 1.0)
        self.assertEqual(m['of_centros_buenos_pct'], 25.0)
        self.assertEqual(m['of_pases_adelante_p90'], 10.0)
        self.assertEqual(m['of_pases_adelante_pct'], 50.0)

    def test_wyscout_campos_rating(self):
        from pipeline.wyscout_excel import build_metric_row
        row = build_metric_row({
            'Player': 'ST Test', 'Position': 'CF', 'Minutes played': 900, 'Matches played': 10,
            'xG': 5.76, 'xG per 90': 0.576, 'Penalties taken': 2, 'Forward passes per 90': 10.0,
            'Accurate forward passes, %': 80.0, 'Interceptions per 90': 1.0, 'PAdj Interceptions': 1.4,
        }, 'p1', 't1')
        self.assertAlmostEqual(row['of_xg_sin_penalti_p90'], (5.76 - 1.52) / 10)
        self.assertAlmostEqual(row['of_pases_adelante_p90'], 8.0)
        self.assertEqual(row['def_intercepciones_padj_p90'], 1.4)


class TestFotMobMatching(unittest.TestCase):
    def test_normalizar(self):
        self.assertEqual(normalizar('Đ. Gordić'), 'd gordic')
        self.assertEqual(normalizar('Ádám'), 'adam')

    def test_jugador_por_fecha_y_apodo(self):
        squad = [{'id': 1, 'name': 'Cadu', 'dateOfBirth': '1997-08-08', 'shirtNumber': 20},
                 {'id': 2, 'name': 'Boldizsar Rab', 'dateOfBirth': '2005-09-24', 'shirtNumber': 16}]
        cadu = {'name': 'Carlos Eduardo Lopes Cruz', 'birth_date': '1997-08-08', 'shirt_number': 20}
        self.assertEqual(emparejar_jugador(cadu, squad)['id'], 1)
        # Mismo apellido pero otra persona (hermano, otra fecha y sin dorsal) → no se empareja
        bence = {'name': 'Bence Rab', 'birth_date': '2008-01-04', 'shirt_number': None}
        self.assertIsNone(emparejar_jugador(bence, squad))

    def test_equipos(self):
        opta = [{'id': 'a', 'name': 'Debreceni VSC', 'short_name': 'Debrecen'},
                {'id': 'b', 'name': 'Puskás Akadémia FC', 'short_name': 'Puskás AFC'}]
        fm = [{'id': 1, 'name': 'Puskás FC Academy', 'shortName': 'Puskás'},
              {'id': 2, 'name': 'Debrecen', 'shortName': 'Debrecen'}]
        mapa = emparejar_equipos(opta, fm)
        self.assertEqual(mapa['a']['id'], 2)
        self.assertEqual(mapa['b']['id'], 1)


if __name__ == '__main__':
    unittest.main()


class TestFMFisico(unittest.TestCase):
    """Lectura de exportaciones de Football Manager (atributos físicos)."""

    def _fichero(self, nombre, contenido):
        import tempfile
        from pathlib import Path
        d = Path(tempfile.mkdtemp())
        p = d / nombre
        p.write_text(contenido, encoding='utf-8')
        return p

    def test_html_ingles_con_nat_ambiguo(self):
        from pipeline.fm_fisico import leer_exportacion
        html = """<html><body><table>
        <tr><th>Inf</th><th>Name</th><th>Nat</th><th>Club</th><th>DoB</th>
            <th>Acc</th><th>Agi</th><th>Bal</th><th>Jum</th><th>Nat</th><th>Pac</th><th>Sta</th><th>Str</th></tr>
        <tr><td></td><td>Aitana Bonmatí</td><td>ESP</td><td>Barcelona</td><td>18/1/1998 (28 years old)</td>
            <td>16</td><td>17</td><td>15</td><td>5</td><td>14</td><td>16</td><td>16</td><td>12-14</td></tr>
        <tr><td></td><td>Sin Datos</td><td>ESP</td><td>X</td><td></td>
            <td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td><td>-</td></tr>
        </table></body></html>"""
        filas = leer_exportacion(self._fichero('fm.html', html))
        self.assertEqual(len(filas), 1)
        f = filas[0]
        self.assertEqual(f['fm_name'], 'Aitana Bonmatí')
        self.assertEqual(f['fm_birth_date'], '1998-01-18')
        self.assertEqual(f['natural_fitness'], 14.0)
        self.assertEqual(f['jumping_reach'], 5.0)
        self.assertEqual(f['strength'], 13.0)

    def test_texto_espanol(self):
        from pipeline.fm_fisico import leer_exportacion
        txt = ("| Nombre        | Club     | Edad | Ace | Agi | Equ | Alc | For | Vel | Res | Fue |\n"
               "| ------------- | -------- | ---- | --- | --- | --- | --- | --- | --- | --- | --- |\n"
               "| Salma Paralluelo | Barcelona | 22 | 19 | 15 | 14 | 12 | 15 | 19 | 15 | 13 |\n")
        filas = leer_exportacion(self._fichero('fm.txt', txt))
        self.assertEqual(len(filas), 1)
        self.assertEqual(filas[0]['fm_age'], 22)
        self.assertEqual(filas[0]['pace'], 19.0)
        self.assertEqual(filas[0]['natural_fitness'], 15.0)

    def test_emparejar_por_fecha(self):
        from pipeline.fm_fisico import emparejar
        j = {'id': 'p1', 'name': 'Aitana Bonmatí Conca', 'first_name': 'Aitana', 'last_name': 'Bonmatí Conca',
             'birth_date': '1998-01-18', 'fm_team_name': 'FC Barcelona'}
        otra = {'id': 'p2', 'name': 'Alexia Putellas', 'first_name': 'Alexia', 'last_name': 'Putellas',
                'birth_date': '1994-02-04', 'fm_team_name': 'FC Barcelona'}
        fila = {'fm_name': 'Aitana Bonmatí', 'fm_club': 'Barcelona', 'fm_birth_date': '1998-01-18', 'fm_age': None}
        jug, score, metodo = emparejar(fila, [j, otra], {'1998-01-18': [j], '1994-02-04': [otra]})
        self.assertEqual(jug['id'], 'p1')
        self.assertEqual(metodo, 'fecha+nombre')
        fila2 = {'fm_name': 'Laia Desconocida', 'fm_club': 'Barcelona', 'fm_birth_date': '2001-01-01', 'fm_age': None}
        self.assertIsNone(emparejar(fila2, [j, otra], {})[0])


class TestRetiradas(unittest.TestCase):
    FICHA = """<h1 style="color:#fff;"> Ana Ruiz</h1></td></tr>
        <tr><td>{estado}</td></tr>
        <tr><td>Last club: <a href="/en/chelsea/startseite/verein_87.html" title="Chelsea LFC">Chelsea LFC</a></td></tr>"""

    def _perfil(self, estado):
        from unittest import mock
        from pipeline.soccerdonna import SDClient
        sd = SDClient()
        with mock.patch.object(sd, 'get', return_value=self.FICHA.format(estado=estado)):
            return sd.perfil('ana-ruiz', 1)

    def test_end_of_career_cambia_el_club_a_retirada(self):
        from pipeline.soccerdonna import filas_jugadora
        ficha = self._perfil('End of career')
        self.assertTrue(ficha['retirada'])
        fila = filas_jugadora({'id': 'x', 'name': 'Ana'}, {'sd_id': 1, 'slug': 'ana-ruiz'}, ficha, [], 'ts')['players'][0]
        self.assertEqual(fila['fm_team_name'], 'Retired')
        self.assertTrue(fila['fm_team_badge_url'].endswith('/440.jpg'))

    def test_sin_end_of_career_sigue_en_su_club(self):
        ficha = self._perfil('Career break')
        self.assertFalse(ficha['retirada'])
        self.assertEqual(ficha['club_actual_nombre'], 'Chelsea LFC')

    def test_sin_vincular_exige_fecha_de_nacimiento_real(self):
        from unittest import mock
        from pipeline import sd_ligas
        ficha = {'datos': {'Date of birth': '21.08.1993'}, 'retirada': True}
        sd = mock.Mock()
        sd.perfil.return_value = ficha
        candidata = [{'slug': 'a', 'sd_id': 1}]
        with mock.patch.object(sd_ligas, 'candidatas_jugadora', return_value=iter(candidata)):
            self.assertIs(sd_ligas.ficha_de_retiro(sd, {'birth_date': '1993-08-21'}, 'C', 25), ficha)
        with mock.patch.object(sd_ligas, 'candidatas_jugadora', return_value=iter(candidata)):
            self.assertIsNone(sd_ligas.ficha_de_retiro(sd, {'birth_date': '1994-08-21'}, 'C', 25))
        with mock.patch.object(sd_ligas, 'candidatas_jugadora', return_value=iter(candidata)):
            self.assertIsNone(sd_ligas.ficha_de_retiro(sd, {'birth_date': None}, 'C', 25))


class TestFotos365(unittest.TestCase):
    def test_confirma_mujer_nombre_y_edad_o_club(self):
        from datetime import date
        from pipeline.fotos_365 import es_candidata
        p = {'name': 'Irene Guerrero', 'birth_date': f'{date.today().year - 29}-01-01'}
        sin_fecha = {'name': 'Irene Guerrero'}
        ok = {'name': 'Irene Guerrero', 'gender': 2, 'age': 29, 'clubName': 'Club America (W)'}
        self.assertTrue(es_candidata(p, None, ok))
        self.assertFalse(es_candidata(p, None, {**ok, 'gender': 1}))
        self.assertFalse(es_candidata(p, None, {**ok, 'age': 40}))
        self.assertFalse(es_candidata(p, None, {**ok, 'name': 'Marta Vega'}))
        self.assertTrue(es_candidata(sin_fecha, 'Club América', {**ok, 'age': None}))
        self.assertFalse(es_candidata(sin_fecha, 'Real Madrid', {**ok, 'age': None}))


class TestVincularEntreLigas(unittest.TestCase):
    def test_une_por_nombre_y_fecha_sin_mirar_liga(self):
        from pipeline.sd_ligas import emparejar_entre_ligas
        sd = [{'id': 'sd-1', 'name': 'Aitana Bonmatí', 'birth_date': '1998-01-18'},
              {'id': 'sd-2', 'name': 'Laia Desconocida', 'birth_date': '2001-01-01'}]
        op = [{'id': 'o1', 'name': 'Aitana Bonmatí Conca', 'first_name': 'Aitana', 'last_name': 'Bonmatí Conca',
               'birth_date': '1998-01-18'},
              {'id': 'o2', 'name': 'Laia Otra', 'first_name': 'Laia', 'last_name': 'Otra', 'birth_date': '2001-01-01'}]
        pares = emparejar_entre_ligas(sd, op)
        self.assertEqual([(s['id'], o['id']) for s, o in pares], [('sd-1', 'o1')])

    def test_fecha_estricta_y_empates(self):
        from pipeline.sd_ligas import _fechas_iguales, emparejar_entre_ligas
        self.assertTrue(_fechas_iguales('2001-08-04', '2001-04-08'))
        self.assertFalse(_fechas_iguales('2001-08-04', '2001-09-04'))
        sd = [{'id': 'sd-1', 'name': 'Ana García', 'birth_date': '2000-05-05'}]
        op = [{'id': 'o1', 'name': 'Ana García', 'birth_date': '2000-05-05'},
              {'id': 'o2', 'name': 'Ana García', 'birth_date': '2000-05-05'}]
        self.assertEqual(emparejar_entre_ligas(sd, op), [])

    def test_fecha_distinta_no_empareja_por_nombre_y_edad(self):
        from pipeline.fm_fisico import emparejar
        j = {'id': 'p1', 'name': 'Ainhoa Doménech Cedrés', 'first_name': 'Ainhoa', 'last_name': 'Doménech Cedrés',
             'birth_date': '2001-03-10', 'fm_team_name': 'Real Madrid'}
        fila = {'fm_name': 'Ainhoa Alguacil', 'fm_club': 'Real Madrid', 'fm_birth_date': '2001-11-25', 'fm_age': None}
        self.assertIsNone(emparejar(fila, [j], {'2001-03-10': [j]})[0])
