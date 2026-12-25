# Cómo se juega

Cada cosa que hace la app, con detalle. Para instalarla, mira el [README](../README.md#instalar).

Pulsa **Abrir archivo .nds** y elige tu ROM. La próxima vez, la portada enseña dónde guardaste y tu equipo: **Seguir jugando** continúa desde ahí, **Cambiar de ROM** elige otro archivo del mismo juego, y las carátulas de abajo son los demás juegos. Arriba a la derecha se crea una sala o se entra con un código. La app solo carga ROMs elegidas así (o con `--rom`): la ventana no puede pedir abrir otra ruta.

Los controles de fábrica. Se cambian en **Ajustes → Controles** (teclado y mando):

| Botón DS | Teclado | Mando (Xbox / PlayStation) |
|---|---|---|
| Cruceta | Flechas | Cruceta o stick izquierdo |
| A | X | Derecha (B / ○) |
| B | Z | Abajo (A / ✕) |
| X | S | Arriba (Y / △) |
| Y | A | Izquierda (X / □) |
| L / R | Q / W | LB / RB |
| Start | Enter | Start |
| Select | Shift derecho | Back |
| Pantalla táctil | Ratón sobre la pantalla de abajo | — |
| Emotes (!, ?, ♥, sonrisa, ✖, ✔, …, Zzz) | 1 a 8 | Stick derecho: arriba es !, y siguen en el sentido de las agujas del reloj |

Vale cualquier mando que reconozca Windows. Si no aparece, pulsa un botón con la ventana de la app delante.

## Los iconos y las opciones

Encima de la columna hay cinco iconos: volver a los juegos, estados, sonido, pantalla completa y **Opciones**, que lleva lo demás. Si la velocidad no es 1× o has dejado fija la hora, se lee junto al icono de Opciones.

| Control | Qué hace | Atajo |
|---|---|---|
| Estados | Guarda el juego tal como está en uno de 4 huecos, y vuelve a él cuando quieras. **Deshacer carga** vuelve a donde estabas antes de la última carga | `F1`–`F4` cargan el hueco 1–4; con `Shift` izquierdo, guardan en él |
| Velocidad | De 0,5× a 5×. Se mantiene mientras tu PC llegue; si no, baja poco a poco a la mayor que aguanta, lo dice junto al icono de Opciones y vuelve a subir en cuanto puede | `,` baja y `.` sube; en el mando, LT y RT |
| Sonido | Silencia con el altavoz. En Opciones, el volumen y **Música y efectos a 1×**: suenan a su velocidad normal aunque el juego vaya acelerado | |
| Hora | Deja el juego de **mañana** (8:00), de **día** (13:00), de **tarde** (18:00) o de **noche** (22:00), o sigue la hora de tu PC. Cambia la hora, no la fecha, y los minutos siguen corriendo | |
| Ajustes | **Partida**: la dificultad, igualar niveles, la experiencia del resto del equipo (abajo) y qué se ve del rival. **Aspecto**: siete temas, claros y oscuros, y qué sale en la columna. **Vídeo**: la panorámica (16:10 o 16:9), que en el mapa enseña más mundo a los lados de la pantalla de arriba; los combates y los menús siguen en 4:3. **Controles**: qué tecla y qué botón del mando hacen cada botón de la DS y cada atajo; pulsa una casilla y luego la tecla o el botón, y `Esc` cancela. **Diagnóstico**: cómo está la app, con un botón para copiarlo si tienes que contar un fallo | `Esc` cierra |
| Pantalla completa | Solo las pantallas del juego | `Esc` para salir |
| Pantallas | Cuánto ocupa el juego y cuánto de eso la pantalla de arriba; apiladas o lado a lado, con la de arriba o la táctil mayor; e intercambiarlas | `E` (en el mando, R3) intercambia las dos |
| Columna | **Ocultar la columna** quita lo de la derecha (dónde estás y la sala) y el juego ocupa su hueco. Quedan los iconos, en vertical, y el primero la vuelve a mostrar. Las preguntas de pareja salen igual | |

Todo se recuerda para la próxima vez. Con el sonido a 1×, cuando el juego espera a que acabe una melodía, esa espera no se acelera.

En Opciones, junto al nombre del juego, sale cuándo guardaste por última vez.

La partida guardada dentro del juego se escribe en `%APPDATA%\ss-link\saves\` cada pocos segundos, al cargar otra ROM y al cerrar la ventana, solo si ha cambiado. Antes de la primera escritura de cada sesión, la app copia la partida que había en `<juego>.sav.bak` (una sola copia: la siguiente sesión que guarde la sustituye). Si algo sale mal, para recuperarla:

1. Cierra la app.
2. En `%APPDATA%\ss-link\saves\`, aparta `<juego>.sav` (muévelo a otra carpeta o cámbiale el nombre). Ojo: el Explorador oculta las extensiones por defecto, así que `<juego>.sav.bak` aparece como `<juego>.sav`; mira la columna *Tipo* o activa *Vista → Extensiones de nombre de archivo*.
3. Renombra `<juego>.sav.bak` a `<juego>.sav`.

**Los estados no sustituyen a guardar dentro del juego.** Son una foto del momento, uno por hueco y por ROM, y están en `%APPDATA%\ss-link\states\` (unos 18 MB cada uno). Guardar en un hueco ocupado lo sustituye sin preguntar, y *Deshacer carga* solo recuerda la última carga, hasta que cierras la app o cambias de ROM.

Cargar un estado no toca tu partida guardada: si lo cargas y cierras, sigue ahí lo último que guardaste dentro del juego. Si después de cargar guardas dentro del juego, esa pasa a ser tu partida, como en una consola, y la que había queda en `<juego>.sav.estado.bak` (solo la última). Se recupera igual que el `.sav.bak`.

## Experiencia para el resto del equipo

Con HeartGold, SoulSilver, Platino, Diamante o Perla, en **Ajustes → Partida** eliges qué parte de la experiencia ganan los Pokémon que no combaten: del 50 al 100 % de lo que gana cada uno de los que sí, que no pierden nada. Viene apagado, vale para todas tus partidas y se puede cambiar en mitad de un combate.

- El juego hace el resto: el mensaje de cada uno, los niveles, los movimientos y las evoluciones.
- Los puntos de esfuerzo van enteros. Los huevos, los debilitados y los de nivel 100 no ganan nada.
- Con esto encendido, el objeto Repartir Experiencia no hace nada más.
- En los combates en pareja cada uno elige el suyo, y cobran también los que no entran en el combate.

## Jugar con un amigo (salas)

En la portada, pulsa **Crear sala**, escribe tu nombre y créala: aparece un código de 6 caracteres (p. ej. `K7QX2M`) que le pasas a tu amigo. Él pulsa **Tengo un código**, lo escribe y pulsa **Unirse**. Con el juego abierto, lo mismo está en la columna, en **Sala**. La sala no depende del juego: puedes entrar antes de cargar la ROM y sigues dentro si cambias de juego. La app recuerda tu nombre y el último código, así que volver a vuestra sala es pulsar **Unirse**. Caben 8 jugadores; entra quien tenga el código. Para copiarlo, púlsalo.

Cada persona sale una vez, tú la primera, con dónde está y su equipo en miniatura. Pulsa a un amigo y se abre debajo su equipo entero, con **Retar**, **Seguir** (una etiqueta y una flecha sobre el juego dicen dónde está) y **Emparejar**. Púlsate a ti para ver tu equipo; al lado está **Curar**. El chat va debajo.

**Dónde estás.** Lo primero de la columna dice en qué sitio estás, qué salvajes salen, a qué nivel y con qué probabilidad, cuáles has capturado (Poké Ball llena) o solo visto (Poké Ball vacía), y qué objeto tienes más cerca. Pulsa un Pokémon y se abre debajo lo demás: qué puede llevar, qué puntos de esfuerzo da y qué movimientos aprende. En un combate, en su lugar sale el rival.

**Buscar un Pokémon salvaje.** El campo de arriba de la columna busca en todos los mapas del juego a la vez: escribe un Pokémon o un objeto y sale dónde encontrarlo, cómo, en qué franja, a qué nivel y con qué probabilidad. No están los árboles, la Zona Safari de HeartGold y SoulSilver ni sus enjambres.

**Objetos del mapa.** A la vista están los dos más cercanos, con a cuántos pasos quedan y hacia dónde. «Todos los objetos» enseña lo que se puede conseguir donde estás: en el suelo, oculto y lo que te regalan, con hacia dónde y a cuántos pasos en línea recta, y lo que ya tienes tachado. Los ocultos salen como «???» para no destripar; con «Nombrar ocultos» dice qué son. No salen las tiendas ni algún regalo que el juego apunta de otra manera.

**Qué va a aprender.** Púlsate en la sala para ver tu equipo: al hacer clic en un Pokémon, su tarjeta se queda fija y enseña los movimientos que le quedan por aprender por nivel, con su tipo, categoría, potencia, precisión, PP y descripción, sacados de tu ROM. Un botón enseña también los anteriores, y en «Datos» está lo de siempre. Se cierra con la ✕, con Escape o con un clic fuera. También en el equipo de un entrenador rival (salvo los que aún salen como «?») y en el de tus amigos, donde un aviso dice si juegan a otro juego; en la ficha de un salvaje en combate, en «Movimientos que aprende»; y en los salvajes del sitio donde estás, al pulsar una especie, con la lista entera y los que aprende a partir de su nivel marcados. Si en los ajustes ocultas el nivel o los movimientos del rival, la lista no sale.

**Repelente constante.** En «Repelente», en la columna, elige qué salvajes te salen al andar: con «Débiles», ninguno de nivel inferior al primero de tu equipo, como el Repelente del juego; con «Todos», ninguno. Mientras está puesto, sale marcado. Cada vez que abres un juego empieza apagado, y solo te afecta a ti: con él puesto no entras en los salvajes de tu pareja.

**Pokémon Platino.** De momento se juega con «Tu equipo», «Rival en combate», «Salvajes» (con el enjambre de hoy, el Pokéradar y los Pokémon del día), «Objetos», la experiencia para el resto del equipo y el tope de nivel, la sala, el chat, y el equipo y el sitio de tus amigos, también si ellos juegan a HeartGold o SoulSilver. A quien juega a Platino como tú lo ves además en el mapa y le puedes hablar con la A y retarlo a un combate, aunque su juego esté en otro idioma (en el Subsuelo no). Con otro jugador de Platino puedes hacer la historia en pareja: los líderes, el rival, los jefes del Team Galaxia y los entrenadores corrientes. También los combates en pareja contra entrenadores, y la Liga: si los dos habláis con el mismo miembro, lucháis juntos y cuenta en las dos partidas. Se puede elegir la dificultad y el nivel de los contrarios, en pareja y a solas. Y los salvajes en pareja: si tu pareja está cerca cuando te sale uno en la hierba o en el agua, entra sola y lucháis contra dos, que podéis capturar. Con el Pokéradar en marcha, un Repelente puesto o en el Gran Pantano, cada uno sigue a solas.

**Pokémon Diamante y Perla.** Son el mismo juego con otros Pokémon salvajes, y se juega con uno y otro en la misma sala. De momento se juega con «Tu equipo», «Rival en combate», «Salvajes» (con el enjambre de hoy, el Pokéradar y los Pokémon del día), «Objetos», el sonido a su ritmo, la experiencia para el resto del equipo y el tope de nivel, la sala, el chat, y el equipo y el sitio de tus amigos, jueguen a lo que jueguen. A quien juega a Diamante, a Perla o a Platino lo ves además en el mapa y le puedes hablar con la A. Con quien juega a Diamante o a Perla puedes hacer la historia en pareja, con los combates contra entrenadores y la Liga; con quien juega a Platino, no. Se puede elegir la dificultad y el nivel de los contrarios, en pareja y a solas. Los líderes, el Alto Mando y Cintia no llevan Pokémon de más con ninguna dificultad, porque en estos juegos solo tienen un equipo; sus niveles sí se ajustan. También hay salvajes en pareja, como en Platino, y puedes retar a un combate a quien juega a Diamante o a Perla (en el Subsuelo no); a quien juega a Platino, no.

**Pokémon Blanco y Negro.** De momento, en las versiones de España, se juega con la sala, el chat, tu equipo y el de tus amigos, jueguen a lo que jueguen, los estados guardados, la velocidad y la hora de la consola. Los Pokémon salen todavía sin su icono. Lo demás aún no está hecho, y la columna lo dice.

**Amigos en el mapa.** Con HeartGold, SoulSilver, Platino, Diamante o Perla, en cualquier idioma que la app reconozca, los demás jugadores de la sala que estén en tu región andan por tu juego como un personaje más. En HeartGold y SoulSilver, con su Pokémon detrás, variocolor incluido. Los ves si están en tu mapa o, en exteriores, a 20 casillas como mucho. Los puedes atravesar. Todos los de la sala se ven siempre: a la sala solo se entra con el código.

- Mientras estás en un menú, un diálogo o un combate, desaparecen y luego vuelven. Así nunca se quedan en tu partida guardada.
- Al que hace Surf se le ve en el agua, sobre su Pokémon de Surf. Al que usa Vuelo no se le ve mientras vuela: aparece donde llega. En bici, haciendo Surf o donde el juego no deja sacar al Pokémon, se le ve sin él.
- **Emotes:** las teclas 1 a 8 o el stick derecho del mando. Sale un bocadillo sobre tu personaje durante 2 segundos, y los demás lo ven si te tienen a la vista.
- **Seguir:** en la sala, al pulsar a un amigo. Sale arriba del juego una etiqueta con dónde está («Ana · 11 casillas», «en otro mapa», «juega a…») y una flecha de su color: sobre su cabeza si le ves, o en el borde de la pantalla, hacia donde está. Puedes seguir a varios a la vez.

**La historia en pareja.** En la sala, pulsa a un amigo y luego **Emparejar**, si él también juega a HeartGold o SoulSilver, a Platino si tú juegas a Platino, o a Diamante o Perla si tú juegas a uno de los dos. Si acepta, sois pareja en esas dos partidas. Cuando uno vence a un líder de gimnasio, la partida del otro recibe la medalla, la MT y lo que pasa después en la historia, aunque no esté conectado en ese momento (si quien lo venció ha guardado). También cuentan el rival, el Team Rocket, las chicas kimono y Rojo (en Platino, Diamante y Perla, el rival y el Team Galaxia; y en Platino, Lectro y Fausto en la Zona de Combate): lo que haya ganado uno, el otro ya no tiene que pelearlo si aún no está delante.

- Te llega cuando tu personaje está libre en el mapa, y el panel te lo dice. **Guarda dentro del juego para conservarlo.** Si sales sin guardar, solo te vuelve a llegar lo que tu pareja sí haya guardado: si no guarda ninguno, los dos volvéis a ese momento.
- Nunca te quita nada de lo que ya tienes, pero una vez guardado no se puede deshacer.
- La pareja se recuerda en este PC, para esa partida. **Deshacer pareja** deja de compartir; lo que ya tienes se queda.
- Si vas por detrás, algunos te esperan hasta que llegas a ese punto de la historia, para que no te saltes nada que haga falta, como Surf.
- El Alto Mando y el Campeón no se comparten: cada uno gana su Liga. En Platino, tampoco lo que pasa en la cima del Monte Corona y en el Mundo Distorsión. En Diamante y Perla, en la cima sí se comparte la victoria contra Helio, pero a Dialga o a Palkia se enfrenta cada uno en su partida.
- Los entrenadores que vence uno por las rutas y los gimnasios dejan de retar al otro.

En Platino, al recibir a Brega, a Mananti o a Acerón, la historia sigue en la puerta de su gimnasio: el panel te dice en cuál tienes que entrar y volver a salir. Con Helio en Pueblo Caelestis pasa lo mismo en las ruinas; Surf (MO03) lo recibes en el momento. En Diamante y Perla pasa con Brega, Fantina y Acerón.

**Combates en pareja.** Con tu pareja en la sala, cuando a uno de los dos lo reta un entrenador, al otro le sale **¿Te unes?**, esté donde esté. Si acepta, pelead juntos un combate doble: cada uno con sus tres primeros Pokémon que puedan luchar, y manejando solo los suyos. El que fue retado espera en su mapa como mucho un minuto, y puede pulsar **Pelear a solas**.

- Si ganáis, los dos os lleváis la experiencia, el premio y el entrenador vencido. Si perdéis, los dos volvéis al Centro Pokémon. Al acabar, cada uno sigue donde estaba.
- Si un Pokémon quiere aprender un movimiento y ya sabe cuatro, la app te pregunta cuál olvida. Las evoluciones salen como siempre.
- Un entrenador con un solo Pokémon saca otro parecido, para que haya uno por cada lado.
- **Unirme siempre sin preguntar** se recuerda con la pareja. Se quita con **Preguntarme antes**, debajo de ella.
- Si se corta la conexión menos de 20 segundos, solo hay que esperar. Si se va el compañero, el juego elige por sus Pokémon hasta el final. Si se va el que fue retado, el compañero vuelve a su mapa como estaba.
- No se unen el primer combate contra el rival, los que el juego deja perder ni los que ya llevan a alguien de la historia a tu lado, como Lance.
- En Platino, Diamante y Perla, mientras alguien de la historia camina contigo (como en el Bosque Vetusto) tus combates son los del juego, y tampoco te puedes unir a los de tu pareja: el panel te lo dice.

## BIOS

melonDS DS arranca sin BIOS reales (usa sustitutos libres). Si algún juego falla, copia tus propios `bios7.bin`, `bios9.bin` y `firmware.bin` a `%APPDATA%\ss-link\system\`.
