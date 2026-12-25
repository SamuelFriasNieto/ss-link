# 0066. Capacidad LEARNSETS: lo que aprende cada especie por nivel

- Fecha: 2026-12-24

## Contexto

Los jugadores quieren ver, sin salir de la app, qué movimientos va a aprender un Pokémon y cómo es cada uno (#292): en su equipo, en el del rival, en el de la pareja y en los salvajes. Las listas y los datos cambian de un juego a otro (Giratina aprende otras cosas en Platino que en HeartGold), y las funcionalidades no pueden saber dónde los guarda cada uno.

## Decisión

La familia Pokémon define **`LEARNSETS`**, sin respaldo de familia (ADR 0009): cada motor la ofrece si sabe leerla.

- `of(especie, forma)` da los movimientos por nivel, cada uno con su tipo, categoría, potencia, precisión, PP base y la descripción del juego. Null si no se puede leer; nunca rechaza. El nombre no va: ya está en `GAME_TEXT` (ADR 0042).
- Todo sale de la **ROM de cada jugador**, como los iconos (ADR 0035) y los nombres (ADR 0042): vale para una ROM modificada y sale en su idioma.
- Se lee **al pedir cada lista**, no al arrancar: son pocos milisegundos, y casi nunca se miran todas.
- Una forma con lista propia (Deoxys, Wormadam, Giratina, Shaymin y Rotom en la cuarta generación) da la suya; las demás, o las que ese juego no tiene, la de su especie.
- La potencia que el juego no enseña (Magnitud, Fisura) es null, como la de los que no hacen daño: lo cuenta su descripción.
- De la lógica a la interfaz van `LearnsetRequest` y `LearnsetMsg`, con `serveLearnset`, que contesta siempre.

## Alternativas consideradas

- **Una tabla en la app**, como las estadísticas base: habría que llevar una por juego, no serviría para una ROM modificada, y las descripciones del juego no se pueden repartir con la app.
- **Meterlo en `GAME_TEXT`**: mezcla textos con reglas del juego, y un motor puede saber leer unos y no las otras.
- **Una capacidad para las listas y otra para los datos de los movimientos**: hoy nadie quiere una sin la otra, y la interfaz tendría que juntarlas.
- **Mandar la lista por la sala** para la pareja: su especie, su nivel y su forma ya llegan, y no hay que cambiar el formato de red. A cambio, con dos juegos distintos la lista es la de quien mira.

## Consecuencias

Cualquier funcionalidad puede enseñar lo que aprende un Pokémon con saber su especie y su forma. No están las MT, los tutores ni los movimientos huevo: serían otras listas. En Blanco y Negro la lista de una forma la dice la ficha de su especie, y los datos de los movimientos están en otro paquete (`a/0/2/1`).
