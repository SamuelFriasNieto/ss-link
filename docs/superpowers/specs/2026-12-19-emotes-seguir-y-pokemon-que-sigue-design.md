# Emotes, seguir a un amigo y el Pokémon que sigue

- Fecha: 2026-12-19
- Estado: aprobado
- Issue: #76 (mapa #45). Decisiones: #56 (comentario de cierre) y #48, con su informe `docs/research/hgss-seguidor-emotes.md` (rama `research/hgss-seguidor-emotes`)

## Qué se quiere

Lo social del mapa, como en LinkCable:

1. **Emotes.** Hay 8 (`!`, `?`, ♥, sonrisa, X, ✓, …, Zzz). Se lanzan con las teclas 1 a 8, que se pueden cambiar en Controles, o empujando el stick derecho del mando hacia una de sus 8 direcciones. La app los dibuja encima de la imagen del juego, sobre el personaje de quien lo manda. Duran 2 s, y uno nuevo sustituye al anterior. Tú ves el tuyo, y los demás lo ven si te tienen a la vista en su mapa.
2. **Seguir a un amigo.** Cada amigo de la sala tiene un botón «Seguir». De fábrica no se sigue a nadie, y se puede seguir a varios a la vez, cada uno de un color. Por cada amigo seguido sale una etiqueta arriba del juego y una flecha: en el borde de la pantalla si está fuera, o sobre su cabeza si se le ve.
3. **El Pokémon que sigue a cada amigo** se ve en tu mapa detrás de él, con su variocolor y su tamaño, siempre y sin opciones.
4. **Se quita el interruptor «Ver a mis amigos en el juego»**, con la frase «Ves a…». El motivo por el que no se ve a los demás pasa al aviso de arriba de la columna (`game-warning.ts`).

Lo que se ve no se escribe nunca en la partida, salvo el Pokémon que sigue, que es un personaje del mapa como los amigos y sigue sus reglas (ADR 0028 y 0036).

## Cómo lo hace LinkCable (referencia, de #56)

Tiene 10 emotes con las teclas 1 a 0. En HG/SS, «!» y «!!» los hace el propio juego (órdenes de movimiento 75 y 103), y el resto los dibuja la web encima. «Track» pone una etiqueta arriba del juego y una flecha en el borde o sobre la cabeza, con un color por jugador. Tiene interruptores de privacidad, que aquí no hay. En las partidas de prueba hay un personaje suyo con el número 224 y un dibujo de Pokémon, así que parece usar otros números para los Pokémon de los jugadores.

> **Al implementarlo cambiaron algunos detalles; mandan los ADR 0048 y 0049:**
> - `where()` devuelve `{ self, friends }`, para que el id de un jugador no choque con `self`.
> - El Pokémon de un amigo se crea con una función nuestra (`create_mon`), que lo crea, le pone su número y sus datos y le rehace el dibujo. Ponerle los datos después no basta: el juego elige la paleta al crearlo.
> - Hasta que el cambio del trozo 1 está puesto, no se enseña el Pokémon.
> - Solo llega al juego el Pokémon que está a 2 casillas como mucho de su jugador.

## Cómo se hace

### Dónde sale cada personaje en la pantalla: capacidad `ON_SCREEN`

**Capacidad nueva y opcional de la familia, `ON_SCREEN`** (`pokemon.on-screen`), sin respaldo de familia, como `OVERWORLD`:

```ts
/** Un punto de una de las pantallas de la consola, en sus píxeles. Puede caer fuera de ella. */
export interface ScreenSpot { screen: number; x: number; y: number }

export interface OnScreen {
  /**
   * Encima de la cabeza de cada personaje que hay ahora en tu mapa: `self` (tú) y los ids de jugador que se pasaron a
   * `Overworld.show` y se ven. Un punto fuera de la pantalla dice hacia dónde está. Sin mapa en marcha, vacío.
   */
  where(): ReadonlyMap<string, ScreenSpot>;
}
```

- `screen` es el índice de la pantalla en las que declara la consola (`ScreenArea`, ADR 0022), y `x`, `y` son píxeles de esa pantalla.
- Sin `ON_SCREEN`, la app no ofrece emotes ni flechas, y nada falla (criterio del issue).

**En HG/SS se proyecta con la cámara del propio juego.** No hay constantes por versión ni por mapa:

