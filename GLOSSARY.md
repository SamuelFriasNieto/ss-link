# Glosario de ss-link

Las palabras con las que hablamos de jugar juntos a un juego de Pokémon en ss-link. El código, los ADR, la interfaz, los mapas y los tickets usan estas, y no las que aparecen en _Evitar_.

## El juego y sus datos

**Juego**:
Un título de una consola que la app sabe jugar, como HeartGold o SoulSilver, sin importar la región ni el idioma.
_Evitar_: título, ROM

**Versión**:
Un juego en una región y un idioma concretos (p. ej. SoulSilver en español), con su propia ROM.
_Evitar_: edición, release

**Partida**:
Lo que el jugador ha guardado dentro del juego, como en una consola.
_Evitar_: save, guardado, archivo de guardado

**Estado**:
Una foto del momento exacto del emulador, en uno de sus huecos, que no sustituye a la partida.
_Evitar_: save state, punto de guardado

**Motor**:
Lo que sabe jugar a todos los juegos de una generación de una consola, como la cuarta en DS (HeartGold, SoulSilver, Diamante, Perla y Platino); cada juego y cada versión le llegan como datos.
_Evitar_: emulador, núcleo

## La sala

**Sala**:
Un grupo de hasta 8 jugadores conectados con un código de 6 caracteres, sea cual sea el juego al que juega cada uno.
_Evitar_: lobby, servidor, partida online

**Jugador**:
Una persona en la sala, con su nombre, su juego y su partida.
_Evitar_: usuario, peer, cliente

**Amigos en el mapa**:
Los demás jugadores de la sala, que andan por tu juego como personajes, sin quedarse nunca en tu partida.
_Evitar_: fantasmas, NPC

**Pokémon que sigue**:
El primer Pokémon del equipo de un jugador, que anda detrás de su personaje y que los demás también ven en el mapa.
_Evitar_: follower, acompañante

**Emote**:
Un bocadillo que un jugador lanza sobre su personaje para que lo vean los demás.
_Evitar_: emoji, reacción

**Seguir a un jugador**:
Tener sobre el juego una flecha y una etiqueta que dicen dónde está otro jugador de la sala; no tiene nada que ver con el _Pokémon que sigue_.
_Evitar_: track, rastrear, localizar

## La pareja

**Pareja**:
Dos jugadores de la sala, con un juego compatible, que comparten la historia y los combates en pareja; cada jugador tiene como mucho una por partida.
_Evitar_: grupo, equipo, compañeros de sala, party

**Emparejar**:
Que dos jugadores pasen a ser pareja, con una propuesta y una aceptación.
_Evitar_: vincular, enlazar, link

**Historia compartida**:
Lo que uno de la pareja gana en la historia (medallas, jefes, entrenadores vencidos) y que llega a la partida del otro.
_Evitar_: sincronización, progreso compartido

**Jefe**:
Un entrenador clave del juego, al que la dificultad trae Pokémon de más: los líderes de gimnasio, el rival, el Alto Mando y el Campeón, y los jefes del equipo villano (los ejecutivos del Team Rocket en HG/SS; Mars, Jupiter, Saturn y Cyrus en Platino), y en HG/SS también las chicas kimono, Azul y Rojo; un recluta nunca lo es, aunque dé algo necesario. La victoria de la mayoría llega a la partida del otro (ver _Historia compartida_).
_Evitar_: boss, evento

**Rival**:
El rival de la historia del juego, el que eligió la inicial que el jugador no cogió; nunca cualquier entrenador contra el que se lucha.
_Evitar_: oponente, enemigo

**Entrenador corriente**:
Un entrenador del juego que no es un jefe, como los de las rutas y los gimnasios.
_Evitar_: entrenador de ruta, route trainer, NPC

**Combate en pareja**:
Un combate doble en el que los dos de la pareja luchan juntos, cada uno con sus Pokémon, contra un entrenador del juego.
_Evitar_: co-op, multi, duelo

**Contrario**:
El entrenador, o los dos, que están al otro lado de un combate en pareja.
_Evitar_: rival, oponente, enemigo

**Acompañante de la historia**:
Alguien que la historia pone a luchar a tu lado en un combate doble, como Lance en la guarida Rocket; en un combate en pareja, su sitio lo ocupa el otro de la pareja. Los que caminan contigo por un mapa (Cheryl o Riley en Platino) no dejan sitio: con ellos se lucha a solas.
_Evitar_: aliado, compañero de la IA, partner

**Salvajes en pareja**:
Un combate doble de los dos de la pareja contra dos Pokémon salvajes, en el que cada uno puede capturar.
_Evitar_: doble salvaje, encuentro compartido, alianza contra salvajes, team-up

## Entre jugadores

**Intercambio**:
Dar un Pokémon a otro jugador de la sala a cambio de uno suyo.
_Evitar_: trade, cambio

**Oferta**:
El Pokémon del equipo que cada jugador pone en un intercambio, y que el otro ve antes de confirmar.
_Evitar_: propuesta (es la petición de intercambiar), selección

**Combate entre jugadores**:
Un combate de un jugador de la sala contra otro, con las opciones que se pactan al retar (como una apuesta).
_Evitar_: PvP, duelo, batalla online

**Reto**:
La propuesta de un combate entre jugadores, con sus opciones, que hace quien reta y que quien recibe el reto acepta o rechaza.
_Evitar_: desafío, invitación, «retado» (en un combate en pareja es el jugador al que reta un entrenador del juego)

## Opciones de juego

**Reparto de experiencia**:
La parte de la experiencia que ganan los Pokémon del equipo que no combaten.
_Evitar_: Repartir Experiencia (es el objeto del juego), exp share

**Tope de nivel**:
El nivel, marcado por el siguiente líder, a partir del cual los Pokémon de un jugador dejan de ganar experiencia en los combates.
_Evitar_: level cap, límite de nivel

**Dificultad**:
Cuántos Pokémon trae un jefe en un combate en pareja: Normal (su equipo), Hard o Harder; la elige la pareja.
_Evitar_: modo difícil, Vanilla

**Pokémon de más**:
Los que la dificultad añade a un jefe, sacados de los equipos posteriores que el juego le da, que son sus fuentes.
_Evitar_: extra Pokémon, refuerzos

**Igualar niveles**:
Que, en un combate en pareja, los Pokémon del contrario que están por debajo del nivel de la pareja (más o menos un desfase) suban hasta él.
_Evitar_: escalar niveles, scale levels, match levels

**Nivel de la pareja**:
El del Pokémon más alto de los tres que lleva cada uno al combate, quedándose con el del jugador que lo tenga más bajo.
_Evitar_: nivel del dúo, duo level, nivel medio
