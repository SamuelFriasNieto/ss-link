# 0053. Un jefe espera a que la partida llegue a él

- Fecha: 2026-12-13

## Contexto

El ADR 0030 daba a cada partida los líderes que había vencido la otra aunque fuera muy por detrás: la historia saltaba hacia delante. Al añadir los jefes con escena (el rival, el Team Rocket, las chicas kimono y Rojo) se vio que eso puede dejar una partida atascada, también con los líderes:

- **En el teatro de las chicas kimono dan Surf (MO03)** dos pasos antes de pelear con ellas. Darlas por vencidas antes, o dar a Débora, cuya escena siguiente lleva directa a ellas, deja la partida sin Surf.
- **Pegaso cambia la escena del laboratorio de Elm.** Si el Huevo Misterioso aún no está entregado, la escena que lo recoge no salta, y es la que quita a los que cortan la Ruta 30.
- **Con las ocho medallas de Kanto el Alto Mando saca los equipos de revancha,** aunque sea el primer intento.
- **El propio juego puede deshacer lo adelantado.** Al acabar el Pozo Slowpoke pone la escena del rival de Pueblo Azalea a 1 sin mirar cuánto valía.

Además, **el juego no marca como vencidos a los jefes:** la marca de entrenador solo se la ponen los guiones a los entrenadores corrientes. El ADR 0030 se la ponía a los líderes sin que hiciera falta.

## Decisión

**Un jefe se da cuando la partida llega al punto en que el juego ya la enfrentaría a él (`ready`).** Hasta entonces espera, y la pareja lo sigue pidiendo: `catchUp` ya recibe la lista entera cada vez. Así el resultado es el mismo que deja el juego, y quien llega se encuentra la batalla ganada.

- Pegaso espera a que Elm tenga el Huevo Misterioso. Débora, a la Torre Radio libre y a tener Surf. Los de Kanto, el rival del Mt. Moon y Rojo, a ganar la Liga.
- Los demás líderes de Johto y las batallas sueltas del rival (Torre Quemada, Túnel Trigal, Calle Victoria) no dependen de nada y siguen llegando enseguida.
- **`done` dice en qué se nota que un jefe está vencido:** su medalla, una marca o hasta dónde ha llegado una variable de su escena. Al líder ya no se le pone la marca de entrenador.
- **Un jefe puede traer otros pasos (`steps`):** los que el juego pone entre llegar a él y pelear, que con la batalla ganada ya no se harían (quitar a quien corta el paso al Pozo Slowpoke, la Llave Magnética del director), y los que dependen de otra cosa (con Misty, Suicune en la Ruta 25 si ya se le había visto). Solo se aplican los que falten. Y cambios propios de HeartGold o de SoulSilver (`hg`, `ss`).
- **Tampoco se da en un mapa donde salta una escena que el jefe deja lista** (`awayFrom`). El mapa solo crea a los personajes al cargarse: con Misty recibida en la propia Ruta 25, la escena mueve a un Suicune que no está y el juego se cuelga. Un test cruza a todos los jefes con las escenas de todos los mapas.
- **Los objetos clave** van detrás de los que hay en su bolsillo, como en el juego. Si ya los tiene, no se repiten. Si no caben, el jefe entero espera.
- **La guarida de Pueblo Caoba y la Torre Radio son un jefe cada una,** el último (Atenea y Atlas): sus batallas intermedias no dejan la historia en un punto del que se pueda salir.

- **La escena de la puerta del gimnasio espera a que entres en él (`exit`).** En Platino, Brega, Mananti y Acerón dejan lista una escena que salta al entrar en su ciudad, porque el juego da por hecho que sales por la puerta. Dado el líder desde lejos, saltaría al llegar por cualquier otro sitio, con los personajes colocados para la puerta. Lo que la prepara se retiene, y se pone cuando el jugador está dentro de ese gimnasio, aunque ya no haya pareja. La medalla, la MT y los entrenadores llegan como siempre, y el panel dice a qué gimnasio hay que ir (`Story.pending`).
  - Que falta por poner se apunta en la propia partida, con la marca de entrenador vencido del líder, que el juego ni pone ni mira. Así vale en otra sesión y tras cargar un estado, y a quien vence él mismo al líder no se le toca nada. De la medalla y las variables no se puede deducir: el almacén de Rocavelo baja la de Ciudad Pradera, también con Mananti ya vencido.

**El Alto Mando y Lance no se comparten.** El juego borra sus marcas cada vez que entras en la Liga, así que compartirlas impediría volver a combatir contra ellos, y a Lance no hay forma de darlo por vencido sin dar también el final del juego. Cada uno gana su Liga.

**Cada jefe con escena se comprueba dentro del juego con `tools/story/scenes.ts`.** Pone una copia de la partida en el punto de la historia que toca, la lleva al sitio y mira dos veces: sin darlo, la escena tiene que saltar; dado, no, y la que viene después, sí. También comprueba que, estando ya allí, no se da. No hacen falta partidas de cada momento.

