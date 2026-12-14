# Rating por posición (RATING_SPEC) · informe de implementación

14/12/2026 · commits `c143c3d` (paso 0) → `0b859f7` (paso 5), rama `main`, sin subir.

## Estado

| Paso | Qué | Estado |
| --- | --- | --- |
| 0 | Datos: NP xG de Opta (estaba a 0 por un fallo), centros sin córner, pases hacia delante, intercepciones ajustadas por posesión, campos Wyscout | Código hecho. **Falta reprocesar Opta y reimportar los Excel de Wyscout** para que los datos guardados lo recojan |
| 1 | Catálogo unificado Sponda ↔ Opta ↔ Wyscout (25 métricas `rt_…`, aproximaciones marcadas) | Hecho |
| 2 | Reglas: percentil medio en empates, 0 si no produce, ajuste por muestra pequeña, `Low sample` y puntos de fiabilidad, cuota de xG del equipo, NP xG, bonus de gol | Hecho |
| 3 | OVR = suma ponderada de 8 métricas + bonus (League y World) | Hecho en código. **Las notas guardadas siguen siendo las de la v3.9 hasta ejecutar el recálculo** |
| 4 | Administration › Rating weights (y Settings): barras, reparto automático, candados, cambio de métrica, vista previa, versiones, orden por usuario, modo prueba, reset | Hecho. **Guardar versiones necesita la migración `20261214120000_rating_weights.sql`** |
| 5 | Etiquetas "Above her team" (+ atajo Insights "Overperformers") y "Clinical finisher" | Hecho |
| 6 | Tests e informe | 24 tests de scoring + 50 del pipeline, en verde. Este documento |

## Preguntas abiertas («Que confirme el desarrollador»)

- **Totales en el feed de Opta.** Sí vienen en `matchstats`, aunque no estén en el glosario: `totalPass`, `totalScoringAtt`, `ontargetScoringAtt`, `totalCrossNocorner` / `accurateCrossNocorner`, `totalLongBalls`, `attPenGoal`, `totalKeeperSweeper` / `accurateKeeperSweeper`. También `totalFwdZonePass` / `accurateFwdZonePass`, que usamos como pases hacia delante (aproximado: es "pase a zona adelantada").
- **xGOT recibido por la portera en Opta.** No existe. Opta tampoco da xG; el xG es de nuestro propio modelo. Goals prevented = xG en contra (nuestro modelo) − goles encajados, marcado como provisional en el catálogo. En Wyscout se usa su columna "Prevented goals per 90".
- **finalThirdEntries y penAreaEntries.** Con los datos de eventos no se puede asegurar que sean solo pases: `penAreaEntries` puede incluir conducciones. Para "pases al último tercio" y "pases al área" usamos los campos de pases (`successfulFinalThirdPasses`, pases precisos al área), que coinciden con lo que mide Wyscout. Están marcados como aproximados.
- **Posesión por equipo en Wyscout.** El export por jugadora no la trae, pero trae `PAdj Interceptions`, que ya viene ajustada por posesión. En Opta la calculamos nosotros con `possessionPercentage` del partido: intercepciones × 50 / (100 − posesión).
- **Datos por partido en Wyscout.** No los tenemos: solo exports por temporada. En esas ligas no hay evolución partido a partido ni flecha de forma. El texto "Season data only" de la ficha **no está hecho** en este trabajo; queda pendiente.
- **Coeficiente World por proveedor.** Ya existía un factor por proveedor: cuando las medianas de Opta y Wyscout de una métrica difieren más de ×1,5, se lleva Wyscout a la escala de Opta. Se mantiene. Propuesta para el xG: calibrar con las jugadoras que tienen temporadas en ligas de los dos proveedores (es el caso de Schröder: Damallsvenskan en Wyscout y Liga F en Opta). No está hecho; hacen falta más casos que los que hay ahora.

## Antes → después (League · World, temporada actual, pesos Sponda default)

Recálculo en modo prueba (`node scripts/recompute_scores.mjs --dry`), sin escribir nada.

| Jugadora | Liga | Minutos | League | World |
| --- | --- | --- | --- | --- |
| H. Hampton | Women's Super League 26/27 | 990′ | 87 → 88 | 84 → 82 |
| K. Casparij | Women's Super League 26/27 | 570′ | 53 → 55 | 59 → 65 |
| M. Le Tissier | Women's Super League 26/27 | 1080′ | 67 → 64 | 76 → 78 |
| Patri Guijarro | Primera División Femenina 26/27 | 836′ | 85 → 91 | 93 → 97 |
| F. Schröder | Primera División Femenina 26/27 | 483′ | 88 → 88 | 86 → 83 |

Temporada anterior, como referencia: Hampton 85 → 76 (League), Casparij 68 → 64, Le Tissier 67 → 66, Guijarro 89 → 95. Schröder 25 en Damallsvenskan (Wyscout): 94 → 94.

## Las que más suben y bajan (League, ≥ 450′)

