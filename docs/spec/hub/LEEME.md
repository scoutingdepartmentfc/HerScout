# Sponda · THE HUB — resumen en español

**Qué es:** la nueva página de inicio. Al entrar, ves en una sola pantalla lo importante del día. Todas las tarjetas se pueden pulsar: **⤢** la expande ahí mismo y **→** te lleva a su sección.

**Qué hay en el paquete:**
- `PROMPT.md`: el texto que hay que pegar en Claude Code. Primero revisa el código y propone un plan, y no toca nada hasta que des el OK.
- `SPEC_HUB.md`: la especificación completa, en inglés.
- `SOURCES.md`: la lista inicial de medios de noticias y canales de YouTube por liga.
- `mockups/`: 12a principal · 12b noticias expandidas · 12c resúmenes expandidos · 12d asignar scout · 12e personalizar.
- `mockups-html/`: el HTML clicable. Gmail no deja enviar archivos `.js`, así que `mono.js` viene como `mono.js.txt`: quítale el `.txt` antes de abrir `hub.html`.

**Qué tiene el Hub:**
1. **Morning brief:** cada mañana a las 7:30, hasta 4 frases con lo importante desde ayer. El audio "Listen" queda para más adelante.
2. **Ticker de forma:** franja que se desliza con las jugadoras que más suben o bajan en las últimas 3 jornadas. El color solo va en la nota; las flechas van en blanco y gris.
3. **Must-watch today:** los partidos de hoy ordenados por cuántas objetivos juegan y el nivel del partido. Se asigna un scout en modo **Video** o **Live**, y él lo recibe en su agenda.
4. **News:** las noticias en **inglés y en español se muestran tal cual**. Para los medios españoles (Liga F, Relevo, Marca, AS…) se usa su versión en español, no la inglesa. Lo que llega en otros idiomas (alemán de Soccerdonna, francés, sueco…) se traduce automáticamente al inglés. El panel "Languages" permite añadir más idiomas que no se traducen. Se filtra por **ligas**, **equipos** y tema. Nunca se copia el artículo entero: título, resumen corto y enlace a la fuente.
5. **Highlights:** resúmenes de YouTube. Cada liga tiene **varios canales en orden de preferencia**; por ejemplo, Liga F primero y DAZN después. Si el mismo partido sale en dos canales, solo se muestra uno. Se filtra por ligas y equipos. No se marcan jugadoras en los vídeos.
6. **Contratos, informes nuevos, clasificaciones, equipo de la semana, Sponda spotted, actividad de watchlists y moves.**
7. **Customise:** cada usuario ordena, cambia de tamaño u oculta sus tarjetas.

**Fuentes y canales:** `SOURCES.md` deja una lista inicial lista para cargar. Algunas direcciones exactas (marcadas con 🔎) hay que comprobarlas una vez antes de cargarlas. Después, añadir un medio o un canal es pegar el enlace en la app.

**Al terminar, el desarrollador debe decirte:**
- qué fuentes y canales se han cargado y cuáles han fallado;
- qué servicio de traducción usa y cuánto cuesta al mes.
