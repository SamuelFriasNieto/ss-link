# 0032. Un jefe espera a que la partida llegue a él

- Estado: Aceptado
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

**El Alto Mando y Lance no se comparten.** El juego borra sus marcas cada vez que entras en la Liga, así que compartirlas impediría volver a combatir contra ellos, y a Lance no hay forma de darlo por vencido sin dar también el final del juego. Cada uno gana su Liga.

**Cada jefe con escena se comprueba dentro del juego con `tools/story/scenes.ts`.** Pone una copia de la partida en el punto de la historia que toca, la lleva al sitio y mira dos veces: sin darlo, la escena tiene que saltar; dado, no, y la que viene después, sí. También comprueba que, estando ya allí, no se da. No hacen falta partidas de cada momento.

## Alternativas consideradas

- **Dar siempre y saltar hacia delante, como LinkCable:** allí los dos han luchado juntos, y aun así puede dejar a alguien sin Surf.
- **Dar también lo que se salta (Surf, los objetos, las escenas):** habría que rehacer media historia a mano para cada jefe.
- **Compartir la Liga:** tiene sentido cuando se combata juntos (fase 2).

## Consecuencias

- Quien va por detrás no ve al momento lo que ha ganado su pareja: le llega al alcanzar ese punto. El panel aún no dice que hay algo esperando.
- Un jefe nuevo pide decidir su `ready`, su `done` y sus `steps` leyendo su guion entero, con sus llamadas con condición, **lo que pasa entre llegar a él y pelear, y lo que viene después**, y pasar `scenes.ts`.
- Con el jefe delante no se da: quien va directo a Protón o a Atlas lo combate, aunque su pareja ya lo haya vencido.
- Los números de los mapas y las casillas de `scenes.ts` salen de pret. La herramienta cambia el destino de una puerta mientras el juego funde a negro: si una versión del núcleo lo impidiera, fallaría al llegar, no en silencio.
- Comprobado con SoulSilver España. Falta HeartGold, donde cambian el ala, la campana y el sitio del baile.
- Sin comprobar: vencer a los Electrode de la guarida y recibir la MO05 de Lance tras haber recibido a Atenea. Lance está y habla, y es el mismo estado en que queda el juego si sales y vuelves a entrar.
