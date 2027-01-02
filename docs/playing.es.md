# Cómo se juega con ss-link

ss-link abre tu propio juego de Pokémon en el PC y lo conecta con los de tus amigos por internet. Cada uno juega su partida. Os veis andando por el mapa, podéis hacer la historia juntos y combatir codo con codo o uno contra otro.

Esta guía empieza desde cero. Si solo quieres ponerte a jugar, lee hasta [Juega con un amigo](#juega-con-un-amigo) y vuelve cuando te haga falta lo demás.

## Antes de empezar

Necesitas:

- Un PC con Windows 10 u 11 de 64 bits.
- Tu propia ROM: un archivo con una copia del cartucho de tu juego. ss-link no incluye ningún juego, y no te vamos a decir dónde conseguirlo. [Comprueba que tu juego y su idioma funcionan](games.es.md).
- Para Pokémon X e Y, algo más: mira [qué necesitan](games.es.md#pokémon-x-e-y).

El mando es opcional. Si quieres jugar con amigos, cada uno necesita también la app y su propia ROM.

## Instalar

1. Descarga [ss-link-Setup.exe](https://github.com/SamuelFriasNieto/ss-link/releases/latest/download/ss-link-Setup.exe) y ábrelo.
2. Windows avisa de que no conoce al editor, porque la app aún no lleva firma digital. Pulsa **Más información** y luego **Ejecutar de todas formas**.
3. La app se instala y se abre sola. También la tienes en el escritorio y en el menú Inicio.

La app sale en español, en inglés, en portugués de Brasil o en francés, según tu Windows. Puedes cambiarlo en **Ajustes → Aspecto**. Tu juego sigue en su idioma.

### Si Windows la bloquea

Si no te sale **Ejecutar de todas formas**, tienes activado el *Control inteligente de aplicaciones* (Seguridad de Windows → Control de aplicaciones y navegador). No deja abrir aplicaciones sin firmar. Antes de desactivarlo, lee lo que dice Windows en esa pantalla: en algunas versiones no se puede volver a activar sin reinstalar el sistema.

### Versiones nuevas y desinstalar

Las versiones nuevas se descargan solas. Cuando hay una lista, la app te avisa, y la usa la próxima vez que la abras o al momento con **Reiniciar ahora**. Guarda antes dentro del juego: lo que no hayas guardado ahí se pierde, igual que al apagar la consola.

Para desinstalarla, ve a Configuración → Aplicaciones en Windows. Tus partidas se quedan en `%APPDATA%\ss-link\`. Puede que queden archivos de la app en `%LOCALAPPDATA%\sslink\`: esa carpeta la puedes borrar, porque no tiene partidas.

## Abre tu juego

Pulsa **Abrir una ROM** y elige tu archivo: `.nds` en los juegos de DS, `.3ds` o `.cci` en Pokémon X e Y, y `.gba` en Pokémon Esmeralda, que [todavía no está en la app instalada](#pokémon-esmeralda). Si lo tienes en un `.zip`, descomprímelo antes.

El juego arranca y se juega como en la consola. Estos son los botones principales, con las letras de un teclado QWERTY; [los demás están más abajo](#controles):

| Botón | Teclado | Mando (Xbox / PlayStation) |
|---|---|---|
| Moverte | Flechas | Cruceta o stick izquierdo |
| A | `X` | Derecha (B / ○) |
| B | `Z` | Abajo (A / ✕) |
| X | `S` | Arriba (Y / △) |
| Start | `Enter` | Start |
| Pantalla táctil | Ratón | — |

**Guarda dentro del juego, desde su propio menú, antes de cerrar la app.** Esa es tu partida, como en la consola.

La próxima vez, la portada enseña tu juego, dónde guardaste y tu equipo. Pulsa **Seguir jugando** para continuar. Las carátulas de abajo son tus otros juegos, y **Cambiar de ROM** elige otro archivo del mismo juego. Cada ROM conserva su partida.

Si la app dice que tu versión no está verificada, puedes jugar igual: [esto es lo que significa](games.es.md#qué-te-dice-la-app-de-tu-rom).

## Juega con un amigo

Una **sala** es el sitio donde os juntáis. Caben 8 jugadores.

1. Uno pulsa **Crear sala**, escribe su nombre y recibe un código de 6 caracteres, como `K7QX2M`. Pulsa el código para copiarlo y mándaselo a tus amigos.
2. Los demás pulsan **Tengo un código**, lo escriben y pulsan **Unirse**.
3. Cada uno abre su juego. Ya está: estáis conectados.

Puedes entrar en una sala antes o después de abrir un juego, y sigues en ella si cambias de juego. La app recuerda tu nombre y el último código, así que la próxima vez basta con pulsar **Unirse**. Cualquiera que tenga el código puede entrar: dáselo solo a quien quieras que esté.

En la columna de la derecha del juego sale cada persona, con dónde está y su equipo en pequeño. Debajo de un amigo con el que puedas emparejarte, **Jugar en pareja** os permite [hacer la historia y combatir juntos](#haced-la-historia-juntos). Pulsa a una persona (la flecha indica a quién se puede abrir) para ver su equipo entero y, si es un amigo, estos botones:

- **Seguir**: una flecha encima del juego te lleva hasta ella.
- **Retar**: [combatís uno contra otro](#combate-contra-un-amigo).
- **Intercambiar**: [os cambiáis un Pokémon](#intercambiar-pokémon) (HeartGold, SoulSilver, Platino, Diamante, Perla, Negro, Blanco, X e Y).

Debajo está el chat. Funciona juegue cada uno a lo que juegue.

### Qué juegos se encuentran

| Si juegas a… | En el mapa ves a quien juega a… | Puedes emparejarte y combatir con… |
|---|---|---|
| HeartGold o SoulSilver | HeartGold o SoulSilver | HeartGold o SoulSilver |
| Platino | Platino, Diamante o Perla | Platino |
| Diamante o Perla | Diamante, Perla o Platino | Diamante o Perla |
| Negro o Blanco | Negro o Blanco | Negro o Blanco |
| X o Y | X o Y | X o Y |
| Esmeralda | Esmeralda | Esmeralda |

Vuestros juegos pueden estar en idiomas distintos. Quienes juegan a HeartGold, SoulSilver, Platino, Diamante y Perla ven también el equipo de los demás y dónde están, aunque no puedan encontrarse en el mapa. Con cualquier otra mezcla compartís la sala y el chat.

### Os veis por el mapa

Cuando un amigo está en tu mapa, anda por tu juego como un personaje más. En la calle lo ves hasta a 20 casillas. Puedes atravesarlo.

- **Habla con él** con la A para abrir un menú en el que puedes retarlo o intercambiar.
- **Manda un emote** con las teclas `1` a `8` o el stick derecho del mando: sale un bocadillo sobre tu personaje durante 2 segundos.
- **Síguelo** para saber siempre dónde está. Una etiqueta te dice a qué distancia, con una flecha de su color. Puedes seguir a varios a la vez.

Mientras estás en un menú, una conversación o un combate, puede que tus amigos desaparezcan un momento. Es a propósito: así nunca acaban en tu partida guardada.

## Haced la historia juntos

Pulsa **Jugar en pareja** debajo del nombre de tu amigo en la sala. Si sois cinco o más, pulsa antes al amigo. La app os explica a los dos lo que se comparte antes de empezar (si quitas ese aviso al pedirlo, se recupera en **Ajustes → Partida**). Si acepta, sois pareja en esas dos partidas, y la app lo recuerda para la próxima vez.

Para veros en el mapa no hace falta: basta con estar en la misma sala.

Desde ese momento:

- **Lo que gana uno cuenta para los dos.** Si tu pareja vence a un líder de gimnasio, recibes la medalla, la MT y lo que venga después en la historia, aunque no estuvieras conectado.
- **Combatís juntos.** Cuando un entrenador reta a uno, el otro se puede unir.
- **Los entrenadores no se repiten.** Los que vence tu pareja en las rutas y en los gimnasios dejan de retarte.

También funciona con tu rival y con los malos de cada juego. En [lo propio de cada juego](#lo-propio-de-cada-juego) está lo que no se comparte.

Lo que conviene saber:

- Las victorias de tu pareja llegan cuando tu personaje está libre en el mapa, y la app te avisa. **Guarda dentro del juego para conservarlas.**
- Si no estabais juntos en la sala, solo recibes lo que tu pareja tenía guardado.
- Nunca te quita nada que ya tengas. Una vez que guardas, lo recibido no se puede deshacer.
- Si vas por detrás, algunas victorias esperan a que llegues a ese punto de la historia. Así no te saltas nada que necesites, como Surf.
- A veces hay que entrar en un sitio y volver a salir para que siga la historia. La app te dice en cuál.
- **Deshacer pareja** deja de compartir. Lo que ya tienes se queda.

### Combates con tu pareja

Cuando un entrenador reta a uno, al otro le sale **¿Te unes?**, esté donde esté. Si pulsa **Unirme**, es un combate doble: cada uno lleva a sus tres primeros Pokémon que puedan luchar y maneja solo los suyos.

- El retado espera hasta un minuto. **Pelear a solas** empieza sin esperar.
- Si ganáis, los dos os lleváis la experiencia y el dinero. Si perdéis, los dos volvéis al Centro Pokémon.
- Si un Pokémon quiere aprender un quinto movimiento, la app te pregunta cuál olvida.
- Un entrenador con un solo Pokémon saca otro parecido, para que haya uno por cada uno de vosotros.
- Con **Unirme siempre sin preguntar**, la app deja de preguntar. Para volver atrás, pulsa **Preguntarme antes** en la sala.

No te puedes unir al primer combate contra el rival, a los que el juego deja perder ni a los que ya tienen a un personaje de la historia luchando a tu lado.

Si se corta la conexión, espera: tenéis 20 segundos para volver. Si se va quien se unió, el juego elige por sus Pokémon hasta el final. Si se va el retado, al otro no le cuenta el combate.

### Salvajes en pareja

Si tu pareja está a 8 casillas o menos cuando aparece un Pokémon salvaje, se une sola y lucháis contra dos. Los podéis capturar. Se quita con **Unirme a los salvajes de mi pareja**, en la sala.

Luchas a solas si llevas un repelente puesto y con los Pokémon especiales, como los errantes.

### La Liga Pokémon en pareja

Cada uno gana su propia Liga, pero podéis hacerla codo con codo. Si los dos habláis con el mismo miembro del Alto Mando, combatís juntos y cuenta en las dos partidas. La app te avisa cuando tu pareja te está esperando.

## Combate contra un amigo

Pulsa a un amigo en la sala y luego **Retar**, o háblale en el mapa con la A. Eliges si es individual o doble, si da experiencia y si apostáis dinero.

En el Subsuelo de Diamante, Perla y Platino no se puede.

## Intercambiar Pokémon

HeartGold, SoulSilver, Platino, Diamante y Perla se pueden cambiar Pokémon entre sí, Negro y Blanco también entre ellos, y lo mismo X e Y, en cualquier idioma. Pulsa a un amigo en la sala y luego **Intercambiar**, o háblale en el mapa con la A. Cada uno elige un Pokémon de su equipo, y ves el del otro antes de decir que sí. Cuando los dos habéis pulsado **Aceptar el cambio**, sale la escena de intercambio del propio juego, y los Pokémon que evolucionan así, evolucionan, también Karrablast y Shelmet si cambiáis uno por el otro.

- **El juego guarda solo**, antes y después de la escena, así que un intercambio no se puede deshacer. El primer guardado tarda unos segundos con el mapa quieto: no cierres la app.
- No puedes dar tu último Pokémon capaz de luchar, uno que lleve una carta ni el Pichu de la oreja picuda.
- Cada juego solo acepta lo que conoce. Por ejemplo, Diamante y Perla no tienen la Griseosfera ni las formas nuevas de Rotom, Giratina y Shaymin, y solo HeartGold y SoulSilver tienen bonguris.
- En el Subsuelo no se puede intercambiar.
- En Negro y Blanco no se puede si has empezado una partida nueva y el cartucho todavía tiene otra: el juego no deja guardar encima.
- En X e Y no se puede en las calles de Ciudad Luminalia, donde guardar puede estropear la partida: entra antes en un edificio.
- Los estados de guardado se bloquean mientras dura.

En Rubí Omega, Zafiro Alfa y Esmeralda todavía no se puede.

## Lo que te cuenta la app mientras juegas

La columna de la derecha lee tu juego y te ayuda sin salir de él:

- **Dónde estás**, con los Pokémon salvajes que salen ahí, a qué nivel y cada cuánto. Una Poké Ball llena es que ya lo has capturado; una vacía, que solo lo has visto. Pulsa un Pokémon para ver qué puede llevar, qué puntos de esfuerzo da y qué movimientos aprende.
- **El buscador**: escribe un Pokémon o un objeto en la caja de arriba y te dice dónde encontrarlo en todo el juego.
- **Enseñar también** (Esmeralda): lo que al principio está oculto, para no destriparlo. Eliges qué quieres ver, o **Todo**: las casillas exactas donde pica Feebas en tu partida, los errantes Latias y Latios, los Pokémon que pedían un evento de Nintendo y los de la Pirámide Batalla y el Pike Batalla. El buscador también sigue lo que elijas.
- **Los objetos**: los dos más cercanos, con a cuántos pasos están y hacia dónde. **Todos los objetos** enseña los del mapa entero y tacha los que ya tienes. Los ocultos salen como «???» para no destriparlos; **Nombrar ocultos** te dice cuáles son. En Esmeralda están también las bayas de los árboles, solo en la lista entera.
- **Tu equipo**: pulsa tu nombre en la sala. Pulsa un Pokémon para ver sus datos y los movimientos que le quedan por aprender.
- **Tu rival**, durante un combate. Lo que enseña lo eliges en **Ajustes → Partida**: puedes esconder lo que prefieras descubrir por tu cuenta.

El buscador no lo tiene todo: faltan los árboles de Golpe Cabeza, la Zona Safari, algunos enjambres, los errantes (salvo en Esmeralda), los regalos y las evoluciones. En los objetos tampoco están las tiendas ni unos pocos regalos.

Si no quieres la columna, **Opciones → Ocultar la columna** le da su hueco al juego. En **Ajustes → Aspecto** puedes quitar solo algunas de sus partes.

Con Discord abierto en el mismo equipo, tu perfil enseña que juegas con SS Link, a qué juego y desde cuándo, pero nunca tu sala. Se apaga en **Ajustes → Aspecto**.

## Más fácil, más difícil o más rápido

Nada de esto viene encendido. Se cambia cuando quieras en **Ajustes → Partida**, salvo lo que diga otro sitio.

- **Dificultad**: los jefes llevan más Pokémon. Con **Hard**, hasta dos más; con **Harder**, todos los que puedan. Algunos jefes conservan siempre su equipo: mira [cada juego](#lo-propio-de-cada-juego).
- **Igualar niveles**: los niveles de tus rivales suben hasta los de tu equipo. Nunca bajan.
- **Experiencia para el resto del equipo**: los Pokémon que no combaten ganan entre el 50 y el 100 % de lo que ganan los demás. Los que combaten no pierden nada.
- **Tope de nivel**: tus Pokémon dejan de ganar experiencia al llegar al nivel del siguiente líder de gimnasio. Se puede subir o bajar con **Desfase**.
- **Revancha con entrenadores vencidos**: habla con un entrenador o un líder al que ya hayas vencido y podrás volver a combatir, con su equipo de siempre. Los rivales y el Alto Mando no la ofrecen. En Esmeralda, Rubí Omega y Zafiro Alfa, si un entrenador te espera con una revancha del PokéNav, primero va esa, con el equipo que le pone el juego.
- **Texto instantáneo**: los mensajes salen enteros de golpe.
- **Repelente**, en la columna: **Débiles** evita a los salvajes de nivel inferior al primero de tu equipo, y **Todos**, a cualquiera mientras andas. Se apaga al cerrar el juego.
- **Curar**, junto a tu equipo en la sala: deja a tu equipo como si salieras de un Centro Pokémon. Funciona en el mapa, no en los combates.

En pareja, la dificultad y los niveles son de los dos. Todo lo demás es solo tuyo.

## Controles

Estos son los de fábrica, con las letras de un teclado QWERTY. En otro, **Ajustes → Controles** te dice qué teclas son. Ahí también se cambian: pulsa una casilla y luego la tecla o el botón.

| Botón | Teclado | Mando (Xbox / PlayStation) |
|---|---|---|
| Cruceta | Flechas | Cruceta o stick izquierdo |
| A | `X` | Derecha (B / ○) |
| B | `Z` | Abajo (A / ✕) |
| X | `S` | Arriba (Y / △) |
| Y | `A` | Izquierda (X / □) |
| L / R | `Q` / `W` | LB / RB |
| Start | `Enter` | Start |
| Select | `Mayús` derecha | Back |
| Pantalla táctil | Ratón en la pantalla de abajo | — |
| Botón deslizante (X e Y) | `I` `J` `K` `L` | Stick izquierdo |
| Emotes | `1` a `8` | Stick derecho |
| Frenar / acelerar | `,` / `.` | LT / RT |
| Intercambiar pantallas | `E` | R3 |

En el mando cuenta la posición que tiene cada botón en la consola, así que la A es el de la derecha. Vale cualquier mando que reconozca Windows. Si el tuyo no sale, pulsa uno de sus botones con la app delante.

## Velocidad, sonido e imagen

Los iconos de encima de la columna son, por orden: volver a los juegos, estados de guardado, sonido, pantalla completa y **Opciones**.

- **Velocidad**: de 0,5× a 5×. Si tu PC no llega, la app baja a la más alta que pueda mantener.
- **Música y efectos a 1×**: suenan normales aunque aceleres el juego.
- **Hora del juego**: déjala en la de tu reloj, o fíjala en la mañana, el día, la tarde o la noche.
- **Tamaño** y **Disposición**: cuánto ocupan las pantallas, y si van apiladas o lado a lado.
- **Pantalla completa**: solo el juego. `Esc` para salir.

En **Ajustes → Vídeo** tienes además:

- **Resolución**: con 2× o 3×, todo lo que está en 3D sale mucho más definido. Necesita una tarjeta gráfica con OpenGL 4.3, o la que ya piden X e Y. Se ve la próxima vez que abras un juego.
- **Filtro de imagen**: cómo se amplía la imagen. **Píxeles** la deja tal cual.
- **Panorámica**: en el mapa, la pantalla de arriba enseña más mundo a los lados. Los combates y los menús se quedan igual. X e Y no la necesitan.

En Esmeralda no están la resolución ni la panorámica.

## Tus partidas

Hay dos formas de guardar, y no son lo mismo:

- **Guardar dentro del juego**, desde su menú. Esta es tu partida de verdad. La app la escribe en el disco en unos segundos, y también al cerrar la ventana.
- **Los estados de guardado**: una foto del momento exacto. Hay 4 huecos por ROM. `F1` a `F4` los cargan, y `Mayús` izquierda con `F1` a `F4` los guarda. Guardar en un hueco ocupado lo sustituye sin preguntar. **Deshacer carga** te devuelve a donde estabas antes de la última carga.

Los estados no sustituyen a guardar dentro del juego. Cargar uno no toca tu partida, pero si después guardas dentro del juego, esa pasa a ser tu partida.

### Recuperar una partida anterior

Tus partidas están en `%APPDATA%\ss-link\saves\`. La primera vez que guardas en cada sesión, la app deja una copia de la anterior, que acaba en `.sav.bak`. Si guardas después de cargar un estado, también se queda la que tenías, que acaba en `.sav.estado.bak`. Solo hay una de cada.

Para volver a esa copia:

1. Cierra la app.
2. En esa carpeta, lleva a otro sitio el archivo que acaba en `.sav`.
3. Cambia el nombre de la copia para que acabe en `.sav`, sin el `.bak` ni el `.estado.bak`.

Windows esconde el final de los nombres. Para verlo, activa **Ver → Mostrar → Extensiones de nombre de archivo** en el Explorador de archivos.

## Lo propio de cada juego

### HeartGold y SoulSilver

- A tus amigos los sigue su Pokémon por el mapa, también si es variocolor.
- El Team Rocket, las chicas kimono y Rojo también se comparten con tu pareja. El Alto Mando y el Campeón, no.

### Platino, Diamante y Perla

- Ves también el enjambre de hoy, los del Pokéradar y el Pokémon del día.
- Mientras te acompaña un personaje de la historia, como en el Bosque Vetusto, no hay combates en pareja.
- Con el Pokéradar y en el Gran Pantano, cada uno lucha con sus salvajes.
- Tras algunas victorias hay que entrar en un gimnasio y volver a salir: los de Brega y Acerón, y también el de Mananti en Platino y el de Fantina en Diamante y Perla. En Platino, tras Helio en Pueblo Caelestis, son las ruinas.
- En Platino no se comparte lo que pasa en la cima del Monte Corona ni en el Mundo Distorsión. En Diamante y Perla sí se comparte vencer allí a Helio, pero cada uno se enfrenta a Dialga o Palkia en su partida.
- En Diamante y Perla, la dificultad no da más Pokémon a los líderes, al Alto Mando ni a Cintia.

### Negro y Blanco

- En los combates en pareja cada uno lleva su equipo entero, y la experiencia se reparte al final.
- La Liga Pokémon: podéis ir en cualquier orden, y quien llega primero espera al otro. N, Ghechis y Mirto también cuentan en las dos partidas si os enfrentáis a ellos juntos.
- Cuando Cheren lucharía a tu lado, tu pareja ocupa su sitio. Los combates triples y rotatorios son los de siempre.
- Si uno se va a mitad de un combate, los dos volvéis a justo antes.
- Con los salvajes, capturar uno acaba el combate para los dos. En la hierba oscura y con los enjambres, cada uno lucha con los suyos.
- Se comparten Cheren, Bel y N, pero no los reclutas del Equipo Plasma, los primeros combates en casa ni nada desde la Liga.
- Tras ganar los gimnasios de Ciudad Gres, Ciudad Esmalte, Ciudad Loza, Ciudad Teja o Ciudad Caolín, el otro tiene que entrar y volver a salir.
- La experiencia para el resto del equipo se ajusta al nivel de cada Pokémon, como hace el Repartir Experiencia. Uno de nivel bajo puede ganar más que el que combate.
- La dificultad no da más Pokémon a los líderes, a Ghechis, a Mirto ni a Cintia.
- **Débiles** no evita a los de la hierba que se mueve. **Todos**, sí.

<a id="pokemon-x-e-y"></a>

### Pokémon X e Y

Son los primeros juegos de 3DS. Tienen todo lo de esta guía.

Lo que cambia:

- Con los salvajes, solo se puede lanzar una Ball cuando queda uno, y capturarlo acaba el combate para los dos. En las hordas, con los que están al acecho y en el Safari Amistad, cada uno lucha con los suyos.
- Ves a tus amigos con la ropa, el peinado y el tono de piel que llevan. Tardan un par de segundos en aparecer, mientras el juego carga su ropa. Cuando sois muchos en un mismo sitio y al juego le falta memoria, algunos se ven como el chico o la chica de serie.
- Tus amigos van siempre a pie, aunque vayan en bici, en patines o montados en un Pokémon.
- En los combates en pareja cada uno lleva su equipo entero y puede megaevolucionar a un Pokémon. Si uno se va a la mitad, los dos volvéis a justo antes del combate.
- Cuando un personaje lucharía a tu lado, tu pareja ocupa su sitio. Los combates triples, rotatorios y aéreos son los de siempre.
- Cuando combatís uno contra otro con experiencia, cada uno se queda la que ha ganado, aunque pierda o alguien se vaya a la mitad.
- Corelia no ofrece la revancha: cuando la vences, se va de su gimnasio y no vuelve.
- No se comparten Corelia en lo alto de la Torre Maestra, el último combate con Lysson ni nada desde la Liga.
- Tras Lem hay que entrar en la Torre Prisma y volver a salir, y tras los gimnasios de Ciudad Romantis, Ciudad Fluxus y Ciudad Fractal, en el gimnasio.
- La dificultad da más Pokémon a tu rival, a tus amigos, a los científicos del Team Flare, a Lysson, a Corelia, a Amaro y a Lem. Los demás conservan su equipo.
- **Débiles** no evita a los que saltan de los arbustos, las sombras o el techo. **Todos**, sí.
- La primera vez que ves cada sitio, el juego puede ir más lento un momento.

**En Ciudad Luminalia, guarda bajo techo.** El juego original tiene un fallo: si guardas en algunas calles de la ciudad, puede quedarse atascado al continuar. Si te pasa, ss-link se da cuenta a los 10 segundos, más o menos, y te ofrece **Recuperar partida**: sigues dentro de un edificio de la misma calle, con todo lo demás como estaba. Tu partida original se queda al lado, con un nombre que acaba en `.sav.reparada.bak`.

### Pokémon Esmeralda

**Todavía no está en la app instalada**: de momento, solo en la versión de desarrollo.

Es el primer juego de Game Boy Advance y acaba de llegar. Lo que funciona:

- Jugar y guardar, con estados de guardado, velocidad, mando y filtros de imagen.
- Tu equipo, con sus datos y los movimientos que le quedan por aprender.
- Los Pokémon salvajes y el buscador, con los brotes masivos y con Feebas. Algunas cosas están ocultas hasta que las pides en **Enseñar también**.
- El texto instantáneo, en el mapa y en los combates.
- Curar el equipo desde la sala, y el repelente. En la Pirámide y el Pike Batalla, **Débiles** no hace nada: ahí tampoco valen los Repelentes del juego.
- Los objetos del mapa: los del suelo, los ocultos, los que te dan y las bayas de los árboles.
- Hacer la historia juntos: los líderes, tu rival, Blasco, los equipos Aqua y Magma y los entrenadores del camino. Cada uno gana su Liga Pokémon, pero podéis pelearla juntos. Tampoco se comparten el combate opcional con tu rival en Ciudad Férrica, la familia que reta seguida en la Ruta 111 ni los entrenadores de la caseta de la playa.
- Combatir en pareja contra entrenadores, con el juego de cada uno en español o en inglés. Lleváis cada uno a vuestros tres primeros Pokémon que puedan luchar. Si uno se va a mitad, los dos volvéis a justo antes del combate.
- Los salvajes con tu pareja, en la hierba, las cuevas y el agua. Tu Poké Ball va al que tienes enfrente, o al otro si ese ha caído, y capturar a uno acaba el combate para los dos. De la bolsa solo se pueden usar Poké Balls. Luchas a solas en la Zona Safari, en la Pirámide y el Pike Batalla, y contra los legendarios, los errantes y los de un brote.
- Combatir contra un amigo, en individual o en doble. Huir es rendirse.
- En el combate junto a Máximo, en el Centro Espacial de Ciudad Algaria, tu pareja ocupa su sitio. Cada uno lucha con tres: elige los tuyos como siempre.
- La dificultad, igualar niveles, la experiencia para el resto del equipo y el tope de nivel. Llevan más Pokémon los líderes, tu rival, Blasco, Silvina, Magno y Tatiano. Los demás conservan su equipo.
- La revancha con entrenadores y líderes vencidos. Erico deja su gimnasio una temporada durante la historia: hasta que vuelve, no se puede repetir.
- Tu rival, durante un combate. En el Frente de Batalla sale su equipo, pero no el nombre del entrenador.
- Las salas: el chat y, con los amigos que juegan a Esmeralda, su equipo, y os veis por el mapa, con los emotes y la flecha para seguir a alguien, y podéis hablaros con la A. En bici, los amigos llevan siempre la de carreras.

Lo que aún falta: los intercambios.

Lo que cambia:

- Solo va en español y en inglés. En otros idiomas puedes jugar y guardar, pero la app no enseña nada de tu juego.
- El juego cuenta desde la hora que pones en el reloj de tu cuarto. Si no era la de verdad, **Hora del juego** no coincidirá.

## Si algo va mal

- **La app no acepta mi ROM.** Mira [qué juegos funcionan](games.es.md) y [qué archivo necesitas](games.es.md#qué-rom-necesitas).
- **Dice que mi versión no está verificada.** Puedes jugar. Si algo no va, [cuéntanoslo](#cuéntanoslo).
- **No veo a mi amigo en el mapa.** Comprueba que vuestros juegos [se encuentran](#qué-juegos-se-encuentran), que los dos habéis pasado de la pantalla de título y que estáis en el mismo sitio.
- **No puedo entrar en la sala.** Revisa el código. Si la app dice que es demasiado antigua, ciérrala y vuelve a abrirla para que se actualice.
- **El juego va lento.** Baja la velocidad, y la resolución en **Ajustes → Vídeo**.
- **No me funciona el mando.** Pulsa uno de sus botones con la app delante, y mira **Ajustes → Controles**.
- **Un juego de DS no arranca.** La app no necesita la BIOS de la consola, pero si tienes la tuya, prueba a copiar `bios7.bin`, `bios9.bin` y `firmware.bin` en `%APPDATA%\ss-link\system\`.
- **He perdido parte de la partida.** Mira [cómo recuperar una anterior](#recuperar-una-partida-anterior).

### Cuéntanoslo

Dínoslo en [Discord](https://ss-link-app.vercel.app/discord) o con [un formulario de GitHub](https://github.com/SamuelFriasNieto/ss-link/issues/new/choose). Incluye lo que te da **Ajustes → Diagnóstico → Copiar**: dice qué juego y qué versión tienes, y nada personal. No compartas ROMs ni partidas.

La app también envía avisos anónimos de qué juegos se abren y qué falla. [Esto es exactamente lo que envía](../README.md#what-the-app-sends) (en inglés).
