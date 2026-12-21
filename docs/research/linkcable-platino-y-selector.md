# LinkCable: Platino y el selector de juegos

Investigación del issue #180 (mapa #175). Solo hechos de LinkCable con su fuente; no propone diseño para ss-link. Lo que ya cuenta la investigación anterior (`linkcable-opciones.md`, rama `research/linkcable-opciones`) no se repite: aquí solo va lo que cambia en Platino.

**Fuentes de LinkCable** (todas públicas, leídas el **21-12-2026**, sin iniciar sesión ni entrar en salas):

- **[G]** Guía general: <https://linkcable.app/guide>
- **[G4]** Guía de la Gen 4, actualizada el 18-12-2026: <https://linkcable.app/guide/gen4>
- **[JEF]** Jefes de los cooperativos, sala por sala: <https://linkcable.app/guide/coop-bosses>
- **[GH]** Guía del cooperativo de HG/SS: <https://linkcable.app/guide/heartgold-soulsilver-coop>
- **[RP]** Guía de Renegade Platinum: <https://linkcable.app/guide/renegade-platinum>
- **[N fecha]** Novedades, por la fecha de la entrada: <https://linkcable.app/news>
- **[DES]** Página de descargas de sus apps: <https://linkcable.app/download>
- **[PORT]** Portada, con el diálogo de crear sala, y su código `index-B9uA18Fw.js`: <https://linkcable.app/>
- **[SALA]** Página de la sala de la Gen 4: <https://linkcable.app/gen4>
- **[APP]** Pantallas propias de la app de Android, que la web sirve a cualquiera, y su código `app-K2aHT1MB.js`: <https://linkcable.app/app>
- **[JS]** Lógica de la sala: <https://linkcable.app/assets/play-8sFmpGHb.js>. Los nombres de variables cambian en cada versión, así que se cita por lo que hace.
- **[ID]** Reconocimiento de ROM: <https://linkcable.app/assets/identify-D90yqolV.js>, con la lista de versiones de <https://linkcable.app/assets/addresses-CP0Bv7mt.js>
- **[I18N]** Textos de la interfaz y tabla de juegos y salas: <https://linkcable.app/assets/offline-DeCbmyZx.js>

