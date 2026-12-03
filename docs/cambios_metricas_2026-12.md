# Cambios en las métricas y el rating: antes → ahora (diciembre 2026)

Resumen de lo que cambia en el cálculo del rating con el nuevo proceso. Afecta a Opta (recalcular + `--rebuild`)
y a Wyscout (reimportar los Excel desde Administración). El detalle técnico y la auditoría completa están en
`docs/auditoria_metricas_opta_wyscout.md`.

## 1. En una frase

**Antes**, cada fuente puntuaba con las métricas que tenía. Opta usaba unas 150 y Wyscout unas 40, así que una
jugadora de Wyscout se medía con bastante menos de lo que pedía su posición: entre el 54% y el 76% del peso de sus
métricas clave. **Ahora** solo puntúan las métricas que las dos fuentes miden igual, y cada posición se mide con
las mismas, venga su liga de Opta o de Wyscout.

## 2. Reglas del rating

| | Antes | Ahora |
|---|---|---|
| Métricas que puntúan | Todas las disponibles en la fuente | Solo las comunes a Opta y Wyscout de cada grupo de demarcación: existen en ≥90% de las jugadoras de cada fuente, no son 0 en ≥20% y miden lo mismo |
| Nº de métricas que puntúan | Opta ~150 · Wyscout ~40 | Porteras 10 · Centrales 33 · Laterales 34 · Medios 35 · Mediapuntas 37 · Extremos 36 · Delanteras 37 (iguales en las dos fuentes) |
| Métricas obligatorias | — | **Porteras**: Goals Prevented y Save % · **Extremos, delanteras y mediapuntas**: Goal % y Shots on target % |
| Métricas exclusivas de Opta (eventing: xCA, recuperaciones por zona, remates de primeras, etc.) | Puntuaban en Opta | Se ven en la ficha, pero **no puntúan** |
| Suavizado por pocos minutos | Nota plena desde 600' | Nota plena desde **1200'**. Una suplente con 300' y números altos ya no sale con 90 (ej. Vitoria Almeida: 90,3 → 81,9) |
| Muestra baja (aviso, fuera de rankings) | < 270' o < 3 partidos | **< 450'** o < 3 partidos |
| Demarcación cambiada a mano en /players | Nota aproximada; el siguiente proceso la deshacía | Se recalcula con el motor real y **ningún proceso la pisa** |

## 3. Métricas clave por demarcación (80% de la nota global)

Peso de cada métrica dentro de la plantilla. ↻ = sustituida por una común · ★ = nueva · ✕ = quitada.

### Porteras
| Antes | | Ahora | |
|---|---|---|---|
| Goals Prevented (goles − xG en contra) | 22% | Goals Prevented | 24% |
| Save % | 16% | Save % | 22% |
| Paradas /90 | 14% | ✕ (Wyscout no la tenía) | — |
| Paradas a ocasiones claras | 10% | ✕ (solo Opta) | — |
| Paradas dentro del área | 8% | ✕ (solo Opta) | — |
| Salidas | 8% | Salidas | 12% |
| Goles encajados | 5% | Goles encajados | 12% |
| Pases precisos | 7% | Pases precisos | 10% |
| Envíos largos precisos | 5% | ↻ Pases largos precisos | 10% |
| % saques de puerta | 5% | ↻ % de pase | 10% |

### Centrales
| Antes | | Ahora | |
|---|---|---|---|
| Duelos ganados | 17% | Duelos ganados | 17% |
| Aéreos ganados | 15% | Aéreos ganados | 15% |
| Intercepciones | 14% | Intercepciones | 14% |
| Despejes | 13% | ↻ Bloqueos | 13% |
| Pases precisos | 12% | Pases precisos | 12% |
| Pases precisos en campo rival | 11% | ↻ Pases progresivos | 11% |
| Pases largos precisos | 9% | Pases largos precisos | 9% |
| Toques | 9% | ↻ % de pase | 9% |

