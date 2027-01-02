# 0071. Capacidad REMATCH: la revancha es un guion nuestro al final de la frase del vencido

- Fecha: 2026-12-26

## Contexto

Queremos volver a combatir contra entrenadores y líderes ya vencidos (#395). El juego solo mira la marca de vencido, y a quien la tiene le hace decir una frase. Lo directo sería cambiar código del juego en marcha, pero el núcleo no lo admite para código ya ejecutado. La investigación (#396) comprobó otra vía en la 4.ª y la 5.ª generación.

## Decisión

**Capacidad `REMATCH`**, sin respaldo de familia: `update(on)` en cada fotograma, que dice quién espera respuesta (`RematchAsk`: su entrenador y si es líder), y `answer(yes)`. Quien la usa no sabe cómo se hace esperar al personaje. En DS y en Esmeralda la ofrecen los motores de la 3.ª, la 4.ª y la 5.ª generación, cada uno con las órdenes de sus guiones; el montador de guiones de la 4.ª y la 5.ª (`ScriptOrders`) es de la familia. En X e Y se hace de otra manera, abajo.

**En DS y en Esmeralda, el motor desvía el guion, y solo escribe datos.** La frase de un vencido acaba siempre igual: esperar botón, cerrar la ventana, soltar a todos y fin. Al llegar ahí, el motor lleva el puntero del intérprete a un guion nuestro, en la memoria libre, hecho con órdenes del propio juego.

- **Pregunta esperando:** da vueltas hasta que la app escribe la respuesta en una variable especial, que no va a la partida. Si la app deja de atender un segundo de juego, vuelve al guion original: un estado cargado sin la app no se queda parado.
- **Sí:** la presentación de siempre (los líderes, sin ella), la orden de combate y, al ganar, el final original. Perder es la derrota normal. **No se pasa por lo que el guion hace al vencer**, así que no se repiten ni la medalla ni la MT.
- **No:** el final original.
- **La marca de vencido no se toca.** Se mira al empezar a hablar: tras la primera victoria la frase es la misma, y ahí no se pregunta. En un líder se mira la medalla, como hace su guion.
- **Solo con ese final exacto** (en Blanco y Negro, volver al guion común o, en un líder, llegar al fin tras algún salto). Si detrás hay otra cosa, la conversación sigue y no se pregunta.
- **Los líderes son datos** de cada programa: mapa, guion, entrenador y medalla. El que no esté no pregunta. De los tres del primer gimnasio de Blanco y Negro solo pregunta el que te retó: los otros dos hablan como vencidos, pero no los has vencido.

**En Esmeralda** (#490) no hacen falta tablas: cada entrenador lleva en su guion la orden de combate, con su número y sus frases, y el motor la lee del personaje que se tiene delante. Solo Norman la tiene más adentro. Como el juego vuelve solo del «esperar botón», se desvía también el modo del intérprete. Y el combate es el de «sin frase de antes», que al ganar sigue detrás de la orden y no pasa por lo que el guion hace al vencer.

**Las revanchas del PokéNav van antes, y no se tocan.** Con una pendiente, el guion del juego lanza la suya, con el equipo que toque, y no llega a la despedida: la app no pregunta. Sin ninguna, pregunta, y se combate con el equipo de la primera vez. Así no se adelanta ni se gasta ninguna de las del juego, que no cambian en la partida.

**En X e Y, un evento nuestro va detrás del guion.** Los guiones son de otro tipo (Pawn, con las celdas comprimidas), pero cada uno corre dentro de un evento, y al acabar un evento el juego pasa al que lo abrió. Mientras el vencido habla, el motor se pone como quien abrió el del guion: es un evento con código nuestro, en memoria propia (ADR 0074), que espera la respuesta igual que en DS y, si es que sí, crea el combate con la función que usan los guiones. No hay hueco en el que el jugador se mueva, y no se escribe en el guion. El combate vuelve solo al mapa o, al perder, al Centro Pokémon. Lo demás vale igual: la marca o la medalla se miran al empezar a hablar, no se repite nada de lo que el guion hace al vencer, y los líderes son datos. No hay la frase ni la música de antes de combatir.

**En Rubí Omega y Zafiro Alfa, igual que en X e Y** (#616), con los ocho líderes, que solo tienen un equipo. Aquí también van antes las revanchas del PokéNav, pero no se ve de antemano si hay una: nuestro evento ya está puesto detrás cuando el guion la lanza. Un combate a mitad de la conversación lo da por contestado, y no se pregunta.

**El combate es uno corriente** para el resto de la app: se ofrece a la pareja e iguala niveles sin nada nuevo, y no hay formato de red.

**Los diálogos de las funcionalidades se contestan también con el mando.** `Dialog` pasa a la interfaz de la familia y, mientras hay uno, los botones son para él (`dialog-pad.ts`, en la app). No contesta hasta que pasan 400 ms sin pulsar nada nuevo: lo que se pulsa al salir iba para el juego, y machacando un botón no se acepta nada.

## Alternativas consideradas

- **Quitar la marca de vencido y dejar que rete.** La historia en pareja la repondría (ADR 0030 y 0033), si se guarda o se cierra a medias queda en la partida, y un líder volvería a dar su premio.
- **Cambiar el código del juego**: `Memory.write` no vale para código ya ejecutado.
- **Lanzar el combate llamando a su función** con `GameCaller`, en DS y en Esmeralda: habría que rehacer la presentación, la derrota y la vuelta al mapa, que el guion ya hace. En X e Y las dos últimas las hace el propio combate.
- **En X e Y, esperar a que el guion acabe y entonces parar al jugador**, como al hablar con un amigo: con el juego acelerado, la app no ve todos los fotogramas y el jugador ya se ha movido.
- **En Esmeralda, lanzar la siguiente revancha del PokéNav:** gastaría las que el juego va dando, solo la tienen unos sesenta entrenadores, y las de los líderes son de después de la Liga y de dos contra dos.
- **Preguntar con el «sí o no» del propio juego:** los textos son de la ROM y no hay ninguno que lo diga.

## Consecuencias

- El entrenador lleva su equipo de siempre. Los equipos de revancha del teléfono y del Buscapelea siguen yendo por donde el juego los pone. El rival y el Alto Mando quedan fuera, y en Rubí Omega y Zafiro Alfa también Blasco, aunque su guion del Área de Combate sea de los corrientes.
- La experiencia y el dinero se pueden repetir sin límite: por eso está apagado de fábrica.
- Un bloque más en la memoria libre, de 256 bytes, debajo del de hablar con los amigos; en Blanco y Negro, de 320, debajo del de los combates en pareja. En Esmeralda, de 160, en lo alto de la memoria, detrás del buzón de los amigos.
- En X e Y, una página más de memoria propia, en `0x0F200000`.
- Lo comprueba `tools/rematch`, con todos los líderes de HeartGold, Platino y Diamante, los de Blanco y Negro, los de Esmeralda (España e inglés) y los de Rubí Omega.