**Otras fuentes** (leídas el mismo día): **[PRET]** el desensamblado [pret/pokeplatinum](https://github.com/pret/pokeplatinum), solo para poner nombre a los números de entrenador, clase y mapa que usa LinkCable.

**Cómo leer las marcas.** Sin marca: visto en la fuente. *Deducido*: sale de leer el código, pero nadie lo dice ni se ha probado. *Sin confirmar*: no se ha podido comprobar. Los nombres de sus opciones van en inglés y entre comillas.

## Resumen

- **Platino tiene en LinkCable casi todo lo que tiene HG/SS**: sala, mapa, intercambios, combates entre jugadores, combates en pareja contra todos los entrenadores, historia compartida, salvajes en pareja, dificultad y tope de nivel. El cooperativo de Platino salió el 11-12-2026, trece días después del de HG/SS (28-11-2026).
- **Es el mismo código que en HG/SS**, con ramas y datos propios de Platino. Lo que cambia son las tablas (jefes, historia, equipos posteriores, tope) y las direcciones.
- **Lo que Platino tiene y HG/SS no**: el Subsuelo con otros jugadores, y un Pokémon que sigue **añadido por LinkCable**, porque el juego no lo trae.
- **Diamante y Perla no se tratan igual que Platino.** Comparten sala y mapa de Sinnoh, pero no tienen cooperativo, ni Subsuelo, ni ROM aleatorias, y solo admiten la versión de EE. UU. Por dentro son una tercera variante, aparte de Platino y de HG/SS.
- **Jefes de Sinnoh**: 18 clases de entrenador (8 líderes, rival, Alto Mando, Cintia, Mars, Jupiter, Saturn y Cyrus). **No hay tabla de acompañantes de la historia**: el código los sustituye por tu pareja de forma general.
- **El selector no es uno, sino dos.** En la web (y en su app de Windows) se elige **el juego de una lista** para crear la sala y luego la ROM **dentro de la sala**. En su app de Android hay una **estantería**: se elige una carpeta una vez y salen con carátula los juegos reconocidos.
- **Reconocen la ROM por SHA-1.** Si no la conocen, no se carga y explican por qué.
- **En una sala no hay botón de «cambiar de juego»**: el botón de la ROM sigue ahí y admite otra de las que juegan en esa sala. Una que sea de otra sala se rechaza diciendo cuál es la suya.

## 1. Platino frente a HG/SS, y Diamante y Perla

### Lo que ofrece en cada juego

| Función | Platino | HG/SS | Diamante y Perla | Fuente |
|---|---|---|---|---|
| Sala | La de la Gen 4, común a los cinco juegos | La misma | La misma | G4; I18N |
| Verse en el mapa | Con Diamante, Perla y Platino | Solo entre HG y SS | Con Platino | G4; JS (Platino y D/P cuentan como el mismo mundo) |
| Intercambios y combates entre jugadores | Con los cinco | Con los cinco | Con los cinco | G4 |
| Combate en pareja, historia compartida, salvajes en pareja y dificultad | Sí, en la sala «Platinum Co-op» | Sí, en la suya | **No** | G; I18N (no hay sala cooperativa suya); JS (el cooperativo solo se activa en Platino y HG/SS) |
| Tope de nivel | Sí, 9 niveles | Sí, 17 niveles | Sí, 9 niveles **distintos** de los de Platino | JS |
| Reparto de experiencia, volver a combatir, MO sin aprenderlas y MT que no se gastan | Sí | Sí | Sí | N 23, 24, 26 y 30-11-2026 |
| Salvajes del mapa y objetos del mapa | Sí | Sí | Sí | JS; N 01-12-2026 |
| Pokémon que sigue | Lo **añade** LinkCable, y se puede quitar («Show my follower») | El del propio juego | Lo añade LinkCable | G4; N 10-11-2026 |
| Subsuelo con otros jugadores: bases secretas y captura de la bandera | Sí, en inglés, español, italiano y francés | El juego no lo tiene | **No** | G4; N 21-11-2026; JS (solo se activa en Platino) |
| Regalos de evento | Darkrai y Shaymin | Latios o Latias, Celebi y Arceus | Darkrai y Shaymin | N 13-11-2026 |
| Marca de eficacia de los movimientos | Sí | Sí | **No** | N 06-12-2026; JS |
| ROM aleatorias (Universal Randomizer) | Sí: EE. UU., España, Italia y Francia | Sí | **No** | G4 |
| Aleatorizar la partida desde la sala | Sí | No | No | PORT (lista de juegos que enseñan esa opción) |
| Velocidad propia al elegir destino con Vuelo | Sí | Todavía no | Sí | N 21-11-2026 |

**Versiones que admite** [G4; ID]:

- **Platino**: EE. UU. (1.0 y Rev 1), Europa, **España**, Italia y Francia. Ni Alemania, ni Corea, ni Japón.
- **Diamante y Perla**: solo EE. UU.; el código conoce dos revisiones de Diamante (la primera y la Rev 5) y solo la Rev 5 de Perla.
- **HeartGold**: EE. UU., España, Italia, Alemania, Francia y Corea. **SoulSilver**: las mismas y Europa.
- Todas las versiones se mezclan en la misma sala. La comprobación de «tu pareja lleva otra versión del juego» solo afecta a unos pocos hacks y no a ningún juego de la Gen 4 [JS; versiones marcadas en `addresses`].

**Límites entre juegos** [G4; JS]: a Platino no puede ir un Pokémon con un objeto que Platino no tenga, ni un Pichu picoreja. A Diamante y Perla tampoco pueden ir las formas ni los objetos propios de Platino.

### El cooperativo de Platino, comparado con el de HG/SS

Igual que en HG/SS: tres Pokémon por jugador; el equipo de un entrenador solo se parte en dos; contra dos entrenadores, uno para cada uno; si se gana, los dos cobran y el entrenador queda vencido en las dos partidas; si se pierde, pierden los dos; y lo que le falte a la partida de tu pareja se le da la próxima vez que juegue [G4; GH].

Lo que cambia:

| Qué | Platino | HG/SS | Fuente |
|---|---|---|---|
| Medallas y MT que llegan a la pareja | 8 líderes | 16 líderes | JS (tablas de líderes); G4; GH |
| Historia que avanza en la pareja | Rival y Equipo Galaxia. 24 entradas, con objetos clave en algunas | Rival, Team Rocket y chicas kimono. 25 entradas | JS (tablas de historia); G4; GH |
| Si el jefe ya tiene seis Pokémon | Los de más **sustituyen a los más débiles**, nunca al más fuerte, y solo si son al menos igual de fuertes por estadísticas base | No se añade ninguno: Lance, Azul y Rojo no traen nada de más | JEF; JS |
| Harder | Hasta seis y **al menos tres cambios** | Hasta seis | JEF; JS |
| Primer combate contra el rival | Solo (ver abajo) | Solo | JS; PRET; JEF |
| Legendarios con escena, como Giratina | Solo | No lo dice la guía | G4 |

- **El primer combate contra el rival, en la Ruta 201.** La tabla de jefes lo incluye, sin Pokémon de más [JEF]. Pero el código deja solo al jugador en los combates que el juego marca como «primer combate» [JS], y ese combate lleva esa marca [PRET: `res/field/maps/route_201/scripts.s` y `src/encounter.c`]. *Deducido*: se juega solo.
- **Para jugar en pareja hay que iniciar sesión** (los dos) y crear la sala con «Co-op mode» [G4]. El código lo pide en todos los cooperativos, también en el de HG/SS [JS].
- **Combates 2 contra 2 y 2 contra 1**: la guía dice que Platino y HG/SS pueden ir juntos [G4].

### El Pokémon que sigue en Sinnoh

- Lo dibuja LinkCable sobre un personaje del mapa del juego, con sus propios dibujos [JS]. En HG/SS usa el del juego.
- **Dónde no sale** [JS; nombres de mapa de PRET]: en todo el **Mundo Distorsión**. Los Pokémon con dibujo grande tampoco salen en la Columna Lanza, la sala de Giratina de la Cueva Retorno, el sótano 5 del Templo Puntaneva ni el Hall of Origin.
- Tampoco sale mientras el jugador no va a pie (Vuelo y otros aspectos del personaje) ni si no cabe en la memoria de vídeo del mapa [JS]. No se ha encontrado una regla que lo quite en los interiores. *Sin confirmar* cómo se ve en ellos.

### Cómo trata a Diamante y Perla por dentro

El código distingue tres variantes en la Gen 4: Platino, Diamante/Perla y HG/SS. Diamante/Perla tiene direcciones, tablas de datos y nombres de archivo propios, pero **el mismo mundo** que Platino para verse en el mapa [JS]. Entre Diamante y Perla solo cambia una dirección [JS].

## 2. Jefes, acompañantes, dificultad y tope de nivel en Sinnoh

### Quién cuenta como jefe

Se decide por la **clase** del entrenador, no por una lista de combates. En Platino son 18 [JS; nombres de PRET, `generated/trainer_classes.txt`]:

- los 8 líderes: Roco (Roark), Gardenia, Fantina, Brega (Maylene), Mananti (Wake), Acerón (Byron), Inverna (Candice) y Lectro (Volkner);
- el rival;
- el Alto Mando: Alecrán (Aaron), Gaia (Bertha), Fausto (Flint) y Delos (Lucian);
- Cintia (Cynthia);
- los comandantes Mars, Jupiter y Saturn, y Cyrus, el jefe del Equipo Galaxia. Aquí se usan sus nombres en inglés, los de la fuente.

La lista de la web tiene 45 combates contra jefes, contando revanchas y los de después de la Liga [JEF].

### Pokémon de más de cada jefe

Salen del **siguiente equipo que ese jefe tiene en el juego**: la revancha de los líderes, del Alto Mando y de Cintia; el siguiente equipo del rival, según el inicial; o el siguiente de Mars, Jupiter, Saturn o Cyrus. Si no bastan, se cogen Pokémon de otros entrenadores del tipo principal del jefe: uno por familia evolutiva y ningún legendario. Llegan al nivel del Pokémon más fuerte del jefe, en una forma anterior si aún no habrían evolucionado. En una ROM aleatoria salen de los equipos aleatorizados [JEF; JS].

«Nivel» es el del más fuerte. «Harder» incluye los de Hard [JEF]:

| Jefe | Dónde | Pokémon y nivel | Hard añade | Harder añade además |
|---|---|---|---|---|
| Roco | Gimnasio de Pirita | 3, Nv. 14 | Aerodactyl, Nosepass | Larvitar |
| Mars | Valle Eólico | 2, Nv. 17 | Bronzor, Glameow | Budew, Stunky |
| Gardenia | Gimnasio de Vetusta | 3, Nv. 22 | Skiploom, Cherubi | Gloom |
| Jupiter | Edificio Galaxia de Vetusta | 2, Nv. 23 | Bronzor, Golbat | Stunky, Gastly |
| Fantina | Gimnasio de Corazón | 3, Nv. 26 | Shuppet, Drifloon | Misdreavus |
| Brega | Gimnasio de Rocavelo | 3, Nv. 32 | Hitmontop, Breloom | Machamp |
| Mananti | Gimnasio de Pradera | 3, Nv. 37 | Sharpedo, Ludicolo | Golduck |
| Cyrus | Pueblo Caelestis | 3, Nv. 36 | Crobat, Honchkrow | Skuntank |
| Acerón | Gimnasio de Canal | 3, Nv. 41 | Skarmory, Magnezone | Lairon |
| Mars | Lago Veraz | 3, Nv. 40 | Toxicroak, Skuntank | Roserade |
| Saturn | Lago Valor (cueva) | 3, Nv. 40 | Skuntank, Roserade | Tentacruel |
| Inverna | Gimnasio de Puntaneva | 4, Nv. 44 | Weavile, Mamoswine | Glaceon |
| Cyrus | Cuartel Galaxia | 3, Nv. 46 | Houndoom, Gyarados | Weavile |
| Saturn | Cuartel Galaxia | 3, Nv. 44 | — | — |
| Cyrus | Mundo Distorsión | 5, Nv. 48 | — | — |
| Lectro | Gimnasio de Marina | 4, Nv. 50 | Lanturn, Magnezone | — |
| Alecrán | Liga | 5, Nv. 53 | Parasect | Pinsir |
| Gaia | Liga | 5, Nv. 55 | Flygon, Garchomp | Torterra |
| Fausto | Liga | 5, Nv. 57 | Camerupt, Arcanine | Ninetales |
| Delos | Liga | 5, Nv. 59 | Grumpig, Hypno | Metagross |
| Cintia | Liga | 6, Nv. 62 | Gengar, Dusknoir | — |
| Mars y Jupiter | Montaña Dura | 3 cada una, Nv. 60 | — | — |
| Revanchas del Alto Mando y de Cintia | Liga | 5 o 6, Nv. 69 a 78 | — | — |
| Revanchas de los 8 líderes | Battleground | 5, Nv. 65 o 66 | — | — |

- **El rival** tiene nueve combates: rutas 201, 203 y 209, Pradera, Canal, Liga, Fight Area y dos en Survival Area, y un equipo por cada inicial. En Hard añade dos y en Harder tres (cuatro en la Ruta 203). La Ruta 201 y su revancha final no añaden nada [JEF].
- La web se contradice en un detalle: con seis Pokémon, los de más **sustituyen** a los más débiles, aunque la columna los llame «adds» [JEF, introducción y tabla].
- **Contra dos entrenadores a la vez** (Mars y Jupiter en la Columna Lanza) no hay Pokémon de más: el código solo los añade si el entrenador va solo [JS]. Ese combate no está en la tabla [JEF].

### Dificultad y niveles

- Las mismas opciones que en HG/SS y con los mismos valores de fábrica: «Boss teams» en Vanilla, y los niveles de jefes y entrenadores corrientes en «Your duo's level» −2 [G4; JS].
- **Corrección** a la investigación anterior: su tabla dejaba en blanco los niveles de Platino. La celda de HG/SS abarca cuatro filas (HG/SS, Platino, Sacred Gold y Storm Silver, y Renegade Platinum), así que valen «2 por debajo» para todas [G, tabla de «How strong are Co-op bosses?»].
- **Renegade Platinum** usa otra regla, porque sus jefes ya traen seis: Hard cambia al más débil de cada mitad por uno de su revancha, y Harder trae la revancha entera [JEF; RP].

### Tope de nivel

Es de cada jugador y viene apagado, como en HG/SS. Se busca por **número de medallas** y nunca baja [JS]:

| Medallas | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|---|
| Platino | 14 | 22 | 26 | 32 | 37 | 41 | 44 | 50 | 62 |
| Diamante y Perla | 14 | 22 | 30 | 30 | 36 | 39 | 42 | 49 | 66 |
| Renegade Platinum | 16 | 26 | 33 | 39 | 44 | 53 | 56 | 62 | 78 |

- Los nueve números de Platino son el nivel del más fuerte de Roco, Gardenia, Fantina, Brega, Mananti, Acerón, Inverna, Lectro y Cintia, según la tabla de jefes [JS cruzado con JEF].
- En Diamante y Perla el orden es otro (Fantina es la quinta). *Deducido* de los valores: no hay tabla de jefes suya con la que cruzarlos.
- **Se aplica igual que en HG/SS**: cambiando en memoria el nivel máximo de la rutina de experiencia del juego, con una dirección por versión. La hay para Platino, y también para Diamante y Perla [JS].

### Acompañantes de la historia

- La guía solo nombra uno: donde **el rival lucha a tu lado contra Mars y Jupiter, tu pareja ocupa su sitio** [G4; N 11-12-2026].
- **No se ha encontrado una tabla de acompañantes.** El código mira si el combate trae un entrenador en el puesto del compañero. Si tu pareja está en la sala y acepta, ella ocupa ese sitio; si no, el combate sigue como lo tiene el juego, con su acompañante [JS]. *Deducido*: vale para cualquier combate contra entrenadores con acompañante, no solo para el del rival.
- **Salvajes con un acompañante** (cuando alguien te sigue por una zona): los salvajes en pareja solo se activan en un combate salvaje normal contra uno; cualquier otro se deja como está [JS]. *Deducido*: con Cheryl, Mira, Riley, Marley o Buck a tu lado, el combate queda como en el juego. Ninguna guía lo menciona.

## 3. El selector de juegos

Hay dos recorridos. El de la web vale también para su app de Windows, que según su página es la web con otro emulador. El de Android tiene pantallas propias [DES].

### En la web: primero el juego, después la ROM

1. **Elegir el juego** en «Host a room» [PORT]. Es un desplegable con buscador:
   - cada fila enseña la **carátula y el nombre**, y una estrella para marcarlo como favorito;
   - va por secciones: favoritos, cooperativos, DS originales, hacks de DS, GBA originales, hacks de GBA y otros; dentro de cada una, por orden alfabético;
   - debajo, una línea explica con qué otros juegos comparte sala;
   - Platino, HeartGold, SoulSilver, Diamante y Perla son **filas distintas** que llevan a **la misma sala**.
2. También se llega desde **la estantería de la guía** (`/guide#games`): tarjetas con carátula, nombre y **versión exacta que hace falta**. Los juegos que se ven en el mapa van agrupados, y los que combaten entre sí, unidos con una nota. Pulsar una abre «Host a room» con ese juego puesto [G; código de esa página].
3. **La ROM se pide dentro de la sala** [SALA; JS]. El panel «Getting started» tiene «Start fresh» o «Bring my save», la lista de versiones que valen y «Load ROM». Con sesión iniciada, también «Load from Google Drive».

Abrir la dirección de un juego sin sala crea una **sala privada**: jugar solo es estar en una sala sin nadie más [JS].

**Cómo se añade la ROM** [JS]:

- Con el selector de archivos del navegador, uno cada vez. No se ha encontrado que admita arrastrar el archivo.
- Admite `.nds` o un `.zip` que lo lleve dentro. Un `.7z` o `.rar` pide que lo extraigas.
- Se queda en el navegador, y solo sale si el jugador la copia a **su propio** Google Drive («Copy this ROM»). Va directa, sin pasar por su servidor [G, «Privacy and ROMs»].

### En la app de Android: una estantería

Salió el 11-12-2026 [N]. Todo lo de este apartado está en [APP]:

- **La primera vez** pregunta «Where are your games?» y pide **una carpeta**. La recorre, y dice qué juegos ha encontrado y cuántos archivos no son de los que juega.
- **La estantería** enseña de cada juego la **carátula, el nombre y la consola**. Si falta la carátula, salen las iniciales. Si reconoce el juego pero no esa versión, añade «check version». El último jugado va primero, y al final está «Add games».
- Arriba, una tarjeta **«Continue»** con el último juego, su modo, el nombre de la sala y hace cuánto. Hay un botón para volver a buscar en la carpeta.
- **La ficha de cada juego** tiene la carátula de fondo, «Continue» o «Play», «Play with friends», «Join a room», las salas de ese juego, las partidas (en el teléfono y en la nube), la guía y el nombre del archivo.
- «Play with friends» deja elegir entre **sala normal y cooperativo**, y quién puede entrar.
- **Al entrar en una sala** por código, busca en la estantería un juego que valga y lo carga solo. Si no hay ninguno, dice qué juegos usa esa sala.

### Qué recuerda entre sesiones

| Qué | Dónde | Fuente |
|---|---|---|
| Una copia de la ROM | En el almacén del navegador | JS |
| **La última ROM de cada tipo de sala**, con su archivo y su juego. Al volver sale «Continue: {juego}» | En el navegador | JS |
| La partida | En el navegador, por **nombre de archivo de la ROM**; la del cooperativo va aparte de la normal | JS |
| Una foto automática cada 30 segundos mientras andas («Auto-resume») | En el navegador. La guía no distingue consolas, pero el código **no la hace en los juegos de DS**, salvo en su app de Android al salir | G, «Saves»; JS |
| Hasta 15 partidas por juego | En la nube, con sesión iniciada | G, «Saves» |
| Juegos favoritos | En el navegador, y en la cuenta con sesión | PORT |
| Salas creadas, visitadas o marcadas | En la cuenta; en Android, también en el teléfono | PORT; APP |
| Carpeta de juegos, y el último modo y sala de cada ROM | En la app de Android | APP |

- La sala de la Gen 4 es **un solo tipo de sala**, así que «Continue» solo ofrece **el último** de sus cinco juegos. Para otro hay que volver a elegir el archivo. *Deducido* de cómo se guarda.
- *Deducido*: como la partida va con el nombre del archivo, cambiar el nombre a la ROM hace que no encuentre la partida.

### Qué hace con una ROM que no reconoce

**La identifica por SHA-1**, tras corregir diferencias inofensivas entre volcados. Las aleatorias se reconocen por su contenido [JS]. Si no la conoce, **no la carga** y no hay forma de seguir adelante. El motivo que dan es que leer y escribir en otras direcciones podría dañar la partida [G, «Which ROM you need»].

El aviso cambia según el caso, y siempre acaba con la lista de versiones que valen en esa sala [JS; I18N]:

| Caso | Qué dice |
|---|---|
| Versión desconocida | «That ROM isn't supported (SHA-1 …), so it wasn't loaded.» |
| Juego conocido, pero de otra sala | «That's {game}, which plays in {room} rooms, not this one.» |
| Partida, estado de otro emulador o imagen | Dice qué es el archivo y qué hay que elegir |
| Archivo incompleto | Cuántos MB tiene y cuántos debería tener |
| Parche o archivo que no es de DS | Que apliques antes el parche a la ROM original |
| Algunos parches mal aplicados | Un aviso propio, con cómo rehacerlo |

- **Al rechazar una ROM de DS, manda a su servidor** la huella, el nombre del archivo, su tamaño, el título, el principio de la cabecera y el tipo de sala [JS]. *Deducido*: les sirve para saber qué versiones se piden.
- Hay una sala **«Unsupported ROMs»**, sin intercambios ni combates y con la misma ROM para todos. **Solo es para la Gen 3**: no hay equivalente en DS [G].
- En la estantería de Android, un archivo que no reconoce **no sale como juego**. Se cuenta debajo, con el nombre de los tres primeros. Si coincide el código interno del juego pero no la huella, sale con «check version» y se comprueba al arrancar [ID; APP].

### Cómo se cambia de juego estando en una sala

- **No hay una función con ese nombre**, ni en la guía ni en los textos. Lo que hay es el botón de la ROM de la barra: antes de cargar pone «Load ROM», y después, el nombre del juego. Sigue activo durante la partida [SALA; JS].
- **El tipo de sala fija qué juegos valen.** En la de la Gen 4 entra cualquiera de los cinco, y las aleatorias. En «Platinum Co-op», solo Platino [I18N; JS].
- *Deducido*: elegir otra ROM que valga la carga en el sitio, sin recargar la página ni salir de la sala. El juego anterior guarda su partida antes de cerrarse, la conexión con la sala no depende de la ROM, y a los demás les llega el juego nuevo. No pide confirmación, ni comprueba si hay un intercambio o un combate a medias, algo que **sí** hace al cargar una partida.
- **Para un juego de otra sala** hay que salir y crear o abrir otra. El aviso dice cuál, pero no te lleva.
- **En Android** se cambia con «Quit to games», que vuelve a la estantería [JS; APP].
- El juego con que se creó la sala no limita a los demás. La lista de salas enseña ese y añade «any of Pt/HG/SS» [PORT; I18N].

### ss-link hoy, para comparar

En `main` a 21-12-2026: la barra enseña «Cargar ROM» y, si hay una anterior, «Última ROM». Con un juego cargado, su nombre es el botón para cargar otra (`apps/desktop/src/renderer/Toolbar.tsx`). Se recuerda **una sola ruta** y se abre el diálogo de Windows filtrado por `.nds` (`apps/desktop/src/main/rom-access.ts` y `main.ts`). La sala existe sin ROM y sobrevive al cambio de ROM (`apps/desktop/src/renderer/App.tsx`, ADR 0013).

## 4. Fechas

| Fecha | Cambio | Fuente |
|---|---|---|
| 29-10-2026 | ROM aleatorias de Platino | N |
| 01-11-2026 | Platino, HeartGold y SoulSilver pasan a compartir sala | N |
| 02-11-2026 | Diamante y Perla (EE. UU.) | N |
| 05-11-2026 | Platino en español | N |
| 21-11-2026 | El Subsuelo en Platino | N |
| 26-11-2026 | **Arreglo**: en Diamante y Perla no se ofrecía volver a combatir | N |
| 28-11-2026 | Cooperativo de HG/SS | N |
| 11-12-2026 | Cooperativo de Platino y de Renegade Platinum | N |
| 11-12-2026 | Estantería de la app de Android | N |

Desde que salió el cooperativo de Platino no hay ninguna novedad con arreglos suyos: aún no se sabe qué casos límite les han dado problemas.

## 5. Sin confirmar

- **La foto automática en DS**: la guía y el código no dicen lo mismo.
- Todo lo marcado como *deducido*: sale de leer su código, no de jugar. No se ha entrado en ninguna sala.
- **Cargar otra ROM a mitad de sala**: el código lo permite, pero no se sabe si funciona sin fallos. No detiene todos los temporizadores del juego anterior, y ni la guía ni las novedades hablan de ello.
- **Los acompañantes que no son el rival**: la guía no dice nada de ellos.
- **El primer combate contra el rival** en Platino: la tabla de jefes lo incluye y el código lo deja solo.
- **Qué líder es cada número del tope en Diamante y Perla.**
- **El aspecto de la estantería de Android**: se han leído su página y su código, no la app funcionando.
- **Que la app de Windows no tenga selector propio**: es lo que dice su página de descargas; no se ha instalado.
