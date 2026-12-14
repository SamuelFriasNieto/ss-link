# Experiencia para el resto del equipo

- Fecha: 2026-12-14
- Estado: aprobado
- Issue: #36

## Qué se quiere

Un desplegable en **Ajustes → Juego** con qué parte de la experiencia ganan los Pokémon que no combaten: apagado, 50, 60, 70, 80, 90 o 100 %. Así se entrena a uno y sube todo el equipo. Vale también en los combates en pareja, y cada jugador elige el suyo.

## Cómo lo hace LinkCable (referencia)

- El mismo desplegable («EXP for the rest of the party»), apagado de fábrica, guardado en el navegador. No viaja por la red.
- Cambia tres puntos del código de combate del juego, buscados por su huella: quién cobra, cuánto, y que el objeto Repartir Experiencia no cuente (quitaría la mitad a los que combaten). El juego hace lo demás: mensajes, niveles, movimientos y evoluciones.
- Los puntos de esfuerzo del banquillo van enteros. Los combates por conexión y cooperativos se quedan como están.
- Fuentes: novedades del 25 y el 30 de noviembre de 2026, `sala.html` y `play-D0v-xd_U.js` bajados el 14 de diciembre de 2026, y `battle_command.c` de pret/pokeheartgold (`BtlCmd_CalcExpGain` y `Task_GetExp`).

## Reglas

| | Combate normal | Combate en pareja |
|---|---|---|
| Quién cobra el porcentaje | Los del equipo que no se enfrentaron a ese rival | Lo mismo, también los que se quedan fuera del combate (solo luchan tres) |
| Cuándo | Con cada rival debilitado, con el mensaje del juego | Al acabar el combate, como el resto de la experiencia en pareja |
| Niveles, movimientos y evoluciones | Los hace el juego | Para los seis |

- El porcentaje es de lo que gana **cada uno** de los que combatieron: si un rival da 600 y lucharon dos, cada uno gana 300 y, al 50 %, cada uno del banquillo gana 150. Encima van los extras del juego (entrenador, Huevo Suerte, Pokémon de otro entrenador).
- Si todos los que lucharon caen a la vez que el rival (Explosión, Mismo Destino), el porcentaje es del total que daba ese rival: es lo que hace el juego.
- Debilitados, huevos y nivel 100 no ganan nada.
- Los puntos de esfuerzo van enteros.
- Con la opción encendida, llevar Repartir Experiencia no hace nada más. Apagada, el juego es exactamente el de siempre.
- Se puede cambiar en mitad de un combate: cuenta desde el siguiente rival debilitado.

## Cómo se hace

### Alternativas

1. **Cambiar el reparto dentro del juego (elegida).** El juego sigue haciendo niveles, mensajes y evoluciones, y da igual la velocidad.
2. **Cambiar los números desde la app en cada fotograma.** No toca código, pero con el juego acelerado el motor solo oye uno de cada tantos fotogramas (ADR 0021) y se saltaría repartos.
3. **Sumar la experiencia al volver al mapa.** Habría que rehacer fuera del juego los niveles, los movimientos y las evoluciones.

### Combate normal

- **Dónde:** el código del combate es un trozo que el juego carga con cada uno (el 12). Sus tres puntos se localizan al cargar la ROM, leyendo ese trozo del archivo y buscando las huellas. Si falta alguna, la opción no está disponible en esa versión y no se toca nada.
- **Qué se pone:** un bloque pequeño en la memoria que el juego declara libre, delante del de los combates en pareja, con el código y dos datos: qué huecos del equipo pueden cobrar y qué parte. Cada punto salta a él.
- **Apagar es poner los dos datos a cero:** con ellos a cero, el código hace lo mismo que el original. Cambiar la opción no cambia código, y un estado guardado con él puesto obedece a la opción de ahora.
- **Cuándo:** en cada fotograma se miran los tres puntos. Recién cargado el combate, se escriben sin pausa con `write`: comprobado con el juego real, también cuando ese código ya se había ejecutado en un combate anterior, porque al cargarlo de nuevo el emulador tira su traducción. Si el combate ya estaba en marcha (la opción se enciende a mitad), con `writeCode` (unos 55 ms, una vez).

### Combate en pareja

El reparto ya es nuestro (`gains.ts` y `settle`, ADR 0038). Se amplía de tres a seis:

- `Gains` conoce también a los que se quedan fuera, y aplica el porcentaje y las reglas de arriba.
- Mueve de sitio los datos del bloque en la memoria del juego. Un estado guardado con una versión anterior trae el código de antes: el bloque lleva ahora una huella de su código, y si no es la de esta versión se cambia.
- Al repartir, los que se quedaron fuera y han ganado algo se ponen detrás de los que lucharon, en el equipo con el que el juego mira las evoluciones. Al cerrar, cada uno vuelve a su hueco por su PID, como ya se hace.

### Interfaz

- Funcionalidad nueva `exp-share`. La app pone su interfaz en la pestaña Juego, que estaba vacía.
- La lógica guarda el porcentaje con el puerto `Storage`: Ajustes solo está montada cuando se abre, y el motor tiene que saberlo desde el principio.
- Sin juego cargado, la pestaña pide cargar uno. Si la versión no lo permite, dice por qué.

## Fuera de esta entrega

- El tope de nivel.
- Enseñar cuánta experiencia se ha ganado en pareja (issue #35).
- Juntar los mensajes del banquillo en uno solo: en los combates normales sale uno por Pokémon.

## Pruebas

- Cada regla, con memoria de mentira y el intérprete de Thumb.
- Con el juego real (`tools/duo-battle`, casos `reparto` y `reparto-pareja`): apagado y encendido, dos combates seguidos, encender a mitad, un estado guardado, y en pareja con uno del banquillo que sube de nivel.
