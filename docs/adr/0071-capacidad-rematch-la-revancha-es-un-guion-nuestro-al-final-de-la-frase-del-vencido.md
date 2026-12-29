# 0071. Capacidad REMATCH: la revancha es un guion nuestro al final de la frase del vencido

- Fecha: 2026-12-26

## Contexto

Queremos volver a combatir contra entrenadores y líderes ya vencidos (#395). El juego solo mira la marca de vencido, y a quien la tiene le hace decir una frase. Lo directo sería cambiar código del juego en marcha, pero el núcleo no lo admite para código ya ejecutado. La investigación (#396) comprobó otra vía en la 4.ª y la 5.ª generación.

## Decisión

**Capacidad `REMATCH`**, sin respaldo de familia: `update(on)` en cada fotograma, que dice quién espera respuesta (`RematchAsk`: su entrenador y si es líder), y `answer(yes)`. Quien la usa no sabe cómo se hace esperar al personaje. La ofrecen los motores de la 4.ª y la 5.ª generación, cada uno con las órdenes de sus guiones; el montador de guiones (`ScriptOrders`) es de la familia.

**El motor desvía el guion, y solo escribe datos.** La frase de un vencido acaba siempre igual: esperar botón, cerrar la ventana, soltar a todos y fin. Al llegar ahí, el motor lleva el puntero del intérprete a un guion nuestro, en la memoria libre, hecho con órdenes del propio juego.

- **Pregunta esperando:** da vueltas hasta que la app escribe la respuesta en una variable especial, que no va a la partida. Si la app deja de atender un segundo de juego, vuelve al guion original: un estado cargado sin la app no se queda parado.
- **Sí:** la presentación de siempre (los líderes, sin ella), la orden de combate y, al ganar, el final original. Perder es la derrota normal. **No se pasa por lo que el guion hace al vencer**, así que no se repiten ni la medalla ni la MT.
- **No:** el final original.
- **La marca de vencido no se toca.** Se mira al empezar a hablar: tras la primera victoria la frase es la misma, y ahí no se pregunta. En un líder se mira la medalla, como hace su guion.
- **Solo con ese final exacto** (en Blanco y Negro, volver al guion común o, en un líder, llegar al fin tras algún salto). Si detrás hay otra cosa, la conversación sigue y no se pregunta.
- **Los líderes son datos** de cada programa: mapa, guion, entrenador y medalla. El que no esté no pregunta. De los tres del primer gimnasio de Blanco y Negro solo pregunta el que te retó: los otros dos hablan como vencidos, pero no los has vencido.

**El combate es uno corriente** para el resto de la app: se ofrece a la pareja e iguala niveles sin nada nuevo, y no hay formato de red.

**Los diálogos de las funcionalidades se contestan también con el mando.** `Dialog` pasa a la interfaz de la familia y, mientras hay uno, los botones son para él (`dialog-pad.ts`, en la app). No contesta hasta que pasan 400 ms sin pulsar nada nuevo: lo que se pulsa al salir iba para el juego, y machacando un botón no se acepta nada.

## Alternativas consideradas

- **Quitar la marca de vencido y dejar que rete.** La historia en pareja la repondría (ADR 0030 y 0033), si se guarda o se cierra a medias queda en la partida, y un líder volvería a dar su premio.
- **Cambiar el código del juego**: `Memory.write` no vale para código ya ejecutado.
- **Lanzar el combate llamando a su función** con `GameCaller`: habría que rehacer la presentación, la derrota y la vuelta al mapa, que el guion ya hace.
- **Preguntar con el «sí o no» del propio juego:** los textos son de la ROM y no hay ninguno que lo diga.

## Consecuencias

- El entrenador lleva su equipo de siempre. Los equipos de revancha del teléfono y del Buscapelea siguen yendo por donde el juego los pone. El rival y el Alto Mando quedan fuera.
- La experiencia y el dinero se pueden repetir sin límite: por eso está apagado de fábrica.
- Un bloque más en la memoria libre, de 256 bytes, debajo del de hablar con los amigos; en Blanco y Negro, de 320, debajo del de los combates en pareja.
- Lo comprueba `tools/rematch`, con todos los líderes de HeartGold, Platino y Diamante, y los de Blanco y Negro.
