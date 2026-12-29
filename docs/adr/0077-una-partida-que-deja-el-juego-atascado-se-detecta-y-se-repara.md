# 0077. Una partida que deja el juego atascado se detecta y se repara

- Fecha: 2026-12-27

## Contexto

Pokémon X e Y 1.0 tienen un fallo de fábrica: si se guarda en algunos puntos de las calles de Ciudad Luminalia, al continuar el juego se queda atascado casi siempre. Nintendo lo arregló en la actualización 1.1, que ss-link no usa. Pasa también en nuestro emulador (#445): en las ROMs europeas, junto a la unión de dos calles, la misma partida se atascó en 15 de 17 arranques.

Quien juega solo ve que su partida ya no abre. Pero está entera: lo único malo es el sitio desde el que se sigue. El `.sav.bak` no es una solución, porque es de una sesión anterior.

## Decisión

El núcleo define la capacidad opcional **`SAVE_REPAIR`**: `about` (qué ha pasado, para el jugador), `stuck()` (si el juego se ha atascado al cargar) y `repair(save)` (una copia de la partida que sí se puede continuar, o null si no sabe). Está en el núcleo, y no en una familia, porque quien la usa es la app, que no sabe de juegos.

- **Se detecta por lo que pasa, no por dónde se guardó.** El motor de la 6.ª generación da el juego por atascado si, recién cargada la partida, está en una calle de Luminalia con el jugador sin sitio (la casilla 0,0) unos 10 s seguidos. Una carga normal tarda uno o dos.
- **La app pregunta.** Sin que el jugador lo pida no se toca la partida. Si dice que no, puede cargar un estado o volver a abrir el juego, que a veces entra.
- **Al reparar, el juego se para, el original se copia en `<partida>.sav.reparada.bak`** (solo la última), se escribe la partida nueva y se vuelve a abrir el juego. Va aparte de `.sav.bak` para no pisar esa copia.
- **La partida sigue dentro de un edificio de la misma calle**, a dos pasos de la puerta. Así nadie llega a una parte de la ciudad que la historia aún tiene cerrada. Solo cambian el sitio del jugador, los personajes que había en el mapa y sus sumas de comprobación.
- **Ante la duda, no se repara**: el tamaño, la tabla de bloques, las dos sumas y el mapa tienen que ser los esperados.

## Alternativas consideradas

- **Evitar el fallo parcheando el juego**, como la 1.1: habría que encontrar su causa, y no arregla las partidas ya guardadas.
- **Avisar al llegar a esas calles**: molesta siempre por algo que pasa en pocos puntos, y no ayuda a quien ya ha guardado.
- **Mover al jugador unas casillas en la misma calle**: allí va sobre raíles, y cambiar solo el mapa y la posición no bastó para que cargara.
- **Reparar sin preguntar**, o al abrir cualquier partida guardada en una calle: cambiaría partidas que cargan bien.
- **Llevar a todos al mismo edificio**: hay calles cerradas según la historia.

## Consecuencias

- Es lo único que cambia una partida desde fuera del juego sin pasar por él. Cualquier otra reparación usa esta capacidad: pregunta y copia antes.
- Dentro del edificio no hay nadie hasta que se sale y se vuelve a entrar.
- No están comprobados todos los puntos de la ciudad. Como se mira el atasco y no el sitio, uno nuevo en esas calles también se detecta.
- Los estados guardados no cambian: cargar uno de antes de reparar vuelve a la calle, y ahí el juego va bien.