- `FieldSystem + 0x24` apunta a la cámara (`Camera`, `include/camera.h` de pret). Tiene la perspectiva (`fovySin`, `fovyCos`, `aspect`), la posición, el objetivo y el vector «arriba».
- Cada personaje tiene su posición 3D en `+0x70` (`positionVector`, en `fx32`), que avanza suavemente al andar.
- Se proyecta como lo hace la DS (`G3_Perspective` y `G3_LookAt`) a la pantalla de arriba, de 256 × 192.
- **Comprobado con SoulSilver ES** (2026-12-19, una sonda sin ventana con la partida `totodile-segundo`): el punto cae en los pies de cada personaje (protagonista, su Pokémon, gente del mapa y un amigo), también a mitad de un paso. Un personaje a 40 casillas sale en x ≈ 800: fuera, y del lado correcto.
- «Encima de la cabeza» es la proyección del punto una casilla y media más arriba. Se ajustará con capturas.
- Lee la cámara y los personajes que ya lee `field.ts`, una vez por fotograma: es poco.

### Lo que se dibuja encima del juego: la zona de la app

Hoy las funcionalidades solo pintan en la columna. **La app gana una zona sobre la imagen del juego**, como la de la sala (`IN_ROOM`):

- `features.ts` gana `OVER_GAME: ['friends-on-map']`.
- `GameView` monta esas interfaces dentro de `#game`, encima de los lienzos, así que se ven también a pantalla completa.
- Les pasa dónde está cada pantalla (la `ScreenArea` y su caja en la ventana, que ya calcula `placeScreens`). El tipo de esa prop va en `core`, junto a `ScreenArea`.
- La interfaz de `friends-on-map` dibuja en un `<canvas>` por pantalla, del tamaño de su caja y a la resolución de la ventana, para que el texto se lea. No usa `style={…}`, por la CSP. No recibe el ratón (`pointer-events: none`): el táctil de la pantalla de abajo sigue llegando al juego.

### Emotes

- **Teclas:** la app gana ocho acciones, `emote1` a `emote8`, en Controles, con las teclas 1 a 8 de fábrica y sin botón del mando.
- **Stick derecho:** se empuja hacia una de sus 8 direcciones, más allá de `DEAD_ZONE`. Arriba es el 1, y siguen en el sentido de las agujas del reloj. Es fijo, como el stick izquierdo hace de cruceta. `GamepadReader` lo da como un atajo más, solo al cruzar el umbral: mantenerlo no repite.
- La app manda la petición `{ emote: n }` por el canal de interfaz de `friends-on-map`.
- La lógica lo apunta como tuyo durante 2 s y lo manda a la sala por un **canal propio, `friends-on-map.emote`**: `{ v: 1, emote: 'exclamation' | 'question' | 'heart' | 'smile' | 'cross' | 'check' | 'dots' | 'zzz' }`. Son palabras y no números, como en `WireActor`.
  - Va por un canal aparte porque una app anterior trataría cualquier mensaje del canal del personaje como «no me dibujes».
  - Se manda como mucho 4 veces por segundo, por el límite de la sala (ADR 0014). Lo que pase de ahí se descarta, no se encola.
- Al recibirlo, la lógica lo apunta para ese amigo durante 2 s, contados al llegar. Lo que no se entiende se descarta.
- Se dibuja sobre el personaje si `ON_SCREEN` lo da y cae dentro de la pantalla: un bocadillo con el símbolo, dibujado por la app.
- Quitar a un amigo de la sala borra su emote. Como lo dibuja la app, el juego no se entera: no hay ningún efecto del juego que se quede sin su personaje (el caso de `GF_AssertFail` del informe).

### Seguir a un amigo

- **El botón «Seguir»** va en la interfaz de `friends-on-map`, que ya está en la sección de la sala (`IN_ROOM`). Ocupa el sitio del interruptor: una fila por amigo con quien se puede, con su nombre y el botón. Al pulsarlo pasa a «Siguiendo», con el punto de su color.
  - A quién sigues no se guarda: dura lo que la sesión.
  - Los colores salen de una lista fija de 7, por orden de seguir.
  - Como el interruptor, tras usarlo con el ratón suelta el foco.
- **La etiqueta**, arriba del juego, una por amigo seguido:
  - «Ana · 11 casillas», en el mismo mapa o en exteriores, donde las casillas siguen de una zona a otra (como `inSight`);
  - «Ana · en otro mapa»;
  - «Ana · juega a HeartGold», con otro juego o en otro mundo (el `label` de su anuncio).
