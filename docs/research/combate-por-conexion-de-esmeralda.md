# Combates en pareja en Pokémon Esmeralda: qué modo sirve (#491)

Leído en [pret/pokeemerald](https://github.com/pret/pokeemerald) y comprobado con dos juegos a la vez, en español (`BPES`) y en inglés (`BPEE`), con lo que después es `packages/engines/pokemon-gen3/src/duo-battle/`. Lo que no se ha llegado a jugar lo dice.

**Resultado: se puede pelear en pareja contra los entrenadores de la historia, con tres Pokémon cada uno.** No con el combate por cable de la Torre Batalla, sino con el que el juego tiene para luchar junto a Máximo en Algaria, más nuestro envío de las órdenes del combate de un juego al otro.

## El combate por cable de la Torre Batalla

`src/battle_tower.c` lo crea con `DOUBLE | LINK | MULTI | TOWER_LINK_MULTI`, sobre uno de entrenador de la Torre: dos consolas contra dos entrenadores. Visto en el código, sin jugarlo contra un entrenador de la historia:

| Qué | Cómo es |
| --- | --- |
| Entrenadores | con `BATTLE_TOWER`, los nombres, los dibujos, las frases y la inteligencia salen de las tablas del Frente, no de la de los entrenadores de la historia |
| Experiencia y esfuerzo | con `LINK`, el juego no los da (`battle_script_commands.c`) |
| Premio, bolsa, medallas | por cable no hay premio ni bolsa, ni cuentan las mejoras de las medallas |
| Quién decide | una consola, la maestra, lleva la cuenta entera; la otra solo enseña lo que le mandan |

Habría que cambiar el juego en cada uno de esos sitios para que un combate de la historia siguiera siendo el de la historia.

## Cuántos Pokémon lleva cada uno: tres

En los combates con compañero, también por cable, el juego parte los seis huecos del equipo del jugador: los tres primeros son suyos y los tres últimos, del compañero. El relevo, el menú de equipo y el recuento de quién queda en pie miran esa mitad. Más de tres pediría otro combate. Es como en HeartGold, y no como en X e Y, donde cada uno lleva el equipo entero.

## El combate que se usa

El del retado es un combate normal de la historia con `TRAINER | DOUBLE | MULTI | INGAME_PARTNER` (y `TWO_OPPONENTS` con dos entrenadores): el de Máximo, con el equipo del compañero en los tres últimos huecos. Así siguen valiendo el nombre, el premio, las medallas y el guion del entrenador.

**Quién decide:** el juego del retado, todo. El juego separa quien calcula el combate de quien lo enseña: a cada combatiente le manda órdenes y espera a que las acabe. Esas órdenes son lo que viaja. En el del compañero la cuenta del combate se para y se repiten las órdenes recibidas; su jugador manda sobre el tercer combatiente, y lo que elige es lo único que vuelve.

**Qué funciones se cambian:** ninguna de las del cable (`link.c`), porque no hay cable. Son sobre todo la que manda una orden, las que esperan a que se acabe y la que reparte la experiencia. La lista está en `program.ts`, y dónde está cada una, en `versions/*.json`.

**Cómo se prepara:** los combates de entrenador pasan por un sitio, donde se retiene el del retado mientras los dos juegos se mandan los equipos. Al del compañero se le pide que empiece un combate desde su mapa.

**Cómo se vuelve al mapa:** el del retado, como siempre, con su guion. En los dos, antes de volver, se pone en su sitio el equipo de esa partida con sus tres al día. Si alguien se va a mitad, los dos vuelven a un momento de antes de empezar, y el retado pelea a solas.

**Con un solo entrenador,** los dos puestos de su lado salen del mismo equipo. Si solo lleva un Pokémon, se le presta otro parecido.

## La experiencia

La reparte el juego al caer cada rival. Dada entonces en los dos, los Pokémon de un juego dejarían de ser iguales que en el otro. Por eso se apunta quién ha caído y qué huecos lucharon contra él, y cada juego hace la cuenta de los suyos al acabar, antes de las evoluciones, con las reglas del juego: se parte entre los que lucharon de los dos jugadores.

## Una española y una inglesa

Pueden pelear juntas, retando cualquiera de las dos. Los números de entrenador y los equipos son los mismos, y las órdenes llevan números, no textos: cada juego pone los suyos en su idioma. Solo llega en el del retado lo que dicen los entrenadores al perder.

## Jugado

Ganar, perder, relevo, un entrenador solo, uno con un solo Pokémon, un combate doble, a solas, irse cualquiera de los dos, junto a Máximo y ante la Liga, con dos ROMs españolas y con una de cada; lo principal, también con dos inglesas. Tras cada combate se guarda, y en la partida solo cambia lo del combate. Lo repite `tools/duo-battle/gba.ts`.
