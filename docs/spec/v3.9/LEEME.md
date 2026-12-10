# Sponda · actualización v3.9 — resumen en español

Este paquete solo trae cambios sobre pantallas que ya existen. Además incluye los cambios del 11 Builder de la v3.8, que todavía no estaban aplicados. No se rehace nada: Claude Code primero revisa el código y propone un plan, y no toca nada hasta que des el OK.

**Contenido:**
- `PROMPT.md`: el texto que hay que pegar en Claude Code.
- `SPEC_V39.md`: la especificación completa, en inglés.
- `mockups/`: 13a–13h (lo nuevo) y 9c–9f (11 Builder).
- `mockups-html/`:
  - En `v39.html` solo valen estas vistas: `#dbB`, `#dbB2`, `#club`, `#lab`, `#question4`, `#add`, `#radar4` y `#cmp`.
  - `mono.js.txt` es en realidad `mono.js`; quítale el `.txt` para abrir los HTML.

**Qué cambia:**
1. **Dos notas:**
   - **League:** la de siempre, la posición dentro de su liga.
   - **World:** la misma nota, pero teniendo en cuenta el nivel de la liga. Coeficientes de partida por tier: T1 1.00 … T7 0.48.
   - Interruptor League | World | Both, por defecto en League.
   - Además: la n.º 1 de la liga sale con 100, y como referencia se muestra la mediana en lugar de la media.
2. **Player Database:**
   - Los filtros pasan a una barra arriba y el listado ocupa toda la pantalla.
   - Se mantiene el selector de posiciones sobre el campo.
   - Filtros nuevos: Level (L1–L5), Nationality y Contract.
   - Escudos más grandes, con la liga y su nivel debajo.
3. **Plantilla del club:** la misma fila y la misma información que Player Database, con fotos en blanco y negro y la columna Club.
4. **The Lab:**
   - Los presets de Explore pasan a ser los roles (Classic 10, Second striker…), que se pueden quitar y añadir.
   - Rankings gana una columna de posición.
   - Los atajos de Insights se pueden editar, duplicar, ocultar, reordenar y borrar.
5. **Ask a question:** sustituye a "Build your own question", en el mismo panel de abajo de Insights.
   - Se escribe con palabras normales, y el sistema sugiere palabras clave mientras escribes.
   - Lo entendido se convierte en desplegables editables, y debajo está la lista de palabras clave.
   - Guarda un histórico de preguntas para repetir la última o cualquier otra.
6. **Compare:**
   - Ventana para añadir jugadora con filtros, en el estilo actual.
   - Plantillas de métricas por posición.
   - Radar con todas las líneas iguales y la foto de cada jugadora en su línea; al pulsarla se resalta.
   - Side by side sustituye a Pizza, y las barras llevan foto y apellido.
7. **11 Builder (pendiente de la v3.8):**
   - Ajustes de visualización separados para Nº1 y Top 10.
   - Nombres más grandes y etiquetas de posición en negro.
   - Sin líneas de color.
   - Panel lateral que se puede ocultar.
   - Se mantiene todo lo que haya añadido el desarrollador.