- **La flecha:** sobre su cabeza si `ON_SCREEN` lo da dentro de la pantalla. Si no, en el borde de la pantalla de arriba, en la línea que va del centro hacia su punto (el de `ON_SCREEN`, o el que sale de la diferencia de casillas si no es un personaje de tu mapa). En otro mapa, sin flecha.
- En qué mapa y casilla está cada uno ya lo dicen `Overworld.self()` y el `WireActor` de cada amigo. La lógica calcula la etiqueta y la manda a la interfaz.

**Sin nombres de lugar en esta entrega** (aprobado el 2026-12-19). #56 enseña «Ana · Torre Bellsprout · 11 casillas», pero la app no sabe el nombre de ningún mapa:

- Sacarlos de la ROM necesita leer los textos de la 4.ª generación. Eso lo trae el PR #38 (`GAME_TEXT`, ADR 0042), aún sin unir.
- Hacerlo aquí sería duplicarlo. Con #38 unido, añadir los lugares es un `names('places')` más y un ticket pequeño.
- Quedan para ese ticket, cuando se una #38.

### El Pokémon que sigue a cada amigo

**El contrato.** `Actor` gana un campo opcional, `follower?: Follower`:

```ts
/** El Pokémon que sigue a un jugador, tal como se ve: solo cuando el juego lo enseña. */
export interface Follower { species: number; form: number; female: boolean; shiny: boolean; x: number; y: number; facing: Facing }
```

- `species` es el número nacional, y `x`, `y` son casillas del mismo mapa que su jugador. Nada de esto es de la 4.ª generación.
- `self()` lo da cuando tu Pokémon que sigue está a la vista (activo y sin la marca de oculto): no en bici, haciendo Surf ni en los mapas que no lo dejan. Sale de `FieldSystem + 0xE4` (`FollowMon`: especie, sexo, variocolor y forma) y de la posición de su personaje (el número 253).
- `show(friends)` lo dibuja si el motor sabe; otro motor lo ignora.

**La red** (decidido: campo opcional en v1). `WireActor` gana el mismo `follower` opcional. El mensaje sigue siendo `{ v: 1, actor }`:

- Una app anterior se queda solo con los campos que conoce (`parseWireActor`), así que sigue dibujando al jugador, sin su Pokémon.
- Un `follower` que no cuadra se descarta solo él, como el `details` de `WirePartyMon`.
- `WIRE_PROTOCOL` sigue en 1.
- Va en el mismo envío de 15 veces por segundo como mucho: no añade mensajes.

**En HG/SS** (`overworld/`):

- **Números 239 a 245**, uno por amigo (el del amigo + 7), atravesables y no permanentes, como los amigos. `isOurs` pasa a cubrir 232–245, así que la limpieza de restos, el guardado y el «con una tarea del mapa en marcha no hay nadie» valen igual (ADR 0028 y 0036).
- **Se crea con `MapObject_Create`** por `GameCaller`, como los amigos: con el dibujo de su especie y el movimiento 0. Se mueve con órdenes hacia la casilla de `follower`, con el paso de su jugador (`nextOrder`, sin cambios).
- **El dibujo:** `FollowMon_GetSpriteID` (428 + la tabla de la especie, más la forma o la hembra). Sus tablas se leen de la memoria, encontrando la función por su huella y sus punteros. **Por comprobar con la ROM**: que lea bien en ES y EN.
- **Variocolor y tamaño:** tras crearlo, se escriben sus `param[1]` (los datos de tamaño de `tp_param`) y `param[2]` (bit 0, variocolor), como hace `FollowMon_SetObjectParams`. **Por comprobar con la ROM**: si es mejor llamar a esa función con `GameCaller` (según el informe, solo toca el personaje que recibe) o leer `tp_param` de la ROM.
- **No se llama nunca** a `FollowMon_InitMapObject`, `FollowMon_ChangeMon` ni `FieldSystem_UnkSub108_*`: escriben en la partida.

**El choque con el número 253 (lo decide este cambio).** El juego solo dibuja el variocolor y el tamaño si el número del personaje es 253. Las opciones:

