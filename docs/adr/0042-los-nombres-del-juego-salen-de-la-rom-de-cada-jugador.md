# 0042. Los nombres del juego salen de la ROM de cada jugador

- Estado: Propuesto
- Fecha: 2026-12-14

## Contexto

La tarjeta de un Pokémon enseña sus movimientos (ADR 0041), su habilidad y su objeto con las listas de la app (`moves-es.json`, `abilities-es.json`, `items-es.json`), que son las de los juegos actuales. SoulSilver español dice otra cosa en 70 movimientos, 14 habilidades y 130 objetos (más 22 huecos sin uso que la app no nombra): nombres distintos («Síntesis» y no «Fotosíntesis») y abreviaturas del juego, que solo deja 12 letras. Quien juega en inglés ve los nombres en español.

## Decisión

- Capacidad nueva `GAME_TEXT` (`pokemon.game-text`) en la familia: `names(kind)` da los nombres de movimientos, habilidades u objetos tal como los escribe la ROM, o null. La ofrece cada motor.
- La familia sabe leer los archivos de mensajes de la 4.ª generación (`gen4/msg.ts`); el motor de HG/SS sabe dónde están (`a/0/2/7`: 750, 720 y 222, iguales en HeartGold EU y SoulSilver ES).
- Los nombres llegan a la interfaz por el canal de cada funcionalidad, como los iconos (ADR 0035): la interfaz los pide una vez (`useGameNames`) y la lógica los contesta (`serveNames`).
- Además de contestar la petición, la lógica de cada funcionalidad **manda los nombres al activarse**, para que un cambio de ROM los renueve. En la ventana hay **un almacén por ventana**, compartido por todos los paneles, que acepta respuestas no pedidas y se pide solo al montarse.
- Respaldo: mientras no llegan, o si falta uno, las listas de la app; si tampoco, el número, salvo en los objetos: un objeto desconocido no se enseña.
- Los equipos de los amigos se ven con los nombres de tu ROM: por la sala solo viajan números. El formato de red no cambia.

## Alternativas consideradas

- **Corregir las listas de la app con los nombres de SoulSilver español:** siempre en español, aunque la ROM sea inglesa, y otro juego traería otros nombres.
- **Corregir a mano solo los nombres distintos, sin abreviar:** más legible, pero no es lo que dice el juego.

## Consecuencias

- Cada motor que quiera nombres propios ofrece `GAME_TEXT`; otra generación trae su propio lector de textos.
- Los números de archivo son constantes del motor mientras sean iguales en todas sus versiones.
- Las listas de la app se quedan como respaldo, y para lo que no tiene ROM delante (el código de los combates en pareja las sigue usando).
- Los números de objeto cambian entre generaciones: juntar generaciones en una sala (hoy imposible, ADR 0013) necesitará su propio diseño.
