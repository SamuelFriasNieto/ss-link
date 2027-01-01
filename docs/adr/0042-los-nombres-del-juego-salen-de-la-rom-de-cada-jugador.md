# 0042. Los nombres del juego salen de la ROM de cada jugador

- Fecha: 2026-12-14

## Contexto

La tarjeta de un Pokémon enseña sus movimientos (ADR 0041), su habilidad y su objeto con las listas de la app (`moves-es.json`, `abilities-es.json`, `items-es.json`), que son las de los juegos actuales. SoulSilver español dice otra cosa en 70 movimientos, 14 habilidades y 130 objetos (más 22 huecos sin uso que la app no nombra): nombres distintos («Síntesis» y no «Fotosíntesis») y abreviaturas del juego, que solo deja 12 letras. Quien juega en inglés ve los nombres en español.

## Decisión

- Capacidad nueva `GAME_TEXT` (`pokemon.game-text`) en la familia: `names(kind)` da los nombres de movimientos, habilidades u objetos tal como los escribe la ROM, o null. La ofrece cada motor.
- La familia sabe leer los archivos de mensajes de la 4.ª generación (`gen4/msg.ts`); el motor de la 4.ª generación sabe dónde están, por programa (`textFiles` y `archives` en su `game.json`; iguales en todas las versiones comprobadas: HeartGold EU, SoulSilver ES y Platino ES y EN; Diamante, solo ES; Perla, solo EN).
- Los nombres llegan a la interfaz por el canal de cada funcionalidad, como los iconos (ADR 0035): la interfaz los pide una vez (`useGameNames`) y la lógica los contesta (`serveNames`).
- Además de contestar la petición, la lógica de cada funcionalidad **manda los nombres al activarse**, para que un cambio de ROM los renueve. En la ventana hay **un almacén por ventana**, compartido por todos los paneles, que acepta respuestas no pedidas y se pide solo al montarse.
- **La generación de la ROM** (`generation` en `GAME_TEXT` y en el mensaje de los nombres; sin ella, la 4.ª). La 5.ª numera igual que la 4.ª salvo unos pocos objetos, que son otra cosa en cada una (`itemDiffers`); la 3.ª y la 6.ª numeran los objetos a su manera. El de un Pokémon de la otra generación (un amigo que juega a ella) sale con el nombre de la app, no con el de tu ROM; lo demás, con el de tu ROM. Si una de las dos es la 3.ª o la 6.ª, se usa siempre la tabla de la generación del Pokémon. Un objeto sin Pokémon (los salvajes, los del mapa) es del juego de la ROM.
- **En la 6.ª generación la ROM trae todos los idiomas**, y el que toca es el de la partida, que el juego no pone en memoria hasta cargarla. `names` espera a saberlo: puede tardar lo que el jugador esté en el título, así que nadie debe esperarlo para seguir. `place` no espera: hasta entonces da null, y la posición tampoco se sabe. El formato de los textos es casi el de la 5.ª (`gen6/msg.ts`).
- La 5.ª generación lleva otro formato de textos (`gen5/msg.ts`) y el sitio de cada mapa en un archivo de la ROM, no en el código. Los números de archivo están comprobados solo en Blanco y Negro de España, y se usan también en los demás idiomas. El motor comprueba cuántos textos tiene cada lista, que descarta casi cualquier otro archivo, pero no todos: las descripciones tienen los mismos que los nombres.
- En la 3.ª no hay archivos: son tablas seguidas, y cada versión las tiene en otra dirección. Se llega a ellas por los punteros del propio juego: los de una cabecera que lleva la ROM o, si no están ahí, los del código que las usa, cuyo sitio es un dato de la versión. Escribir las direcciones en los datos se descartó: serían más, y no valdrían para una ROM modificada que las mueva. Los iconos (ADR 0035) y los movimientos por nivel (ADR 0066) se encuentran igual.
- Respaldo: mientras no llegan, o si falta uno, las listas de la app, que están en español y en francés (en inglés y en portugués salen las españolas); si tampoco, el número, salvo en los objetos: un objeto desconocido no se enseña.
- Las especies salen siempre de la lista de la app: en español, en inglés y en portugués se llaman igual, y en francés no.
- Los equipos de los amigos se ven con los nombres de tu ROM: por la sala solo viajan números. El formato de red no cambia.
- **Los sitios** (#135): `place(mapId)`, opcional en `GAME_TEXT`, da el nombre del sitio (ciudad, ruta o edificio) de un mapa de `POSITION`. En HG/SS, Platino y Diamante el sitio de cada mapa está en la tabla de cabeceras de mapa del código principal (`openArm9`, de la familia de sistema), que se encuentra por la huella de la función del juego que la lee (la de Diamante está compilada de otra manera y es otra huella), y su nombre en un archivo del mismo paquete de textos (`textFiles.place`).
- **El sitio de un amigo se ve en el idioma de su juego, no del tuyo.** Al revés que los equipos, cada app manda por la sala el nombre de su sitio ya escrito (`place`, opcional, en el estado del panel de amigos): «Route 31» si juega en inglés. Una app anterior no lo manda y no se ve; la que lo recibe sin conocerlo lo ignora.

## Alternativas consideradas

- **El sitio del amigo con tu ROM, desde el número de mapa que ya viaja:** sin cambiar lo que viaja, pero en tu idioma, y solo si los dos jugáis al mismo juego: los números de mapa son de cada juego.

- **Corregir las listas de la app con los nombres de SoulSilver español:** siempre en español, aunque la ROM sea inglesa, y otro juego traería otros nombres.
- **Corregir a mano solo los nombres distintos, sin abreviar:** más legible, pero no es lo que dice el juego.

## Consecuencias

- Cada motor que quiera nombres propios ofrece `GAME_TEXT`; otra generación trae su propio lector de textos.
- Los números de archivo son constantes del motor mientras sean iguales en todas sus versiones.
- Las listas de la app se quedan como respaldo, y para lo que no tiene ROM delante (el código de los combates en pareja las sigue usando).
