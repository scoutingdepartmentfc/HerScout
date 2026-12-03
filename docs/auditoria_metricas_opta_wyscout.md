# Auditoría de métricas: Opta vs Wyscout (3-12-2026)

Alcance: las métricas que usan la nota global (categorías + métricas clave por demarcación), los perfiles tácticos
(`perfiles_v4.json`) y el radar posicional de la web (`src/lib/positionRadar.ts`, igual que las métricas clave).
Cobertura medida en `player_season_stats` (jugadoras con ≥450'): 4.759 filas Opta (25 competiciones) y
6.995 filas Wyscout (24 competiciones).

- **Opta (filas)**: % de filas Opta con el dato. **Opta (ligas)**: % de competiciones Opta donde existe; 84% = las
  ligas sin eventing (4 de 25) no tienen xG, xA, progresivos ni ninguna métrica de evento.
- **Wyscout**: % de filas Wyscout con el dato.

## 1. Resumen

| | Nº |
|---|---|
| Métricas usadas en total | 159 |
| En ambas fuentes | 43 |
| Solo Opta | 110 |
| Solo Wyscout | 2 |
| En ninguna | 4 |

Peso de las **métricas clave** (80% de la nota global) que existe en cada fuente:

| Plantilla | Opta | Wyscout | Le faltan a Wyscout |
|---|---|---|---|
| GK | 100% | 58% | paradas p90, paradas en el área, paradas a ocasiones claras, envíos largos, % saques de puerta |
| CB | 100% | 67% | despejes, pases en campo rival, toques |
| FB | 100% | 66% | entradas en último tercio, pases en campo rival, recuperaciones |
| DMF | 100% | 58% | recuperaciones, toques, pases en campo rival, xCA |
| CMF | 100% | 54% | xCA, recuperaciones, toques, grandes ocasiones creadas |
| AMF | 100% | 59% | toques, asistencias de gol*, grandes ocasiones creadas, xCA |
| W | 100% | 76% | asistencias de gol*, grandes ocasiones creadas |
| CF | 100% | 69% | asistencias de gol*, tiros a puerta en el área, toques |

\* Wyscout sí tiene el dato, pero está mal mapeado (ver 3.1).

Cuando falta una métrica, su peso se reparte entre las que quedan. Por eso una central de Wyscout y una de Opta
con la misma nota no se han medido con lo mismo. En Wyscout también pesan más las pocas métricas que quedan, y
salen más notas extremas.

Peso de los **perfiles tácticos** que se puede usar (el resto se ignora sin avisar):

| Perfil | Opta | Wyscout |
|---|---|---|
| GK Classic / Offensive | 88% / 94% | 82% / 74% |
| RB/LB Attacking / Defensive / Balance | 42% / 51% / 44% | 37% / 33% / 32% |
| CB Offensive / Classic | 85% / 78% | 47% / 48% |
| DMF Creative / Stopper / Box To Box / Complete | 78 / 46 / 52 / 56% | 61 / 23 / 26 / 38% |
| MF Controler / Box To Box / 2nd Line Arrival | 96 / 82 / 76% | 52 / 38 / 57% |
| OMF Classic 10 / Second Striker / False Winger | 89 / 66 / 84% | 41 / 61 / 61% |
| WIN Classic / Interior | 88 / 72% | 78 / 64% |
| CF Classic 9 / False 9 | 58 / 83% | 54 / 46% |

Los laterales y el DMF Stopper se deciden **incluso en Opta** con menos de la mitad de su peso (ver 3.3).

## 2. Misma clave, distinta medida (medianas p90 con ≥900', Opta / Wyscout)

Dentro de una liga no importa, porque cada liga se compara consigo misma. Sí importa en todo lo que mezcla ligas
de las dos fuentes: el percentil "overall" del radar, las jugadoras similares, el comparador y la referencia
general.

| Métrica | Centrales | Medios | Delanteras | Causa |
|---|---|---|---|---|
| `of_asistencias_p90` | 0,24 / 0,00 | 0,76 / 0,06 | 0,97 / 0,09 | Opta = pases clave sin la asistencia; Wyscout = asistencias de gol (**bug**) |
| `of_remates_cabeza_p90` | 0,17 / 0,00 | 0,05 / 0,00 | 0,41 / 0,00 | Wyscout mapea *Head goals* (goles), no remates (**bug**) |
| `comp_disciplina_malus` | 0,79 / 0,08 | 1,18 / 0,09 | 1,20 / 0,07 | Opta = faltas + tarjetas; Wyscout solo tarjetas (**bug**) |
| `def_intercepciones_p90` | 1,06 / 5,24 | 1,18 / 4,28 | 0,30 / 2,25 | Definición distinta del proveedor (Wyscout es muy amplia) |
| `def_duelos_ganados_p90` | 3,18 / 6,74 | 4,32 / 8,69 | 4,28 / 8,15 | Wyscout incluye duelos ofensivos |
| `def_entradas_p90` / `_pct` | 0,97 / 3,77 | 1,41 / 4,50 | 0,68 / 2,58 | Opta = entradas ganadas; Wyscout = duelos defensivos |
| `of_conducciones_progresivas_p90` | 5,38 / 0,52 | 3,22 / 0,65 | 3,55 / 1,24 | Umbral de "progresiva" distinto |
| `of_pases_ultimo_tercio_p90` | 3,91 / 3,13 | 7,18 / 3,13 | 5,74 / 1,10 | Opta cuenta pases *en* el último tercio; Wyscout pases *hacia* él |
| `of_pases_filtrados_p90` | 0,00 / 0,28 | 0,00 / 0,33 | 0,00 / 0,18 | Opta es mucho más estricta |
| `def_salidas_libero_p90` (GK) | 0,43 / 1,68 | | | Wyscout *Exits* incluye blocajes y salidas por alto |
| `of_regates_pct` | 14,7 / 66,7 | 25,9 / 55,2 | 27,6 / 52,9 | **Bug de Opta**: % mal agregado (3.2) |
| `of_centros_buenos_pct` | 3,6 / 28,6 | 9,9 / 31,6 | 9,1 / 27,3 | **Bug de Opta**: % mal agregado (3.2) |
| `of_entradas_area_pct` | 5,7 / 33,3 | 9,3 / 40,0 | 8,0 / 41,2 | **Bug de Opta**: % mal agregado (3.2) |

Coinciden razonablemente: goles, xG, tiros, toques en el área rival, xA, pases precisos y %, pases largos,
aéreos ganados p90, bloqueos, faltas recibidas, centros precisos p90, pases al área p90, goles encajados,
% paradas y goles evitados.

## 3. Errores encontrados

### 3.1 Mapeo de Wyscout (`pipeline/wyscout_excel.py::build_metric_row`)
1. `of_asistencias_p90` ← *Assists per 90*. Debe ser *Shot assists per 90 − Assists per 90* (pases clave, como en
   Opta), y *Assists per 90* debe ir a `of_asistencia_gol_p90` (hoy vacía en Wyscout, con peso en W, AMF y CF).
2. `of_remates_cabeza_p90` ← *Head goals per 90*. Debe ir a `of_goles_cabeza_p90`. Wyscout no tiene remates de cabeza.
3. `comp_disciplina_malus`: falta sumar *Fouls per 90*.
4. Porteras: `def_paradas_p90` se puede calcular (*Shots against per 90* × *Save rate* / 100), y `of_envios_largos_p90`
   se puede aproximar con pases largos precisos.

### 3.2 Porcentajes de temporada en Opta (`scoring.agregar_temporada` + `metrics_engine.pct_series`)
El % de la temporada es la media (ponderada por minutos) de los % de cada partido, y un partido sin intentos
cuenta como **0 %** (`pct_series` devuelve 0.0). Afecta a todos los `_pct` que usan `pct_series`: regates,
centros, pases largos, progresivos, aéreos, entradas, etc. Una central que intenta un regate cada cinco partidos
queda con el 15 %. La solución es acumular aciertos e intentos y dividir al final (los `_sum_*` ya existen para
algunos), o al menos devolver NaN cuando no hay intentos (`pct_nan`).

### 3.3 Perfiles (`pipeline/perfiles.py`)
- 11 nombres de `perfiles_v4.json` no tienen mapeo y **se ignoran sin avisar**: `successfulDefActions` (hasta el 32%
  del Defensive Full-Back y el 28% del Stopper), `touchesInOppBox` (el mapeo dice `touchesInBox`: errata),
  `crossesPer90`, `touchesFinalThird`, `touchesMidThird`, `defDuelsWon`, `goalConversionPct`, `shotsOnTargetPct`,
  `penAreaEntries`, `attIboxTarget` y `savedIbox`. Casi todas existen ya como columna.
- `ontargetScoringAtt` → `of_tiros_p90` (tiros totales, no a puerta) y `shotConversionPct` → `of_goles_menos_xg_p90` son aproximaciones poco fieles.
- `accurateFwdZonePass` → `of_pases_ultimo_tercio_p90` en perfiles, pero → `of_pases_rival_buenos_p90` en métricas clave. Hay que elegir una.

### 3.4 Otros
- `of_goles_sin_penalti_p90` solo se calcula en el camino de *matchstats* de Opta (2% de filas), y
  `of_xg_sin_penalti_p90` en ninguno.
- `disp_partidos` y `disp_minutos_equipo_pct` se usan pero no se guardan en `radar_data` (no afectan a la global).

## 4. Propuesta: un núcleo común independiente del proveedor

Idea: definir en `categorias.py` un **NÚCLEO** de unas 30 métricas, cada una con una fórmula para Opta y otra para
Wyscout. Las métricas clave, los perfiles y el radar se construyen **solo** con el núcleo. Lo exclusivo de Opta (unas
110 métricas de eventing) se queda como detalle en las fichas, sin entrar en la nota. Así un CB tiene siempre
las mismas 8 métricas, venga de donde venga, y añadir otro proveedor (StatsBomb, SofaScore...) consiste en
escribir su columna de fórmulas.

| Concepto (clave) | Opta | Wyscout | Estado |
|---|---|---|---|
| Goles p90 | goals | Goals per 90 | ✓ |
| Goles sin penalti p90 | goals − attPenGoal (también con eventing) | Non-penalty goals per 90 | arreglar Opta |
| xG p90 | expectedGoals | xG per 90 | ✓ (falta en ligas Opta sin eventing) |
| Tiros p90 | totalScoringAtt | Shots per 90 | ✓ |
| **Tiros a puerta p90** (nueva; sustituye a "tiros a puerta en el área" en CF) | ontargetScoringAtt | Shots × Shots on target % | nueva |
| Goles de cabeza p90 | attHdGoal | Head goals per 90 | arreglar Wyscout |
| Toques en área rival p90 | touchesInOppBox | Touches in box per 90 | ✓ |
| Asistencias de gol p90 | goalAssist | Assists per 90 | arreglar Wyscout |
| Pases clave p90 | totalAttAssist − goalAssist | Shot assists − Assists | arreglar Wyscout |
| xA p90 | expectedAssists | xA per 90 | ✓ |
| **Ocasiones creadas p90** (sustituye a grandes ocasiones creadas y xCA en la nota) | totalAttAssist | Shot assists per 90 | nueva |
| Centros precisos p90 / % | accurateCross / totalCross | Crosses × % | ✓ (arreglar % Opta) |
| Pases al área p90 | penAreaEntries | Passes to penalty area × % | ✓ |
| **Participación: pases intentados p90** (sustituye a toques) | totalPass | Passes per 90 | nueva |
| Pases precisos p90 / % | accuratePass / totalPass | Passes × % | ✓ |
| Pases largos precisos p90 / % | accurateLongBalls | Long passes × % | ✓ |
| Pases progresivos p90 / % | eventing | Progressive passes × % | ✓ (definición algo distinta) |
| Pases al último tercio p90 (sustituye a pases en campo rival) | successfulFinalThirdPasses | Passes to final third × % | calibrar (Opta ×2-5) |
| Regates exitosos p90 / % | wonContest / totalContest | Dribbles × % | ✓ (arreglar % Opta) |
| Faltas recibidas p90 | wasFouled | Fouls suffered per 90 | ✓ |
| **Acciones defensivas exitosas p90** (sustituye a recuperaciones y despejes en la nota; mapea `successfulDefActions`) | wonTackle + interception + aerialWon + outfielderBlock | Successful defensive actions per 90 | nueva; igualar la composición |
| Duelos defensivos ganados p90 / % | wonTackle / totalTackle | Defensive duels × % | calibrar |
| Aéreos ganados p90 / % | aerialWon / (aerialWon + aerialLost) | Aerial duels × % | ✓ (arreglar % Opta) |
| Intercepciones p90 | interception | Interceptions per 90 | calibrar (Wyscout ×4) |
| Bloqueos p90 | outfielderBlock | Shots blocked per 90 | ✓ |
| Disciplina (faltas + tarjetas) p90 | fouls + cards | Fouls + Yellow + 3·Red | arreglar Wyscout |
| ABP: córners, faltas, penaltis | ✓ | ✓ | ✓ |
| GK: % paradas, goles encajados, goles evitados | ✓ | ✓ | ✓ |
| GK: paradas p90 | saves | Shots against × Save rate | arreglar Wyscout |
| GK: pases precisos, pases largos precisos | ✓ | ✓ | sustituye a envíos largos y % saques de puerta |
| GK: salidas | accurateKeeperSweeper | Exits per 90 | calibrar (Wyscout ×4) |

**Calibrar** = la idea es la misma, pero cada proveedor la cuenta distinto. Dentro de una liga no hace falta
corregir nada. Para comparar entre ligas, el radar y los similares deben usar el percentil o la z dentro de la
propia liga, no el valor bruto, que es lo que hoy mezcla el "overall".

### Métricas clave propuestas por demarcación (todas del núcleo)

| | Métricas |
|---|---|
| GK | goles evitados, % paradas, paradas, goles encajados, salidas, pases precisos, pases largos precisos |
| CB | duelos defensivos ganados, aéreos ganados, intercepciones, acciones defensivas exitosas, bloqueos, pases precisos, pases largos precisos, pases progresivos |
| FB | xA, centros precisos, pases al último tercio, toques en área rival, regates exitosos, duelos defensivos ganados, acciones defensivas exitosas, intercepciones |
| DMF | duelos defensivos ganados, aéreos ganados, intercepciones, acciones defensivas exitosas, pases intentados, pases precisos, pases progresivos, pases al último tercio |
| CMF | pases intentados, pases precisos, pases progresivos, ocasiones creadas, xA, acciones defensivas exitosas, toques en área rival, xG |
| AMF | toques en área rival, ocasiones creadas, xA, asistencias de gol, goles, xG, regates exitosos, pases al área |
| W | goles, xG, asistencias de gol, regates exitosos, xA, ocasiones creadas, centros precisos, pases al área |
| CF | goles, xG, tiros a puerta, toques en área rival, asistencias de gol, xA, aéreos ganados, goles de cabeza |

## 5. Plan de implementación

1. **Errores** (rápido, sin decisiones): arreglos de 3.1, % de Opta (3.2), mapeo de perfiles (3.3), goles sin
   penalti en el camino de eventing. Después, recalcular (`scripts/descargar_ligas.sh recalcular` y
   `python -m pipeline.wyscout_ligas --recalcular`). Los arreglos de Wyscout necesitan reimportar los Excel, porque los datos
   nuevos (shot assists, faltas, shots against) no están guardados.
2. **Núcleo común**: añadir las métricas nuevas en `metrics_engine.py` y `wyscout_excel.py`, definir `NUCLEO`
   en `categorias.py` y rehacer `PLANTILLAS_POSICION`, `positionRadar.ts` y `perfiles_v4.json` (con
   el departamento) usando solo el núcleo. Añadir un test que falle si una plantilla o un perfil usa una métrica de fuera del núcleo.
3. **Comparación entre ligas**: percentil "overall" y similares a partir de percentiles o z dentro de la liga.

## Anexo: todas las métricas usadas

### Disponibles en ambas fuentes (43)

| Métrica | Opta (filas) | Opta (ligas) | Wyscout (filas) | Dónde se usa |
|---|---|---|---|---|
| `abp_faltas_lejanas_p90` | 97% | 84% | 100% | cat:balon_parado/lanzamiento |
| `abp_lanzador_corner_p90` | 100% | 100% | 100% | cat:balon_parado/lanzamiento |
| `abp_lanzador_faltas_dir_p90` | 97% | 84% | 100% | cat:balon_parado/lanzamiento |
| `abp_lanzador_penaltis_p90` | 97% | 84% | 100% | cat:balon_parado/lanzamiento |
| `comp_disciplina_malus` | 100% | 100% | 100% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `comp_minutos` | 100% | 100% | 100% | cat:disponibilidad/participacion, catGK:participacion |
| `def_aereos_ganados_p90` | 100% | 100% | 100% | cat:defensa/aereo, clave:CB, clave:CF, clave:DMF, perfil:CB, perfil:CF, perfil:DMF |
| `def_aereos_ganados_pct` | 100% | 100% | 100% | cat:defensa/aereo |
| `def_bloqueos_p90` | 100% | 100% | 100% | cat:defensa/duelos |
| `def_duelos_ganados_p90` | 100% | 100% | 100% | cat:defensa/duelos, clave:CB, clave:DMF, clave:FB, perfil:CB, perfil:RB / LB |
| `def_duelos_ganados_pct` | 100% | 100% | 100% | cat:defensa/duelos |
| `def_entradas_p90` | 100% | 100% | 100% | cat:defensa/duelos |
| `def_entradas_pct` | 100% | 100% | 100% | cat:defensa/duelos |
| `def_goles_encajados_p90` | 100% | 0% | 100% | catGK:paradas, clave:GK, perfil:GK |
| `def_goles_menos_xgc_p90` | 95% | 0% | 100% | catGK:paradas, clave:GK, perfil:GK |
| `def_intercepciones_p90` | 100% | 100% | 100% | cat:defensa/recuperacion, clave:CB, clave:DMF, clave:FB |
| `def_paradas_pct` | 100% | 0% | 100% | catGK:paradas, clave:GK, perfil:GK |
| `def_salidas_libero_p90` | 100% | 0% | 100% | catGK:dominio_area, clave:GK, perfil:GK |
| `of_asistencias_p90` | 100% | 100% | 100% | cat:ataque/creacion |
| `of_centros_buenos_p90` | 100% | 100% | 100% | cat:ataque/creacion, clave:FB, clave:W |
| `of_centros_buenos_pct` | 100% | 100% | 100% | cat:ataque/creacion, perfil:RB / LB, perfil:WIN |
| `of_conducciones_progresivas_p90` | 100% | 100% | 100% | cat:construccion/progresion |
| `of_entradas_area_p90` | 100% | 100% | 100% | cat:ataque/creacion, clave:W |
| `of_entradas_area_pct` | 99% | 100% | 100% | cat:ataque/creacion |
| `of_faltas_recibidas_p90` | 100% | 100% | 100% | cat:construccion/regate |
| `of_goles_menos_xg_p90` | 97% | 84% | 100% | cat:ataque/finalizacion, clave:AMF, clave:CF, clave:W |
| `of_goles_p90` | 100% | 100% | 100% | cat:ataque/finalizacion, clave:AMF, clave:CF, clave:CMF, clave:W, perfil:CF, perfil:MF, perfil:OMF, perfil:WIN |
| `of_pases_buenos_p90` | 100% | 100% | 100% | cat:construccion/pase, catGK:juego_pie, clave:CB, clave:CMF, clave:DMF, clave:GK, perfil:GK, perfil:MF |
| `of_pases_filtrados_p90` | 100% | 100% | 100% | cat:ataque/creacion |
| `of_pases_largos_p90` | 100% | 100% | 100% | cat:construccion/pase, catGK:juego_pie, clave:CB, perfil:CB |
| `of_pases_largos_pct` | 100% | 100% | 100% | cat:construccion/pase, catGK:juego_pie |
| `of_pases_pct` | 100% | 100% | 100% | cat:construccion/pase, catGK:juego_pie, perfil:DMF |
| `of_pases_ultimo_tercio_p90` | 100% | 100% | 100% | cat:construccion/progresion |
| `of_pases_ultimo_tercio_pct` | 100% | 100% | 100% | cat:construccion/progresion, perfil:CB, perfil:DMF |
| `of_progresivos_p90` | 97% | 84% | 100% | cat:construccion/progresion, catGK:juego_pie, clave:CMF |
| `of_progresivos_pct` | 97% | 84% | 100% | cat:construccion/progresion |
| `of_regates_p90` | 100% | 100% | 100% | cat:construccion/regate, clave:AMF, clave:W, perfil:OMF, perfil:WIN |
| `of_regates_pct` | 100% | 100% | 100% | cat:construccion/regate |
| `of_remates_cabeza_p90` | 100% | 100% | 100% | cat:ataque/finalizacion |
| `of_tiros_p90` | 100% | 100% | 100% | cat:ataque/finalizacion |
| `of_toques_area_rival_p90` | 100% | 100% | 100% | cat:ataque/finalizacion, clave:AMF, clave:CF, clave:CMF, clave:DMF, clave:FB |
| `of_xA_p90` | 97% | 84% | 100% | cat:ataque/creacion, clave:AMF, clave:CF, clave:CMF, clave:FB, clave:W, perfil:CF, perfil:MF, perfil:OMF, perfil:RB / LB, perfil:WIN |
| `of_xG_p90` | 97% | 84% | 100% | cat:ataque/finalizacion, clave:AMF, clave:CF, clave:CMF, clave:W, perfil:CF, perfil:MF, perfil:OMF, perfil:WIN |

### Solo Opta (110)

| Métrica | Opta (filas) | Opta (ligas) | Wyscout (filas) | Dónde se usa |
|---|---|---|---|---|
| `abp_faltas_lejanas_pct` | 97% | 84% | 0% | cat:balon_parado/lanzamiento |
| `abp_goles_falta_dir_p90` | 97% | 84% | 0% | cat:balon_parado/lanzamiento |
| `abp_remates_corner_p90` | 97% | 84% | 0% | cat:balon_parado/remate |
| `abp_remates_faltas_p90` | 97% | 84% | 0% | cat:balon_parado/remate |
| `comp_capitan` | 100% | 100% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `comp_polivalencia_demarcacion` | 100% | 100% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `comp_regularidad` | 100% | 100% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `comp_regularidad_min90` | 97% | 84% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `comp_titular_pct` | 100% | 100% | 0% | cat:disponibilidad/participacion, catGK:participacion |
| `def_1v1_ganados_area_prop_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_1v1_ganados_propio_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_1v1_ganados_rival_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_aereos_continuidad_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_area_prop_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_area_prop_pct` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_area_riv_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_area_riv_pct` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_propio_cont_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_propio_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_propio_pct` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_rival_cont_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_rival_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_aereos_ganados_rival_pct` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_blocajes_p90` | 100% | 0% | 0% | catGK:dominio_area |
| `def_blocajes_pct` | 96% | 0% | 0% | catGK:dominio_area |
| `def_centros_bloqueados_p90` | 100% | 100% | 0% | cat:defensa/recuperacion |
| `def_centros_no_blocados_p90` | 100% | 0% | 0% | catGK:dominio_area |
| `def_despejes_area_prop_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_despejes_p90` | 100% | 100% | 0% | cat:defensa/aereo, clave:CB, perfil:CB |
| `def_despejes_propio_p90` | 97% | 84% | 0% | cat:defensa/aereo |
| `def_despejes_punos_p90` | 100% | 0% | 0% | catGK:dominio_area |
| `def_entradas_area_prop_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_area_prop_pct` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_propio_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_propio_pct` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_rival_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_rival_pct` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_z4_p90` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_entradas_z4_pct` | 97% | 84% | 0% | cat:defensa/duelos |
| `def_errores_p90` | 100% | 0% | 0% | catGK:paradas |
| `def_intercep_area_prop_p90` | 97% | 84% | 0% | cat:defensa/recuperacion |
| `def_intercep_propio_p90` | 97% | 84% | 0% | cat:defensa/recuperacion |
| `def_intercep_rival_p90` | 97% | 84% | 0% | cat:defensa/recuperacion |
| `def_intercep_z4_p90` | 97% | 84% | 0% | cat:defensa/recuperacion |
| `def_paradas_area_p90` | 100% | 0% | 0% | catGK:paradas, clave:GK |
| `def_paradas_fuera_area_p90` | 100% | 0% | 0% | catGK:paradas |
| `def_paradas_ocasiones_claras_p90` | 100% | 0% | 0% | catGK:paradas, clave:GK |
| `def_paradas_p90` | 100% | 0% | 0% | catGK:paradas, clave:GK |
| `def_penaltis_parados_pct` | 70% | 0% | 0% | catGK:paradas |
| `def_porteria_cero_pct` | 100% | 0% | 0% | catGK:paradas |
| `def_recup_area_prop_p90` | 97% | 84% | 0% | cat:defensa/recuperacion |
| `def_recup_tercio_medio_p90` | 100% | 100% | 0% | cat:defensa/recuperacion |
| `def_recup_tercio_propio_p90` | 100% | 100% | 0% | cat:defensa/recuperacion |
| `def_recup_tercio_rival_p90` | 100% | 100% | 0% | cat:defensa/recuperacion |
| `def_recuperaciones_p90` | 100% | 100% | 0% | cat:defensa/recuperacion, clave:CMF, clave:DMF, clave:FB, perfil:DMF, perfil:MF, perfil:RB / LB |
| `def_salidas_libero_pct` | 93% | 0% | 0% | catGK:dominio_area |
| `of_1vs1_portero_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_ambidiestro_pct` | 97% | 84% | 0% | cat:construccion/pase |
| `of_aparecer_campo_rival_p90` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_asistencia_gol_p90` | 100% | 100% | 0% | cat:ataque/creacion, clave:AMF, clave:CF, clave:W |
| `of_cambios_ori_p90` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_cambios_ori_pct` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_descarga_primeras_p90` | 100% | 100% | 0% | cat:construccion/pase |
| `of_disparos_fuera_area_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_entradas_ultimo_tercio_p90` | 100% | 100% | 0% | cat:construccion/progresion, clave:FB |
| `of_envios_largos_p90` | 100% | 0% | 0% | catGK:juego_pie, clave:GK, perfil:GK |
| `of_envios_largos_pct` | 100% | 0% | 0% | catGK:juego_pie |
| `of_goles_cabeza_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_goles_dentro_area_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_goles_fuera_area_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_goles_remate_centro_p90` | 97% | 84% | 0% | cat:ataque/finalizacion |
| `of_grandes_ocasiones_creadas_p90` | 100% | 100% | 0% | cat:ataque/creacion, clave:AMF, clave:CMF, clave:W, perfil:MF, perfil:OMF, perfil:WIN |
| `of_grandes_ocasiones_p90` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_jugadas_indiv_gol_p90` | 97% | 84% | 0% | cat:construccion/regate |
| `of_jugadas_indiv_tiro_p90` | 97% | 84% | 0% | cat:construccion/regate |
| `of_pase_largo_finalizacion_p90` | 97% | 84% | 0% | cat:ataque/creacion |
| `of_pases_con_ventaja_p90` | 97% | 84% | 0% | cat:ataque/creacion |
| `of_pases_horizontales_propios_p90` | 97% | 84% | 0% | cat:construccion/pase |
| `of_pases_horizontales_propios_pct` | 97% | 84% | 0% | cat:construccion/pase |
| `of_pases_horizontales_rival_p90` | 97% | 84% | 0% | cat:construccion/pase |
| `of_pases_horizontales_rival_pct` | 97% | 84% | 0% | cat:construccion/pase |
| `of_pases_propios_buenos_p90` | 100% | 100% | 0% | cat:construccion/pase |
| `of_pases_propios_pct` | 100% | 100% | 0% | cat:construccion/pase, perfil:CB |
| `of_pases_recibidos_carril_central_p90` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_pases_rival_buenos_p90` | 100% | 100% | 0% | cat:construccion/pase, clave:CB, clave:DMF, clave:FB |
| `of_pases_rival_pct` | 100% | 100% | 0% | cat:construccion/pase |
| `of_perdidas_p90` | 100% | 100% | 0% | cat:construccion/pase |
| `of_polivalencia` | 97% | 84% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `of_prog_cen_p90` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_prog_cen_pct` | 97% | 84% | 0% | cat:construccion/progresion |
| `of_regates_hacia_porteria_p90` | 97% | 84% | 0% | cat:construccion/regate |
| `of_regates_z4_p90` | 97% | 84% | 0% | cat:construccion/regate |
| `of_regular_polivalencia` | 97% | 84% | 0% | cat:disponibilidad/fiabilidad, catGK:fiabilidad |
| `of_remates_centro_p90` | 97% | 84% | 0% | cat:ataque/finalizacion |
| `of_remates_primeras_1er_palo_p90` | 97% | 84% | 0% | cat:ataque/finalizacion |
| `of_remates_primeras_2o_palo_p90` | 97% | 84% | 0% | cat:ataque/finalizacion |
| `of_remates_primeras_p90` | 97% | 84% | 0% | cat:ataque/finalizacion |
| `of_saque_banda_efectivo_p90` | 100% | 100% | 0% | cat:balon_parado/lanzamiento |
| `of_saque_banda_efectivo_pct` | 100% | 100% | 0% | cat:balon_parado/lanzamiento |
| `of_saque_banda_largo_max` | 97% | 84% | 0% | cat:balon_parado/lanzamiento |
| `of_saque_banda_z4_p90` | 97% | 84% | 0% | cat:balon_parado/lanzamiento |
| `of_saque_banda_z4_pct` | 97% | 84% | 0% | cat:balon_parado/lanzamiento |
| `of_saques_mano_p90` | 100% | 0% | 0% | catGK:juego_mano |
| `of_saques_mano_pct` | 100% | 0% | 0% | catGK:juego_mano |
| `of_saques_puerta_pct` | 100% | 0% | 0% | catGK:juego_pie, clave:GK |
| `of_tiros_dentro_pct` | 100% | 100% | 0% | cat:ataque/finalizacion |
| `of_tiros_puerta_area_p90` | 100% | 100% | 0% | cat:ataque/finalizacion, clave:CF |
| `of_toques_p90` | 100% | 100% | 0% | cat:construccion/pase, catGK:juego_pie, clave:AMF, clave:CB, clave:CF, clave:CMF, clave:DMF, perfil:CB, perfil:CF, perfil:DMF, perfil:GK, perfil:MF, perfil:OMF |
| `of_toques_ultimo_tercio_p90` | 100% | 100% | 0% | cat:construccion/progresion |
| `of_xCA_p90` | 97% | 84% | 0% | cat:ataque/creacion, clave:AMF, clave:CMF, clave:DMF |

### Solo Wyscout (2)

| Métrica | Opta (filas) | Opta (ligas) | Wyscout (filas) | Dónde se usa |
|---|---|---|---|---|
| `of_goles_sin_penalti_p90` | 2% | 4% | 100% | cat:ataque/finalizacion |
| `of_pases_filtrados_pct` | 35% | 4% | 100% | cat:ataque/creacion |

### En ninguna (o casi) (4)

| Métrica | Opta (filas) | Opta (ligas) | Wyscout (filas) | Dónde se usa |
|---|---|---|---|---|
| `abp_lanzador_corner_pct` | 44% | 12% | 0% | cat:balon_parado/lanzamiento |
| `disp_minutos_equipo_pct` | 0% | 0% | 0% | cat:disponibilidad/participacion, catGK:participacion |
| `disp_partidos` | 0% | 0% | 0% | cat:disponibilidad/participacion, catGK:participacion |
| `of_xg_sin_penalti_p90` | 2% | 4% | 0% | cat:ataque/finalizacion |