### Laterales
| Antes | | Ahora | |
|---|---|---|---|
| xA | 17% | xA | 17% |
| Centros precisos | 15% | Centros precisos | 15% |
| Toques en área rival | 14% | Toques en área rival | 14% |
| Entradas en último tercio | 13% | ↻ Pases al último tercio | 13% |
| Pases precisos en campo rival | 12% | ↻ Pases progresivos | 12% |
| Duelos ganados | 11% | Duelos ganados | 11% |
| Recuperaciones | 9% | ↻ Entradas / duelos defensivos ganados | 9% |
| Intercepciones | 9% | Intercepciones | 9% |

### Mediocentro defensivo
| Antes | | Ahora | |
|---|---|---|---|
| Duelos ganados | 15% | Duelos ganados | 17% |
| Aéreos ganados | 13% | Aéreos ganados | 15% |
| Intercepciones | 12% | Intercepciones | 14% |
| xCA | 12% | ✕ (solo Opta) | — |
| Recuperaciones | 11% | ↻ Entradas / duelos defensivos ganados | 13% |
| Toques | 11% | ↻ Pases precisos | 12% |
| Pases precisos | 10% | ↻ % de pase | 11% |
| Pases precisos en campo rival | 8% | ↻ Pases progresivos | 9% |
| Toques en área rival | 8% | Toques en área rival | 9% |

### Mediocentro
| Antes | | Ahora | |
|---|---|---|---|
| xCA | 14% | ↻ Pases al último tercio | 13% |
| Pases precisos | 13% | Pases precisos | 14% |
| Pases progresivos | 12% | Pases progresivos | 14% |
| Recuperaciones | 12% | ↻ Entradas / duelos defensivos ganados | 12% |
| xA | 11% | xA | 11% |
| Toques | 10% | ↻ % de pase | 10% |
| Grandes ocasiones creadas | 10% | ↻ Pases al área | 10% |
| Toques en área rival | 9% | Toques en área rival | 9% |
| xG | 5% | xG | 4% |
| Goles | 4% | Goles | 3% |

### Mediapunta
| Antes | | Ahora | |
|---|---|---|---|
| Toques en área rival | 13% | Toques en área rival | 13% |
| Toques | 12% | ↻ Pases al último tercio | 11% |
| Goles | 11% | Goles | 12% |
| xG | 11% | xG | 10% |
| xCA | 11% | ✕ (solo Opta) | — |
| Goles − xG | 11% | ✕ (sitio para las obligatorias) | — |
| Asistencias de gol | 10% | Asistencias de gol | 11% |
| Grandes ocasiones creadas | 8% | ↻ Pases al área | 9% |
| Regates ganados | 7% | Regates ganados | 9% |
| xA | 7% | xA | 9% |
| — | | ★ **Goal %** | 8% |
| — | | ★ **Shots on target %** | 8% |

### Extremos
| Antes | | Ahora | |
|---|---|---|---|
| Goles | 16% | Goles | 15% |
| xG | 14% | xG | 12% |
| Asistencias de gol | 14% | Asistencias de gol | 13% |
| Regates ganados | 13% | Regates ganados | 12% |
| xA | 12% | xA | 11% |
| Grandes ocasiones creadas | 10% | ↻ Toques en área rival | 8% |
| Centros precisos | 8% | Centros precisos | 7% |
| Pases al área | 7% | Pases al área | 5% |
| Goles − xG | 6% | ✕ (sitio para las obligatorias) | — |
| — | | ★ **Goal %** | 9% |
| — | | ★ **Shots on target %** | 8% |

### Delanteras
| Antes | | Ahora | |
|---|---|---|---|
| Goles | 15% | Goles | 15% |
| xG | 13% | xG | 13% |
| Goles − xG | 12% | Goles − xG | 12% |
| Asistencias de gol | 12% | Asistencias de gol | 11% |
| xA | 11% | xA | 10% |
| Tiros a puerta dentro del área | 11% | ↻ ★ **Shots on target %** | 11% |
| Toques en área rival | 10% | Toques en área rival | 8% |
| Toques | 8% | ✕ (solo Opta) | — |
| Aéreos ganados | 8% | Aéreos ganados | 8% |
| — | | ★ **Goal %** | 12% |

## 4. Bloque "Positional stats" y radar de la ficha

Las 8 métricas que se ven en la ficha. Antes algunas salían "NO DATA" en las ligas de Wyscout.