### Primera División Femenina 26/27 · Opta · 215 jugadoras

| Suben | Pos. | Min. | League | World |
| --- | --- | --- | --- | --- |
| Lauri | CAM | 629′ | 40 → 56 (+16) | 35 → 52 |
| N. Cáceres | GK | 450′ | 64 → 78 (+14) | 58 → 64 |
| Laura Sánchez | GK | 897′ | 42 → 56 (+14) | 41 → 54 |
| A. Caruso | CAM | 643′ | 68 → 81 (+13) | 59 → 75 |
| Itziar Pinillos | FB | 777′ | 35 → 48 (+13) | 41 → 52 |

| Bajan | Pos. | Min. | League | World |
| --- | --- | --- | --- | --- |
| Paula Gutiérrez | CM | 1207′ | 43 → 18 (−25) | 47 → 32 |
| E. Holt | W | 820′ | 55 → 36 (−19) | 53 → 40 |
| Elene Guridi | CM | 1012′ | 29 → 11 (−18) | 34 → 21 |
| A. Zamanian | CM | 667′ | 43 → 25 (−18) | 46 → 34 |
| Andrea Gómez | CAM | 697′ | 53 → 36 (−17) | 42 → 32 |

### Damallsvenskan 2026 · Wyscout · 238 jugadoras

| Suben | Pos. | Min. | League | World |
| --- | --- | --- | --- | --- |
| S. Jackson | W | 616′ | 38 → 56 (+18) | 45 → 67 |
| A. Walter | W | 620′ | 54 → 72 (+17) | 61 → 77 |
| Monica Wilhelm | GK | 2334′ | 66 → 83 (+17) | 71 → 86 |
| Fanny Andersson | CM | 1082′ | 53 → 69 (+16) | 62 → 81 |
| L. Russell | CAM | 1397′ | 70 → 86 (+16) | 75 → 88 |

| Bajan | Pos. | Min. | League | World |
| --- | --- | --- | --- | --- |
| Shiho Matsubara | CM | 2047′ | 39 → 15 (−24) | 44 → 26 |
| Frida Thörnqvist | CAM | 2320′ | 65 → 42 (−22) | 74 → 59 |
| Arsema Weldai | CB | 1510′ | 46 → 24 (−22) | 53 → 38 |
| Amanda Altheden | FB | 1331′ | 35 → 15 (−20) | 41 → 27 |
| A. Sayer | CM | 1798′ | 44 → 26 (−17) | 50 → 50 |

### En conjunto

- Cambio medio absoluto de la League: unos 6 puntos (4,6 en delanteras, 6,9 en mediapuntas). Entre 165 y 442 filas por posición cambian 10 puntos o más.
- El cambio medio con signo es pequeño (de −2,4 a −0,1): la escala no se desplaza, se reordena.
- World: las porteras de Opta bajan de media 5,2 puntos y las de Wyscout suben 3,4, porque Goals prevented pesa 30 % y en Opta es provisional (xG de nuestro modelo). Conviene revisarlo antes de aplicar.
- Las caídas más grandes son de centrocampistas y mediapuntas con mucho volumen y poca producción: la nota antigua daba el mismo peso a 10 métricas; la nueva pesa más NP xG, xA, pases adelante y último tercio.

## Etiquetas

- **Above her team** (nota − media de su equipo ≥ +12): 1.099 de 5.992 jugadoras con ≥ 450′ esta temporada (18 %). Es mucho para una etiqueta de excepción; se puede subir el umbral cambiando `ABOVE_TEAM_GAP` en `src/lib/ratingTags.ts`.
- **Clinical finisher**: 79 jugadoras. Supuestos que la especificación no fija: mínimo 10 tiros en la temporada y un grupo de 5 o más rematadoras.
- Ambas usan la nota guardada, que hasta el recálculo es la de la v3.9.

## Limitaciones conocidas

- "Try for me only" cambia solo la ficha y la vista previa. Las listas, rankings y el Lab siguen con la nota oficial guardada (calcularlas para cada usuario es demasiado caro).
- Compare: el orden de métricas por usuario no se aplica, porque Compare usa sus propias plantillas de métricas y no las 8 del rating.
- La vista previa del top 10 tarda unos segundos (calcula la liga entera en el servidor).
- Durante las pruebas, la carga del grupo de la liga en la ficha (`/api/players/[id]/radar`, consulta que ya existía) dio *statement timeout* con la base de datos cargada. Conviene vigilarlo después del recálculo.

## Para ponerlo en producción, en este orden

1. Aplicar la migración `supabase/migrations/20261214120000_rating_weights.sql` (Supabase › SQL Editor).
2. Reprocesar Opta (`python -m pipeline.ingest --rebuild`: borra y reconstruye las estadísticas de temporada) y reimportar los Excel de Wyscout desde Administración.
3. Recalcular las notas: `node scripts/recompute_scores.mjs` (sin `--dry`), o guardar la versión 1 en Rating weights, que lanza el recálculo.
4. Subir los commits (`git push`).