- **Usar el 253 para los nuestros: no.** Para el juego, «el Pokémon que sigue» es el primer personaje activo con el 253 (`MapObjectManager_GetFirstActiveObjectByID`). Eso lo usan `FollowMon_ChangeMon`, `ov01_021F771C`, decenas de guiones (`ApplyMovement obj_partner_poke` en gimnasios y escenas) y los combates. Si el nuestro quedara primero, el juego movería, hablaría o guardaría al nuestro en lugar del tuyo.
- **Los números 250 y 251 (los de la guardería): no.** Solo son dos, no dan el tamaño y chocan en la Ruta 34.
- **Otro número sin más: no.** El Pokémon saldría sin variocolor, y el issue lo pide.
- **Elegida: otro número, y que el juego lo trate como 253 solo al dibujar.** Hay cinco comprobaciones en el overlay 1, las que leen el número para el variocolor y el tamaño (`ov01_0220553C`, `ov01_02205584`, `ov01_022055B0`, `ov01_022055DC` y `ov01_02205808`). Cada una hace `bl MapObject_GetID` y compara con `0xfd`:
  - En cada una, ese `bl` pasa a saltar a una función nuestra de 12 bytes, que devuelve 253 si el número está entre 239 y 245 y, si no, el número tal cual.
  - Nada más cambia: los guiones, `FollowMon_*` y el guardado siguen viendo 239–245.
  - Las cinco se encuentran por su huella en el overlay 1, leído de la ROM con `openOverlay` (como el reparto de experiencia, ADR 0044). Si alguna no aparece exactamente una vez, no se toca nada y el Pokémon sale sin variocolor.
  - Nuestra función va en un bloque de la memoria libre, junto a la de `GameCaller`.
  - El overlay 1 se vuelve a cargar al volver de un combate o de algunos menús. Se comprueba cada 30 fotogramas, y solo si hay algún Pokémon de un amigo que enseñar.
  - Se escribe con `writeCode` (ADR 0037), porque el código ya se ha ejecutado. Son unos 55 ms de parón cada vez, solo al volver al mapa con amigos que llevan su Pokémon. **Por comprobar con la ROM**: si basta con `Memory.write` justo al cargarse, como en el ADR 0044, para quitar el parón.

### Quitar el interruptor

- Desaparecen `FriendsOnMapRequest.enabled`, la casilla, su clave de `localStorage` y la frase «Ves a…». La lógica enseña a todos siempre.
- **El motivo** («Esta versión del juego no se reconoce») lo sigue mandando la lógica a su interfaz. La app lo escucha en el canal de `friends-on-map` y lo añade a `gameWarnings`, como una funcionalidad que no está.
  - Alternativa: un mensaje común para que cualquier funcionalidad diga «ahora no puedo» al aviso. Sería otro contrato y hoy solo lo necesita esta.

### ADRs (en el mismo cambio)

- **0048. Lo que se dibuja sobre el juego:** `ON_SCREEN` con la proyección de la cámara, la zona de la app sobre la imagen y los emotes por `friends-on-map.emote`. El 0047 ya lo usa la rama `feat/dificultad-pareja`.
- **0049. El Pokémon que sigue a cada amigo:** `follower` en `Actor` y en `WireActor`, que amplía el 0029; los números 239–245; el cambio de las cinco comprobaciones del overlay 1 y por qué no el 253.
- El 0028 y el 0029 apuntan al 0049 en su estado.

## Fuera de esta entrega

- Los nombres de lugar en la etiqueta (ticket aparte, tras #38).
- Los bocadillos del propio juego (las órdenes 75 y 103, y el efecto 18): los emotes son de la app.
- Hablar con el Pokémon de un amigo: con `scriptId` 0 no hace nada.
- Guardar a quién sigues entre sesiones.

## Pruebas

- **Tests (TDD):**
  - la proyección, con la cámara y las posiciones de la sonda como datos;
  - leer tu Pokémon que sigue; crear, mover y quitar el de un amigo, con `fake-game`;
  - el cambio del overlay y su vuelta a poner;
  - `parseWireActor` con y sin `follower`, y con uno roto;
  - el canal de emotes y su límite;
  - las etiquetas y la flecha (dentro, en el borde, otro mapa, otro juego);
  - las acciones nuevas de Controles y el stick derecho;
  - el aviso sin el interruptor.
- **`tools/overworld`** gana el caso del Pokémon que sigue: aparece con su variocolor, va detrás, se limpia al cargar un estado y no se queda en la partida al guardar deprisa.
- **Con dos copias de la app** (`pnpm --filter @ss-link/tools coop`), SoulSilver ES y EN y copias de las partidas:
  - un emote de uno sale sobre su personaje en la otra y se va solo;
  - «Seguir» enseña la etiqueta y la flecha, también al cambiar de mapa;
  - cada uno ve el Pokémon del otro, con un variocolor si alguna partida lo tiene;
  - quitar a uno de la sala con un emote encima, y durante un combate en pareja, no cuelga ni reinicia nada;
  - después, las dos partidas guardan y vuelven a cargar bien.
- **Capturas** en el PR.