| Posición | Antes (solo Opta) | Ahora |
|---|---|---|
| Porteras | Paradas /90, Paradas a ocasiones claras | Goles encajados, Pases precisos, Pases largos precisos (+ Goals Prevented y Save %, que ya estaban) |
| Centrales | Recuperaciones, Despejes | Entradas ganadas, Bloqueos |
| Laterales | Entradas en último tercio, Recuperaciones | Pases al último tercio, Entradas ganadas |
| Mediocentro defensivo | Recuperaciones, Tiros desde fuera del área | Entradas ganadas, Pases al último tercio |
| Mediocentro | xCA, Recuperaciones, Entradas en último tercio | Pases al último tercio, Entradas ganadas, Pases al área |
| Mediapunta | Pases clave, Pases filtrados, % de pase | Asistencias, **Goal %**, **Shots on target %** |
| Extremos | Pases al área, % regates | **Goal %**, **Shots on target %** |
| Delanteras | "Shots on target %" (eran tiros a puerta *o bloqueados*), Grandes ocasiones | **Goal %**, **Shots on target %** (de verdad) |

## 5. Perfiles tácticos

| | Antes | Ahora |
|---|---|---|
| Peso del perfil que se usaba | Del 23% al 96% según el perfil (en Wyscout, a veces menos de la mitad) | **100%** en todos los perfiles y fuentes |
| Métricas de `perfiles_v4.json` que se ignoraban sin avisar | 11 (p. ej. *successfulDefActions*, hasta el 32% del lateral defensivo; *touchesInOppBox*, por una errata) | 0 |

Sustituciones (las mismas que en las métricas clave): toques → pases precisos · recuperaciones → entradas ganadas ·
grandes ocasiones creadas → pases al área · despejes → bloqueos · envíos largos → pases largos precisos ·
acciones defensivas exitosas → duelos ganados · conversión de tiro → **Goal %** · tiros a puerta % → **Shots on target %**.

## 6. Correcciones de datos

### Wyscout (al reimportar los Excel)
| Métrica | Antes | Ahora |
|---|---|---|
| Asistencias de gol | Se guardaban como "pases clave" (en Opta, pases clave = pases a tiro sin gol) | Asistencias de gol en su sitio; pases clave = *Shot assists − Assists* |
| Goles de cabeza | Se guardaban como "remates de cabeza" (siempre ~0) | Goles de cabeza |
| Disciplina | Solo tarjetas | Faltas + tarjetas (como Opta) |
| Paradas /90 (porteras) | No existía | Tiros a puerta recibidos × % de paradas |
| Tiros a puerta /90 | No existía | Tiros × *Shots on target, %* (da Shots on target %) |
| Posición "Desconocida" en fichas vinculadas | Se quedaba desconocida | Toma la de Wyscout (sin pisar las conocidas) |

### Opta (con `--rebuild`)
| Métrica | Antes | Ahora |
|---|---|---|
| Tiros a puerta /90 | No se guardaba (solo los del área) | Se guarda (da Shots on target %) |
| Goal % y Shots on target % | No existían como métrica | Se calculan en la temporada (goles / tiros, a puerta / tiros) con un mínimo de 5 tiros |

## 7. Qué hace cada proceso

| Proceso | Qué cambia |
|---|---|
| Recálculo (ya hecho, Opta y Wyscout) | Reglas nuevas, métricas clave, perfiles, Goal %, suavizado, muestra baja. Shots on target % aún **sin dato** (su peso se reparte entre las demás) |
| Reimportar Wyscout (Administración) | Shots on target %, pases clave, faltas y paradas reales en las ligas de Wyscout |
| `--rebuild` de Opta (terminal) | Shots on target % en las ligas de Opta |

Cuando estén hechos los dos, todas las posiciones tendrán todas sus métricas clave con dato en las dos fuentes.

## 8. Lo que no cambia

- Cada liga se sigue comparando consigo misma: la jugadora media de cualquier liga está en ~64. No hay ajuste por
  nivel de liga, así que un 85 en una liga menor no equivale a un 85 en una liga top.
- Pesos de las categorías por posición (ataque / construcción / defensa) y el 80% de la nota para las métricas clave.
- Las métricas exclusivas de Opta se siguen mostrando en la ficha. Solo dejan de contar en la nota.
