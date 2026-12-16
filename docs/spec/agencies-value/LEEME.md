# Sponda · Agencias, valor de mercado, Bargain y filtros: resumen en español

**Qué hay en el paquete:**
- `PROMPT.md`: el texto que hay que pegar en Claude Code. Primero revisa el código y propone un plan, y no toca nada hasta que des el OK.
- `SPEC_AGENCIES_VALUE.md`: la especificación completa, en inglés.
- `mockups/`: 15a a 15h, en PNG.
- `mockups-html/`: el HTML clicable. Gmail no deja enviar archivos `.js`, así que `mono.js` viene como `mono.js.txt`: quítale el `.txt` antes de abrir los HTML.

**Qué cambia:**
1. **Agencias y agentes.**
   - En la ficha de la jugadora solo se añade una línea debajo del contrato, con agencia, agente, ☎ ✉ y el valor. El resto de la ficha no cambia.
   - Al pulsarla se abre una ventanita: escribes, eliges una agencia que ya existe o la creas ahí mismo. La casilla "Independent agent" es para cuando el agente es la agencia.
   - Los teléfonos llevan prefijo con bandera.
   - Agencies se abre desde un botón en Player Database (que sigue llamándose así). No hay sección nueva en el menú.
   - Cada agencia tiene su ficha: contacto, agentes, portafolios en PDF y sus jugadoras.
2. **Valor de mercado para todas.**
   - Si Soccerdonna tiene valor, se usa (`SD`). Si no, Sponda lo estima comparándola con las 10 jugadoras más parecidas que sí tienen valor (`EST`), y da un rango.
   - "Sin valor" deja de guardarse como 0.
   - Ya no se usa el símbolo `~`, porque parecía un menos.
3. **Valor por rendimiento y BARGAIN (ganga).**
   - El valor por rendimiento es lo que suelen valer las jugadoras que rinden como ella.
   - Si vale al menos 1,5 veces su valor de mercado, tiene nota de liga de 72 o más y ha jugado al menos 350′ y el 40 % de los minutos de su equipo, aparece `BARGAIN`.
   - Siempre lleva la explicación, por ejemplo: "rinde como jugadoras de €520k, pero vale €180k (2,9× menos)".
   - Hay filtro "Bargains only" y acceso directo en Insights.
4. **Filtro de ligas.**
   - Estilo Mono, con selección rápida por nivel (L1–L5), por proveedor (Opta/Wyscout), copas y recientes.
   - Pestañas por región y lista compacta por países.
5. **Filtro de clubes.**
   - Mismas tarjetas, pero en grises y sin azul.
   - Por defecto solo muestra los clubes de las ligas elegidas, con índice A–Z.

**Al terminar, el desarrollador debe decirte:**
- cuántas jugadoras tienen valor SD y cuántas EST;
- cuánto se equivoca la estimación (backtest);
- las 10 mayores gangas de Liga F y de Brasileirão.
