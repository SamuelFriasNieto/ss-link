# La historia de Blanco y Negro

Investigación de la parte 1 del [#350](https://github.com/SamuelFriasNieto/ss-link/issues/350), hecha el 25-12-2026 con las ROMs españolas `IRAS` (Blanco) e `IRBS` (Negro). Dice qué jefes hay, qué deja en la partida ganar a cada uno y hasta cuándo tiene que esperar el amigo que recibe la victoria.

Casi todo sale de **leer los guiones de la ROM**, no de jugarlos. Lo que sí se ha visto en el juego está en [Comprobado y sin comprobar](#comprobado-y-sin-comprobar).

## Lo principal

- **Una sola tabla vale para las dos ediciones.** Los guiones y los equipos de los entrenadores son idénticos en las dos ROMs. Solo cambian el octavo líder y el N del palacio, y el propio guion lo decide mirando la edición.
- Hay **8 gimnasios y 14 combates de historia** que se pueden compartir: 6 de Cheren, 4 de Bel y 4 de N.
- **Confirmado:** el primer líder depende de tu inicial, el octavo es Lirio en Negro e Iris en Blanco, y la primera Liga acaba con N y Ghechis.
- **El Equipo Plasma no tiene más jefes que N y Ghechis.** Todos los demás son reclutas, y en el #185 se decidió que un recluta nunca es jefe.

## Los jefes, en orden

- `F` es una marca (+ se pone, − se quita) y `V` una variable (en hexadecimal; «1→2» es el valor de antes y el de después).
- **Espera** es la condición que propongo para `ready`: hasta que se cumpla, la victoria del amigo se guarda. «—» es que no espera.
- **Fuera** son los mapas donde tocar esto mientras el jugador está dentro rompería una escena o un personaje (`awayFrom`).
- La MT de un gimnasio es la que da el líder.

| Jefe | Entrenadores | Qué deja | Qué da | Espera | Fuera |
| --- | --- | --- | --- | --- | --- |
| N, Pueblo Terracota (397) | 64 | V407a 2→3; +F518, 522, 523, 524, 525, 528; −F638 | — | V407a ≥ 2 | 397, 398 |
| Bel, Ruta 2 (319) | 498-500 | V407d 1→2 | — | V407d ≥ 1 | 319 |
| Cheren, escuela de Ciudad Gres (15) | 287-289 | +F192, 538; −F539 | 3 Bayas Aranja (opcional) | — | 6, 15 |
| **1. Gimnasio de Ciudad Gres** (7): Zeo (11), Millo (12) o Maíz (13) | gimnasio: 9, 10 | medalla 0; +F542, 2417; −F540; V4088=1 | MT83 | F192 | puerta |
| Cheren, Ruta 3 (321) | 56-58 | V4095 0→1; +F517, 532; −F572 | — | V4088 ≥ 3 | 321 |
| N, Ciudad Esmalte (16) | 65 | V4092 1→2 | — | V4092 ≥ 1 | 16 |
| **2. Aloe**, Ciudad Esmalte (19) | 21 | medalla 1; +F126, 550, 564, 2416, 2418; −F548, 552, 562, 563, 648; V4084=2, V408c=1, V4092=3 | MT67 | V4092 ≥ 2 | puerta |
| **3. Camus**, Ciudad Porcelana (29) | 22; gimnasio: 196, 198-200 | medalla 2; +F130, 131, 2419; V409c=1, V40ac=1, V40ad=2, V40af=4 | MT76 | V40d7 ≥ 1 | 31, 51, 326 |
| Bel, Acceso Porcelana (51) | 507-509 | V40ac 1→2 | — | V40ac ≥ 1 | 51 |
| Cheren, Ruta 4 (326) | 403-405 | V409c 1→2; +F640 | — | V409c ≥ 1 | 326 |
| N, Ciudad Mayólica (64) | 89 | V408e=1; +F553, 699 | — | — | 64 |
| **4. Camila**, Ciudad Mayólica (63) | 23; gimnasio: 66, 68 | medalla 3; +F565, 2420; −F568, 735; V4093=1 | MT72 | — | 329 |
| Cheren, Ruta 5 (329) | 90-92 | V4093 1→2; −F566, 567 | — | V4093 ≥ 1 | 329 |
| **5. Yakón**, Ciudad Fayenza (97) | 24; gimnasio: 95, 168, 201-203 | medalla 4; +F568, 598, 2421; V408f=4, V409a=1 | nada (la MT78 la da después la escena del mapa 194) | V408f ≥ 3 | 96, 194 |
| Bel, Ciudad Fayenza (96) | 491-493 | V408f 4→5 | **MO02 Vuelo** | V408f ≥ 4 | 96 |
| N, Cueva Electrorroca (195) | 218 | V409b 4→5; +F584, 585, 738 | — | V409b ≥ 4 | 195, 196 |
| **6. Gerania**, Ciudad Loza (108) | 25; gimnasio: 70, 71, 125, 127, 128 | medalla 5; +F687, 2422; −F804; V4099=2, V40b4=1 | MT62 | V4099 ≥ 1 y F686 | puerta, 198 |
| Cheren, Monte Tuerca (198) | 539-541 | V40b4 1→2; +F658 | **MO03 Surf** | V40b4 ≥ 1 | 198 |
| **7. Junco**, Ciudad Teja (114) | 131; gimnasio: 212-217 | medalla 6; +F678, 2423; −F576, 577; V4035=790, V4097=3, V40a7=1 | MT79 | V4097 ≥ 2 | puerta, 205 |
| Bel, Ruta 8 (345) | 494-496 | V40cb 0→1 | Restaurar Todo (opcional) | — | 345 |
| **8. Lirio** (133, Negro) o **Iris** (132, Blanco), Ciudad Caolín (121) | gimnasio: 265-267, 270-272, 275 | medalla 7; +F2425 (Lirio) o +F2424 (Iris); V40a9=1, V40b8=1 | MT82 | V40a8 ≥ 4 | puerta |
| Cheren, Ruta 10 (355) | 588-590 | V40b8 3→4; +F594 | 2 Revivir Máximo (opcional) | V40b8 ≥ 3 | 355 |

### Detalles que no caben en la tabla

- **Tres números, un combate.** Cheren, Bel y el primer gimnasio cambian de entrenador según tu inicial (`V4030`: 0 Snivy, 1 Tepig, 2 Oshawott). Lo que dejan es lo mismo en los tres casos. Con Snivy te toca Zeo; con Oshawott, Millo; con Tepig, Maíz. Dos amigos con inicial distinto ganan a líderes distintos, y vale igual.
- **«Puerta»**: al salir del gimnasio salta una escena que empuja al jugador. Si se marcase a un amigo que está en otro sitio, le saltaría al pasar por delante. La variable de la escena se retiene hasta que entre en ese gimnasio (el `exit` del ADR 0053):

  | Gimnasio | Mapa | Variable | Qué hace la escena |
  | --- | --- | --- | --- |
  | 1 | 7 | V4088=1 | lleva al mapa 9; de ahí se sigue hasta la MO01 Corte |
  | Aloe | 19 | V4084=2 y V4092=3 | escena en el museo (17) y otra al salir a la ciudad (16), que da la Zahorí |
  | Gerania | 108 | V4099=2 | escena al salir a Ciudad Loza (107) |
  | Junco | 114 | V4097=3 | escena al salir a Ciudad Teja (113) |
  | Lirio o Iris | 121 | V40b8=1 | escena al salir a Ciudad Caolín (120), que da la Master Ball |

  Con Camus la escena es solo una llamada del Videomisor al volver a Porcelana (31), sin personajes: basta con no tocarla mientras está allí.
- **Pasos dentro de un gimnasio** (`steps`), para que un amigo que aún no ha entrado no lo encuentre cerrado: en el 1.º, +F539; en el de Aloe, V408a=7 abre el pasillo de los libros (mapa 18). El segundo está sin probar.
- **Cheren en la Ruta 3**: F572 solo se pone si pierdes. Al ganar queda quitada, porque Cheren y Bel esperan delante de la cueva.
- **Cheren en la Ruta 5**: justo después hay un combate doble con él de compañero, contra 401 y 402. Entra en la regla del acompañante de un solo combate: la pareja ocupa su sitio.
- **N en la Cueva Electrorroca** apunta además en F340 lo que le respondes. Solo la mira su palacio: propongo dejar la de cada uno.
- Las marcas F2417 a F2425 las pone cada líder y ningún guion las mira. Se copian para que la partida quede como si hubieras ganado tú.

### Lo que no se comparte

| Combate | Por qué |
| --- | --- |
| Cheren y Bel en casa (391; 53-55 y 59-61) | Es la elección del inicial, y la historia sigue aunque pierdas |
| Alto Mando (228-231, revanchas 563-566) y Campeón | La Liga queda fuera por el #185 |
| N en su palacio (586 en Blanco, 587 en Negro) y Ghechis (232) | Son el final de la primera Liga |
| Mirto (407), Cheren (591-593), Bel (594-596), Cintia (567), Morimoto (542) | Son de después de la Liga |

La primera Liga va así: al ganar al Alto Mando, Mirto ya ha perdido contra N (V40a2=1); subes al palacio (278, V40b6), ganas a N, que lleva a Reshiram en Blanco y a Zekrom en Negro, y luego a Ghechis. Ahí acaba el juego (F2400), V40a2 pasa a 3 y desde entonces el Campeón es Mirto.

### Reclutas con guion propio

Cada jugador gana los suyos: 293 y 308 (Solar de los Sueños); 294, y 62 con 63 junto a Cheren (Manantial); 295, 296, 297 y 309 (Bosque Azulejo); 81, 276, 278 y 610 (Almacén Frigorífico); 279 (la bici); 305-307 y 313 (Torre Duodraco); 552; 557; 597-599.

## Los entrenadores corrientes

**Vencido es la marca `1420 + número de entrenador`.** La pone el guion común 863, al que llaman los personajes con guion `3000 + n` (y `5000 + n` el segundo de una pareja). A los jefes no se les pone.

Se compartirían 323:

`1-4, 7-10, 14-17, 19-20, 26-42, 44-45, 47-52, 66, 68, 70-77, 84-86, 93-95, 97-125, 127-128, 134-135, 138-145, 148, 150-168, 170, 178-184, 186-188, 190, 193-196, 198, 201-203, 212-217, 221-227, 233-267, 269-272, 275, 290-292, 298-304, 310-312, 314, 317-319, 322-324, 327-329, 332-334, 337-338, 340, 342, 344-346, 348, 350-353, 363, 389-390, 408-460, 501-505, 518-519, 531-533, 546, 549-550, 553-556, 568-585, 606-607, 611-613`

- **Propongo quitar los de los estadios de Mayólica** (los que están entre 314 y 353, y el 363): aparecen y desaparecen con F719-F726, y sirven para volver a combatir.
- **Fuera ya:** 513, 514, 604 y 605, porque el propio juego les quita la marca. También 544 y 545.
- Con guion propio y la misma marca, para mirar uno a uno en la parte 3: 199, 200, 274, 517, 551, 600 y 609.

## Dónde está en la partida

Desplazamientos desde el principio de la copia guardada, iguales en las dos ediciones:

| Qué | Dónde |
| --- | --- |
| Variable `v` | `0x20100 + (v − 0x4000) × 2`, u16 |
| Marca `f` | `0x2037C + f / 8`, bit `f % 8` |
| Medallas | `0x21204`, un bit por medalla (el juego guarda además la fecha de cada una) |
| Edición | `0x1941F`: 20 Blanco, 21 Negro |

### Los bolsillos

Bloque `0x18400`. Cada hueco son dos u16: objeto y cantidad.

| Bolsillo | Desde el bloque | Huecos | Máximo |
| --- | --- | --- | --- |
| Objetos | `+0x000` | 310 | 999 |
| Clave | `+0x4D8` | 83 | 999 |
| MT y MO | `+0x624` | 109 | 1 |
| Medicinas | `+0x7D8` | 48 | 999 |
| Bayas | `+0x898` | 64 | 999 |

**Distinto de la 4.ª generación:** un objeto nuevo entra **al principio** del bolsillo, no al final. Las bayas se ordenan por número y las MT por su orden.

### Mapas que cambian

La orden `SetMapReplaceFlag n` escribe un número fijo en la variable `V4031 + n`. Quien reciba al jefe necesita ese número, no un 1: 0→4640, 1→548, 2→518, 3→4617, 4→790 (la de Junco), 5→4647, 6→2096, 7→1032, 8→288, 9→4136.

## Contraste con LinkCable

Leídos el 25-12-2026: sus guías de [jefes en pareja](https://linkcable.app/guide/coop-bosses) y de [Blanco y Negro](https://linkcable.app/guide/black-white), y el código público de su web.

- **Los líderes coinciden** en marcas, variables, entrenadores del gimnasio y escenas retenidas. También la fórmula `1420 + número`.
- **Una diferencia:** en la Ruta 3 ellos apuntan F572 como puesta. El guion solo la pone al perder, así que la tabla de arriba la quita.
- **Cuentan como jefes** también los combates de casa, la Liga y a Cheren y Bel después de la Liga. Nosotros no, por el #185.
- Su código lleva además unos pocos combates sueltos con guion propio (18, 67, 69, 137, 199, 200, 295, 296, 309, 506, 520, 528-530, 542, 557, 603, 615). No se han mirado uno a uno.

## Comprobado y sin comprobar

**Comprobado**

- Los 895 archivos de guiones se leen enteros, sin órdenes desconocidas, y son iguales en las dos ROMs.
- En partidas nuevas de **Blanco** y de **Negro**, guardadas por el juego: edición, bolsillos de objetos y de clave, variables y marcas están donde dice esta página, en las dos copias. En Negro, un primer intento no llegó a empezar la partida (salió vacía) y los dos siguientes sí; no se ha mirado por qué.
- Cada marca, variable y entrenador de la tabla de jefes aparece en los guiones de su mapa (contrastado con un programa).

**Sin comprobar en el juego**

- La marca de un entrenador vencido, y los bolsillos de MT, medicinas y bayas.
- Entregar un jefe a quien no ha combatido, y las escenas de puerta retenidas.
- El paso V408a=7 del gimnasio de Aloe.
- Las condiciones de la columna «Espera»: salen de leer qué pone cada variable antes del combate.

## Fuentes

- `tools/research/bw-scripts.ts`, en esta rama: escribe en texto los guiones de una ROM.
- [Project-Holon/eidos](https://github.com/Project-Holon/eidos) `1df7afa`: los nombres de las órdenes (`tools/scene_cmds.tsv`).
- [Project-Holon/aletheia](https://github.com/Project-Holon/aletheia) `ef95029`: marca de entrenador, bolsillos, variables y mapas cambiados.
- [somefosterkid/Nitro-Native](https://github.com/somefosterkid/Nitro-Native) `30522ac`: marcas y variables.
