# Historia de Pokémon Esmeralda: qué deja en la partida cada combate (#490)

Leído en los guiones del juego ([pret/pokeemerald](https://github.com/pret/pokeemerald)) y comprobado en el juego, en español y en inglés. Los números en hexadecimal son las variables y las marcas del juego. Las tablas que usa el motor están en `packages/engines/pokemon-gen3/src/story/`.

| # | Combate | Espera a que | Da | Marca | Lo que viene después |
| --- | --- | --- | --- | --- | --- |
| 1 | el rival en la Ruta 103 | Abedul te ha mandado a buscarlo (var 0x4084 ≥ 3) | — | 4 marcas; 0x4084 → 4; 0x40C7 → 1 | el laboratorio, con la Pokédex |
| 2 | el Equipo Aqua en el Bosque Petalia | has conocido a Norman en su gimnasio (var 0x4085 ≥ 2) | una Super Ball (extra) | 2 marcas; 0x4098 → 1 | — |
| 3 | Petra | has conocido a Norman (var 0x4085 ≥ 2) | Medalla Piedra, MT39 | 1 marca; 0x405A → 1 | el robo, en la calle |
| 4 | el Equipo Aqua en el Túnel Fervergal | Devon pide recuperar las piezas (var 0x405A ≥ 3) | las Piezas Devon | 6 marcas; 0x405A → 4; 0x4090 → 1; 0x406F → 2; 0x409A → 3 | las piezas vuelven a Devon |
| 5 | Marcial | has conocido a Norman (var 0x4085 ≥ 2) | Medalla Puño, MT08 | 3 marcas | Máximo sigue esperando su carta en la Cueva Granito |
| 6 | el Equipo Aqua en el museo de Ciudad Portual | en el astillero te mandan a buscar al Capitán Babor, con las piezas (marca 0x372, objeto 269) | quita el objeto 269 | 6 marcas; 0x40DA → 1 | Treto, en la puerta del museo |
| 7 | el rival en la Ruta 110 | las Piezas Devon están entregadas (marca 0x95) | el Buscaobjetos | 2 marcas; 0x4069 → 1 | — |
| 8 | Blasco en Ciudad Malvalona | las Piezas Devon están entregadas (marca 0x95) | — | 7 marcas | Blasco deja libre la puerta del gimnasio |
| 9 | Erico | has conocido a Norman y vencido a Blasco (var 0x4085 ≥ 2, marca 0xBE) | Medalla Dinamo, MT34 | 3 marcas; 0x40D2 → 3 | — |
| 10 | Magno en el Monte Cenizo | el Equipo Magma se ha llevado el meteorito (var 0x40BF ≥ 1) | — | 6 marcas | el teleférico vuelve a la normalidad |
| 11 | Candela | has conocido a Norman y ha pasado lo del Monte Cenizo (var 0x4085 ≥ 2, marca 0x8B) | Medalla Calor, MT50 | 3 marcas | el rival, con las Gafas Aislantes, en la puerta |
| 12 | Norman | tienes cuatro medallas y Norman acepta (var 0x4085 ≥ 6) | Medalla Equilibrio, MT42 | 4 marcas; 0x4085 → 7 | el padre de Blasco y Surf, en la puerta |
| 13 | Silvina en el Instituto Meteorológico | tienes cinco medallas (medalla 5) | — | 3 marcas; 0x40B3 → 1 | el Castform, al hablar con el científico cuando se quiera |
| 14 | el rival en la Ruta 119 | ha pasado lo del Instituto Meteorológico (var 0x40B3 ≥ 1) | la MO02 (Vuelo) | 4 marcas; 0x4072 → 1 | — |
| 15 | Alana | has vencido al rival de la Ruta 119 (var 0x4072 ≥ 1) | Medalla Pluma, MT40 | 3 marcas | — |
| 16 | el rival en Ciudad Calagua | has estado en Ciudad Calagua (marca 0x87B) | — | 2 marcas | el rival vuelve a su casa |
| 17 | Magno en la Guarida Magma | la guarida Magma está abierta (var 0x40C8 ≥ 2) | — | 6 marcas; 0x4058 → 1; 0x40A0 → 1 | el robo del submarino en Portual |
| 18 | Tolo en la Guarida Aqua | el Equipo Aqua ha robado el submarino (marca 0x61) | — | 3 marcas | queda libre la salida al mar |
| 19 | Vito y Leti | el Equipo Aqua ha huido en el submarino (marca 0x70) | Medalla Mente, MT04 | 11 marcas; 0x405D → 1; 0x409F → 1 | el Equipo Magma en Ciudad Algaria |
| 20 | Magno en el Centro Espacial | los tres reclutas de arriba están vencidos (var 0x409F ≥ 2) | — | 8 marcas; 0x405D → 3; 0x409F → 3; 0x40C6 → 1 | Máximo da Buceo |
| 21 | Aquiles en la Caverna Abisal | tienes Buceo (marca 0x7B) | — | 20 marcas; 0x407B → 2; 0x405E → 1; 0x40C6 → 2; 0x40A2 → 1 | Arrecípolis; la escena de la Ruta 128 se da por vista |
| 22 | Galano | los legendarios se han ido de Arrecípolis y tienes Cascada (var 0x405E ≥ 5, marca 0x138) | Medalla Lluvia, MT03 | 6 marcas; 0x405E → 6 | el camino a Colosalia |
| 23 | Blasco en la Calle Victoria | tienes las ocho medallas (medalla 8) | — | 2 marcas; 0x40C3 → 1 | — |
| 24 | Máximo en la Cascada Meteoro | has ganado la Liga (marca 0x864) | — | 1 marca | — |

## Escenas de una puerta

Tres saltarían donde no toca si la victoria llega de lejos: al salir del museo de Ciudad Portual, del gimnasio de Candela y del de Norman. Se retienen hasta que se entra en ese sitio. Qué falta se apunta con tres números de entrenador que no son de nadie (855 a 857): aquí el juego sí marca a los líderes al vencerlos.

## Lo que no se comparte

- La Liga: el juego borra esas victorias cada vez.
- El rival de Ciudad Férrica, que es opcional, y los legendarios de Arrecípolis, que no son un combate contra nadie.
- Los reclutas con escena propia.
- La familia que reta seguida en la Ruta 111 y Gabi y Ty (51 a 56): el juego les quita la marca o los cuenta de otra manera.
- Los de la caseta de la playa (65, 493 y 647): el premio se apunta al vencer al último, y se perdería.

## Los entrenadores corrientes

467, por su número. La marca de cada uno es la `0x500` más su número, en el primer bloque (`+0x1270`).

## La bolsa y el dinero

Las cantidades de la bolsa van con un XOR de la mitad baja de una clave del segundo bloque (`+0xAC`), y el dinero, con la clave entera. La clave cambia en cada combate. Los objetos del PC van sin ella. Las MT se gastan: si ya hay una, se suma otra, y el juego apunta que cada líder ya la ha dado.

## Lo guardado

Dos copias de catorce sectores, que se escriben por turnos, con los sectores en otro orden cada vez. Vale la de contador más alto cuyos sectores tienen todos su suma bien.

## La revancha

Al acabar la frase de un vencido, el guion del juego espera al botón y se despide. Ahí se lleva el intérprete (`0x03000E40`, igual en las dos versiones) a un guion nuestro, en la memoria libre. El combate es el de la orden `trainerbattle` sin frase de antes, con el equipo de la primera vez. Si hay una revancha del PokéNav esperando, el guion del juego la lanza antes y no llega a la despedida.
