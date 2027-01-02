# La historia de Rubí Omega y Zafiro Alfa

Investigación del [#632](https://github.com/SamuelFriasNieto/ss-link/issues/632), hecha el 2-1-2027 con las ROMs europeas, revisión 2. Dice qué deja en la partida ganar al rival, a Blasco y a los equipos Aqua y Magma, hasta cuándo tiene que esperar quien recibe la victoria y qué cambia entre los dos juegos. Los ocho líderes ya se comparten (`packages/engines/pokemon-gen6/src/story/oras.ts`).

Casi todo sale de **leer los guiones de la ROM**, no de jugarlos: ver [Comprobado y sin comprobar](#comprobado-y-sin-comprobar).

## Lo principal

- **Una sola tabla vale para los dos juegos.** Los guiones escritos por el volcador son idénticos en las dos ROMs. Lo que es de uno solo se pregunta dentro del guion: 26 es Zafiro Alfa y 27, Rubí Omega.
- Propongo compartir **11 victorias**: cuatro del rival, dos de Blasco y cinco contra el equipo Aqua o Magma.
- **El equipo enemigo cambia con el juego** (Aqua en Zafiro Alfa, Magma en Rubí Omega), y con él los entrenadores, algunas marcas, un prisma y la variable de la guarida. Cada cosa tiene su pareja en el otro juego, así que una victoria de Zafiro Alfa vale en Rubí Omega. Lo propio de cada uno cabe en `editions`.
- **El rival no cambia el efecto.** Es Bruno o Aura, según el protagonista, y hay tres de cada uno según el inicial (`V16432`). Ganarle deja lo mismo, salvo un muñeco de adorno en Calagua.
- **Desbloquea a los líderes.** Erico espera a Blasco, Candela al Monte Cenizo, y Vito y Leti a la guarida: hoy, quien va por detrás tiene que ganar esos combates para recibirlos.

## Los combates, en orden

- `V` es una variable («1→2», el valor de antes y el de después) y `F` una marca (+ se pone, − se quita). Las que cambian según el juego están en la tabla siguiente.
- **Espera** es la condición que propongo para `ready`. **Fuera** son los mapas donde no se da (`awayFrom`).

| Combate | Entrenadores | Qué deja | Qué da | Espera | Fuera |
| --- | --- | --- | --- | --- | --- |
| Rival, Ruta 103 (25) | 1-3 o 4-6 | V16509 0→1; +F622; −F619 | — | V16508 ≥ 1 | 7, 25 |
| Rival, Ruta 110 (33) | 289-291 o 295-297 | V16526 2→3; +F532, 660, 661 | Zahorí | V16526 ≥ 1 | 33 |
| Blasco, Ciudad Malvalona (445) | 518 | V16527 2→3, V16453=3; +F662, 663; −F519 | **MO06 Golpe Roca** | V16526 ≥ 3 | 250, 445 |
| Aqua/Magma, Cascada Meteoro (71) | doble, con el rival al lado (674-679) | V16518 0→1, V16539=2; +F637, 638, 639, 666, 690; −F636, 687 | — | V16539 ≥ 1 | 10, 39, 71, 244 |
| Aquiles o Magno, Monte Cenizo (83) | un comandante y el jefe | V16534 2→3, V16630=1, V16453=5; +F150, 681, 682, 687, 1083; −F539, 683 | **Meteorito** (729) | V16518 ≥ 1 | 9, 15, 83, 85, 244, 385 |
| Comandante, Instituto Meteorológico (393) | 690 o 693 | V16522 1→2, V16521=1, V16453=7; +F642, 645, 686; −F644, 2939 | — | tener la MO03 | 46, 392, 393 |
| Rival, Ruta 119 (46) | 292-294 o 298-300 | V16521 1→2; +F643 | **MO02 Vuelo** | V16521 ≥ 1 | 46 |
| Rival, Ciudad Calagua (18) | 527-529 o 530-532 | V16531 0→1, V16453=8; +F671, 1051 | cambia el **Meteorito** (751 por 771) | V16530 ≥ 2 y tener el 751 | 18 |
| Comandante, Monte Pírico (91) | 684 o 695 | V16532 0→1, V16525=3; +F547, 548, 655, 656, 657, 674, 675; −F647, 704 | **un prisma** | V16530 ≥ 2 | 14, 91, 275 |
| Comandante, guarida (95 o 172) | 685 o 696 | +F672, 673 | — | V16525 ≥ 6 | 18, 92-95, 169-172 |
| Blasco, Calle Victoria (127) | 583 | V16574 0→1 | Piedra Alba (opcional) | medalla 7 | 127 |

La variable de «qué deja» sirve de `done` en todos menos en la guarida, que usa la marca 672.

### Lo que cambia según el juego

| Dónde | Zafiro Alfa (26) | Rubí Omega (27) |
| --- | --- | --- |
| Cascada Meteoro | Silvina (688) y un recluta (903) | Tatiano (691) y un recluta (902) |
| Monte Cenizo | Silvina (689) y Aquiles (231); +F965 | Tatiano (692) y Magno (236); +F964 |
| Instituto Meteorológico | Silvina (690); +F963 | Tatiano (693); +F962 |
| Monte Pírico | Matías (684); +F969; **Prisma Rojo** (534) | Carola (695); +F968; **Prisma Azul** (535) |
| Guarida | Aqua (92-95); reclutas 672 y Matías (685); V16570=3; +F959, 995 | Magma (169-172); reclutas 669 y Carola (696); V16569=3; +F958, 996 |

- Las marcas F958, 959, 962-965, 968 y 969 esconden a los reclutas corrientes de cada sitio.
- Hay que dar siempre **el prisma del juego que recibe**, no el del que ha ganado.

### Detalles de cada uno

- **Esperar antes del último paso.** En cinco sitios, el valor justo anterior al combate se pone en el mismo mapa (Ruta 110, Malvalona, Monte Cenizo, instituto y guarida). Esperar a él no serviría: el jefe no se da allí, y quien llega ya lo tiene delante. Por eso la espera de la tabla es la de haber llegado a la puerta, y se saltan la escena de los reclutas que se van (F660), la entrada a Malvalona o la pareja de reclutas de la guarida (F995 o F996). Ninguna da nada.
- **Monte Cenizo es un solo jefe,** el último. El comandante va justo antes, en el mismo mapa, y a solas no deja nada de lo que se pueda seguir.
- **Cascada Meteoro** deja lista una escena que salta al entrar en Pueblo Pardal (10): mueve solo la cámara y lleva a casa del profesor Cosmo (244), donde dan la MT23. En el juego se llega transportado. Andando parece que también vale, pero hay que verlo.
- **El Meteorito son tres objetos.** El del Monte Cenizo (729) lo cambia Máximo por el 751 en la Ruta 120, y el rival de Calagua, ese por el 771. El motor de estos juegos tiene que saber quitar un objeto (`Changes.take`).
- **Castform no se pierde:** lo da la escena del instituto, pero si no cabía se recoge hablando con el científico (393), que mira la F119. Esa marca no se copia.
- **La guarida no tiene una variable común.** La 672 (los Wailmer de Calagua) la pone en los dos juegos, y solo se quita un momento en una escena de después de la Liga (21), que lleva directa a otra que la vuelve a poner.
- **El muñeco de Calagua** está en la habitación del rival: F785 si el jugador es chico, F784 si es chica. Las tablas de jefes no saben preguntar por el protagonista. Es un adorno: propongo no darlo.

## Lo que no se comparte

| Combate | Por qué |
| --- | --- |
| Aquiles o Magno, Caverna Abisal (110, 178; 111, 235) | Va seguido de la escena que despierta al legendario, distinto en cada juego, y de un viaje a la Ruta 128 (57). Como el último Lysson en X e Y |
| Doble con Máximo en Isla del Sur (215; 683 o 694) | Da la **Megapulsera** y a Latios o Latias. Como Corelia en lo alto de la Torre Maestra |
| Reclutas con guion propio: Bosque Petalia (20, 247), Túnel Fervergal (254, 255), Ciudad Portual (267-270; 184 y 328 o 241 y 329) | Un recluta no es jefe (#185). Los del bosque y el túnel dan el Repartir Experiencia y las Piezas Devon |
| Después de la Liga: Petalia (13; 686 o 697), Férrica (16; 892-897), Algaria (337; 670 o 673, y 338, con Máximo; 687 o 698), Tristana (81, 898; 181, 713), Blasco en el Resort Batalla (944, 946) y el rival de los créditos (699-701, 906-908) | Queda fuera por el ADR 0053 |

Los reclutas corrientes (guion `3000 + n`) ya se comparten con los demás entrenadores.

## Lo que hace falta en el código (#633)

- **Saber de qué juego es la partida que recibe:** hoy `edition()` no devuelve nada en este motor. Sale de `GameVersion.number`.
- **Quitar un objeto clave** (`removeItem`), que este motor no tiene.
- **Los contratos no cambian:** `editions`, `take`, `items` y `bonus` ya existen, y nada de lo que viaja por la sala es nuevo, aparte de las claves de los jefes.

## Comprobado y sin comprobar

**Comprobado**

- Todos los guiones se leen enteros, sin órdenes desconocidas, y el volcado de los dos juegos es igual.
- **Ninguno sigue aunque pierdas.** Al perder, los guiones llaman a `CallTrainerLose` (también los gimnasios) o a `_CallWildLose` (la cascada, el instituto y el jefe de la guarida). En `DllField.cro`, las dos abren el mismo evento de derrota.
- Lo que pone y quita cada combate en la tabla se ha contrastado con los guiones con un programa.
- Las tres partidas de prueba (Ruta 101 y Pueblo Escaso) tienen las variables y las marcas que dicen los guiones para ese punto.

**Sin comprobar en el juego**

- Recibir cada victoria, las esperas y los mapas de «Fuera»: salen de leer quién mira cada variable y a quién esconde cada marca.
- La escena de Pueblo Pardal llegando a pie, y la de Pueblo Escaso tras la Ruta 103 entrando por el sur.
- Saltarse las escenas previas de «Esperar antes del último paso».

## Fuentes

- [`oras-scripts.ts`](oras-scripts.ts): escribe en texto los guiones de una ROM, un resumen de lo que cada uno cambia en la partida y una lista de quién usa cada variable y cada marca. Lo que saca lleva textos del juego: no se sube.
- **Los nombres de lo que piden los guiones** están en el programa y en `DllField.cro`. El número de cada uno sale de su nombre: empezando en 0, por cada letra, `h = (h × 131) xor letra`, en 32 bits. Así salen 598 de los 615.
- [La historia de X e Y](https://github.com/SamuelFriasNieto/ss-link/blob/research/issue-452/docs/research/xy-historia.md), con las mismas reglas.