**En Platino** (#220), con las mismas reglas:

- **Helio en Pueblo Caelestis también usa `exit`:** al salir de las ruinas, Cintia manda a Ciudad Canal. La MO03 (Surf) llega en el momento, porque sin ella no se puede seguir; solo la escena espera a que el jugador entre en las ruinas.
- **Helio y Saturno en la Base Galaxia esperan a la escena del Lago Agudeza,** que trae al recluta de la llave. Dados antes, se abriría el Monte Corona a quien no ha pasado por los lagos. Saturno va junto con el botón que suelta a los tres Pokémon: tras el combate, el juego no deja salir de la sala sin pulsarlo.
- **La escena de Handsome en el Valle Eólico se da por pasada** con Venus: no abre nada, y quien no tenga la llave no puede entrar en el edificio para que salte al salir.
- **La Master Ball de Helio es un extra (`bonus`):** no hace falta para seguir, así que si no cabe el jefe se da igual, como hace el juego.
- **No se comparten** la Columna Lanza y el Mundo Distorsión (el guion va de Venus y Ceres a la escena de Helio y a otro mapa sin un punto intermedio, y una sola variable lleva todo el avance por el Mundo Distorsión, con sus puzles), la Liga ni las revanchas. Tampoco el rival de la Ruta 201: se saltaría la elección del inicial, que mueve la misma variable.

**En Diamante** (#273), con las mismas reglas. Los guiones no son los de Platino, aunque se parezcan:

- **Fantina es la quinta** y espera a tener la MO03 de Pueblo Caelestis, que es cuando abre su gimnasio. Ella deja la escena de la puerta (Cintia, al salir), y Mananti no.
- **Sí se comparte la Columna Lanza**, hasta Helio. En Platino el guion sigue hasta el Mundo Distorsión. Aquí, vencido Helio, la partida queda en un estado al que el propio juego vuelve si pierdes contra Dialga. Quien lo recibe se encuentra a Dialga esperando y lo pelea en su partida: es un Pokémon que cada uno puede capturar. Espera a los dos reclutas de la entrada.
- **No se comparten** la Liga ni las revanchas, ni los reclutas con guion propio. No existen los combates de Platino con Helio en Caelestis, con Lectro y Fausto en la Zona de Combate ni con Venus y Ceres en la Montaña Dura.
- **Diamante y Platino no se emparejan:** su `storyId` es distinto.

**En Blanco y Negro** (#350), con las mismas reglas. Son los ocho líderes, Cheren, Bel y N:

- **El primer gimnasio y el octavo son un jefe cada uno,** aunque en el primero te toque uno de tres según tu inicial, y en el octavo Iris o Lirio según el juego. Dejan lo mismo en la partida.
- **Usan `exit`** Ciudad Gres, Aloe, Gerania, Junco y Ciudad Caolín.
- **Junco espera a que la partida haya llegado a Ciudad Teja:** el Monte Tuerca pone la variable de la ciudad a 1 sin mirar cuánto valía.
- **El Equipo Plasma no tiene jefes.** Sus combates son de reclutas, y cada uno gana los suyos.
- **No se comparten** los combates de casa del principio, que siguen aunque pierdas; la Liga, con N y Ghechis; lo de después; ni los entrenadores de los estadios de Ciudad Mayólica, que vienen y van.
- Lo que un jefe regala sin que haga falta para seguir (bayas, un Restaurar Todo) es `bonus`. Las MO02 y MO03, `items`.

**En X e Y** (#452), con las mismas reglas. Son los ocho líderes, el rival, los amigos, el profesor Ciprés y los combates con guion del Team Flare:

- **Usan `exit`** Lem, Valeria, Ástrid y Édel. En la torre de Lem se entra por un mapa y se lucha en otro (`exit.room`): vale estar en cualquiera de los dos.
- **Un líder sí se da en su propia sala,** con él delante. Su guion da la medalla y la MT y cambia todo lo demás allí mismo, sin volver a cargar el mapa, así que la partida queda como la deja el juego. Si no, quien había ido al gimnasio con su pareja, que es lo normal, no recibía nada hasta alejarse, y al hablar con el líder tenía que volver a vencerlo. En las demás plantas de la torre de Lem se sigue esperando, por las preguntas a medias.
- **`bonus` es una lista,** porque la fábrica de Poké Balls da la Master Ball y la Maxipepita: el juego deja elegir una y luego da la otra. Cada una se da si cabe.
- **Corelia espera al rival de la Torre Maestra,** y el rival de Ciudad Témpera, a que cada uno haya subido a lo alto de la torre.
- **No se comparten** los combates que siguen aunque pierdas; Corelia en lo alto de la Torre Maestra, que da el Mega-Aro y a Lucario; el último combate con Lysson, que lleva al legendario de cada juego; la Liga y lo de después; ni los reclutas y comandantes que vienen y van con la historia.

**En Esmeralda** (#490), con las mismas reglas. Son los ocho líderes, el rival, Blasco, los jefes de los equipos Aqua y Magma y Máximo Peñas en Cascada Meteoro:

- **Usan `exit`** el museo de Ciudad Portual, Candela y Norman. Petra no: su escena salta en la calle esté uno donde esté.
- **Que la escena sigue pendiente se apunta en tres marcas de entrenador sin usar** (855 a 857): aquí el juego sí marca a los líderes al vencerlos.
- **La escena de la Ruta 128, tras la Caverna Abisal, se da por pasada:** lleva al jugador a una casilla concreta y no abre nada.
- **No se comparten** la Liga; el rival de Ciudad Férrica, que es opcional; los reclutas con guion propio; ni los legendarios de Arrecípolis, que no son un combate contra nadie.

**En Rubí Omega y Zafiro Alfa** (#633), con las mismas reglas. Son los ocho líderes, cuatro combates contra el rival, dos contra Blasco y cinco contra el equipo Aqua o Magma:

- **El equipo cambia con el juego, y el jefe es el mismo:** Aqua en Zafiro Alfa y Magma en Rubí Omega. Una victoria de uno vale en el otro, y `editions` da a cada partida las marcas, la guarida y el prisma de su juego.
- **Se dan al llegar a la puerta del sitio.** El paso justo anterior al combate se da en el mismo mapa, donde no se entrega nada: se salta, con sus escenas cortas, que no dan nada.
- **El Monte Cenizo es una sola victoria,** la de Aquiles o Magno. El comandante va justo antes y a solas no deja nada.
- **El Meteorito son tres objetos,** y el rival de Ciudad Calagua cambia uno por otro (`take`): espera a que la partida tenga el suyo.
- **No se comparten** Aquiles o Magno en la Caverna Abisal, que despierta al legendario de cada juego; el combate junto a Máximo en la Isla del Sur, que da la Megapulsera y a Latios o Latias; los reclutas con guion propio; ni la Liga y lo de después. Tampoco se copia el muñeco de adorno de la habitación del rival, que depende del protagonista.

## Alternativas consideradas

- **Dar siempre y saltar hacia delante:** aunque los dos hayan luchado juntos, puede dejar a alguien sin Surf.
- **Dar también lo que se salta (Surf, los objetos, las escenas):** habría que rehacer media historia a mano para cada jefe.
- **Dejar lista la escena de la puerta sin esperar:** salta en medio de la ciudad.
- **Dar esa escena por pasada:** la historia no se pararía, pero nadie contaría a dónde hay que ir después. Por eso se espera a que entres en el gimnasio y se avisa.
- **Compartir la Liga:** tiene sentido cuando se combata juntos (fase 2).

## Consecuencias

- Quien va por detrás no ve al momento lo que ha ganado su pareja: le llega al alcanzar ese punto. El panel aún no dice que hay un jefe esperando.
- Con la escena de la puerta pendiente, la historia no sigue hasta que el jugador va a ese gimnasio: por eso el aviso del panel no se quita.
- Un jefe nuevo pide decidir su `ready`, su `done` y sus `steps` leyendo su guion entero, con sus llamadas con condición, **lo que pasa entre llegar a él y pelear, y lo que viene después**, y pasar `scenes.ts`.
- Con el jefe delante no se da, salvo los líderes de X e Y: quien va directo a Protón o a Atlas lo combate, aunque su pareja ya lo haya vencido.
- Los números de los mapas y las casillas de `scenes.ts` salen de pret. La herramienta cambia el destino de una puerta mientras el juego funde a negro: si una versión del núcleo lo impidiera, fallaría al llegar, no en silencio.
- Comprobado con SoulSilver España. Falta HeartGold, donde cambian el ala, la campana y el sitio del baile. Los jefes de Platino, con España y Europa (inglés). Los de Diamante, con España: también perder contra Dialga tras recibir a Helio. Vencerlo o capturarlo así no se ha probado. En Blanco y Negro, con España: las escenas de los 22 jefes en Blanco y las de los líderes, Cheren y N en Negro. En X e Y (Europa 1.0), las de todos en los dos, menos Amapola y Melia en los Laboratorios Lysson, que solo se han dado, guardado y releído. Jugar la historia entera seguida, recibiendo jefes, no se ha probado. En Esmeralda (España e inglés), las escenas de 19 jefes; los otros cinco solo se han dado, guardado y releído. En Rubí Omega y Zafiro Alfa (Europa, revisión 2), las escenas de los 11 combates en los dos.
- Sin comprobar: vencer a los Electrode de la guarida y recibir la MO05 de Lance tras haber recibido a Atenea. Lance está y habla, y es el mismo estado en que queda el juego si sales y vuelves a entrar.
