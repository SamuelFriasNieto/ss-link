# Esmeralda: ejecutar funciones del juego (#488, parte 1)

Se puede, y es más sencillo que en la DS. Probado el 30-12-2026 en `BPES` y en `BPEE`, sin ventana, con el resultado igual en las dos. Las pruebas están en `docs/research/esmeralda/`.

## Cómo se hace

**El código va en la ROM.** El juego acaba en `0x08E3CF64` en las dos versiones, y de ahí a `0x09000000` hay 1,7 MB de relleno (`0xFF`). Lo de esta prueba ocupa 416 bytes en `0x08F00000`.

**Los saltos se ponen con `writeCode`, no con `RomPatch`.** En mGBA `writeCode` es solo escribir: 0,2–0,4 ms, y vale con el juego en marcha. Con `RomPatch` habría que dar la ROM entera al emulador y decidir antes de cargar. El archivo de la ROM no cambia (comprobado con su SHA-1 al acabar).

**El salto** ocupa el principio de una función y la sustituye entera: `ldr r3, [pc]; bx r3` y la dirección (8 bytes). Si la función recibe cuatro datos, `r3` lleva el último: hay que guardarlo y saltar por `r12` (16 bytes). En la GBA no hay `blx rN`: se llama con un `bl` a un `bx rN`.

**La llamada.** `CB1_Overworld` corre en cada fotograma con el mapa en marcha, antes que nada. La nuestra hace lo mismo que ella y, antes, mira un buzón: función, siete datos, una condición («si en esta dirección sigue este valor») y sitio para lo que contesta. La llamada se hace en el fotograma siguiente. Curando al equipo en 3000 fotogramas seguidos, todas se hicieron, y ninguno acabó con el juego dentro de nuestro código.

**El buzón va en la RAM**, en lo que el juego no usa: de `0x0203CF64` a `0x02040000` (12.444 bytes). Se llenó de marcas y siguió intacto tras tres combates, cinco pantallas del menú y guardar. No entra en la partida.

## Los estados guardados

Llevan la RAM y no la ROM. Como nuestro código no deja en la RAM ningún puntero a él:

- un estado con amigos se carga en una sesión sin nada puesto, y el juego sigue. Después se pone lo nuestro y se quitan;
- con lo nuestro puesto, se carga y sigue, y los amigos del estado vuelven;
- una llamada pedida y sin hacer se hace al cargarlo. Para quitar a alguien hay que usar la condición.

La app tiene que poner los saltos antes de dejar cargar un estado y, tras cargarlo, quitar a los amigos que ya no toquen.

## Las funciones en cada versión

La huella: el código de la americana, sin mirar adónde llaman los `bl` ni los punteros a la ROM. Las 22 buscadas salen en un solo sitio de la española (`emerald-functions.ts`).

| Función | `BPEE` | `BPES` |
| --- | --- | --- |
| `CB1_Overworld` | `0x08085E04` | `0x08085E18` |
| `CB2_Overworld` | `0x08085E5C` | `0x08085E70` |
| `DoCB1_Overworld` | `0x08085DAC` | `0x08085DC0` |
| `SaveObjectEvents` | `0x08076E1C` | `0x08076E18` |
| `DoesObjectCollideWithObjectAt` | `0x08092E20` | `0x08092E34` |
| `GetAvailableObjectEventId` | `0x0808D810` | `0x0808D824` |
| `SpawnSpecialObjectEventParameterized` | `0x0808DC44` | `0x0808DC58` |
| `RemoveObjectEvent` | `0x0808D8B0` | `0x0808D8C4` |
| `PatchObjectPalette` | `0x0808E91C` | `0x0808E930` |
| `HealPlayerParty` | `0x080F9180` | `0x080F8DCC` |
| `GetInteractedObjectEventScript` | `0x0809C384` | `0x0809C398` |
| `ScriptContext_SetupScript` | `0x08098EF8` | `0x08098F0C` |
| `StandardWildEncounter` | `0x080B5288` | `0x080B529C` |
| `FieldEffectStart` | `0x080B5B18` | `0x080B5B2C` |

Las de la RAM son las mismas en las dos (`RAM`, en `emerald-game.ts`).

## Cuándo está libre el mapa

A la vez: `callback2` (`0x030022C4`) es `CB2_Overworld`; `sLockFieldControls` (`0x03000F2C`) es 0; no hay fundido (bit 7 de `0x02037FDB`); y `preventStep` (`0x02037596`) es 0. Visto con el menú abierto, dentro de una pantalla, en un combate y al volver de los dos. Falta verlo en un diálogo y en una escena larga.

## Los personajes

- `SpawnSpecialObjectEventParameterized(dibujo, movimiento, número, x + 7, y + 7, altura)` devuelve su hueco en `gObjectEvents` (`0x02037350`, 16 de `0x24`), o 16 si no ha podido.
- **El movimiento** tiene que ser uno de los de mirar quieto (7 a 10). Con 0 su dibujo no se atiende y no obedecería.
- **Moverlo no pide código**: se escribe la orden en `+0x1C`, se pone el bit 6 de `+0x00` y se quita el 7, y se pone a cero la palabra `0x32` de su dibujo (`gSprites`, `0x02020630`, de `0x44`). Al acabar, el bit 7 vuelve a estar puesto. Andar un paso son 16 fotogramas.
- **Los números**: 200 a 206. Los del mapa son bajos, y el 127, del 236 al 240 y el 255 los usa el juego.
- **Al cruzar andando a otro mapa** siguen, con sus casillas pasadas a las del nuevo. Por una puerta los quita el juego. También los quita al salir de la ventana, de unas 9 casillas a los lados y 7 arriba y abajo. Tras un combate o una pantalla vuelven solos.
- **No chocan**: `DoesObjectCollideWithObjectAt` pasa a no verlos. El jugador los atraviesa.

### Cuántos caben

El juego tiene 16 huecos, y él mismo puede llegar a necesitarlos: contando a todos los de un mapa sin mirar si ya se han ido, en 437 de 518 mapas caben siete amigos; en 27 más, entre tres y seis; en 12, uno o dos; en 42 podría no caber ninguno.

**Un amigo le cede su hueco al juego.** Si `GetAvailableObjectEventId` no encuentra sitio para uno que no es nuestro, la nuestra quita a un amigo y da ese. Con los 16 llenos, el juego creó al suyo en cada intento, hasta quedarse sin amigos, y siguió. Al revés no: un amigo sin sitio no se crea. Así no hace falta reservar huecos ni calcular nada por mapa.

### Los colores

Cada personaje usa una de las paletas fijas del mapa, y el jugador, la 0. Crear a la chica con su dibujo cambiaría los colores del chico que juega.

- **El amigo igual que el jugador** usa los dibujos normales (chico: 0, 1, 63 y 2, a pie, bici de carreras, acrobática y Surf; chica: 89 a 92).
- **El otro**, una copia de esos dibujos con la paleta 11, puesta en los números 76 a 79: son muñecos que el juego no usa (hay seis, del 76 al 81). Sus colores se cargan con `PatchObjectPalette(0x1100 o 0x1110, 11)`.
- **La copia tiene que decir que no tiene paleta de reflejo** (`0x11FF` en `+0x04`). Sin eso, junto al agua el juego busca la de la 11, no la encuentra y **se queda parado para siempre**.
- La 11 es la del reflejo de los personajes especiales (el rival, los legendarios, la camioneta): al crear uno, el juego la cambia. La app tiene que mirarla (`0x02037714 + 27 × 32`) y volver a ponerla.

## La partida

Al guardar, `SaveObjectEvents` copia los 16 personajes a la partida. La nuestra deja vacío el hueco de los amigos. Guardando con dos a la vista, en la partida están solo los del juego, y al abrirla sin nada nuestro no hay ninguno de más. En el mapa siguen mientras se guarda.

## Para las partes que siguen

- **Curar**: `HealPlayerParty()` deja a uno envenenado con 3 PS a 26 de 26 y sin veneno. Falta mirar los PP y guardar.
- **Surf**: el Pokémon de debajo es un efecto (`FLDEFF_SURF_BLOB`) que sigue a un hueco de personaje cualquiera, y usa la paleta 0. Leído, sin probar.
- **Buceo**: los dos usan la misma paleta, la del jugador bajo el agua. Leído, sin probar.
- **Hablar**: el juego busca el guion por el número del personaje, y para los nuestros no hay. Sin probar qué pasa al pulsar A: la parte 2 no debe salir sin mirarlo.
- **Repelente**: `sWildEncountersDisabled` (`0x02038C00`) a 1 apaga los salvajes al andar. Leído, sin probar; para «solo los de menos nivel» habrá que mirar más.
- **Tiempo atmosférico**: `PatchObjectPalette` no aplica el tono de la lluvia o la ceniza. Existe `UpdateSpritePaletteWithWeather`.

## Cómo repetirlo

Hacen falta las partidas que deja `tools/emerald` y el archivo de símbolos de pokeemerald (rama `symbols`), que no se copia aquí.

```bash
cd tools
npx tsx ../docs/research/esmeralda/emerald-functions.ts <americana.gba> <otra.gba> <pokeemerald.sym>
npx tsx ../docs/research/esmeralda/emerald-call.ts <rom.gba> <americana.gba> <pokeemerald.sym> <carpeta de tools/emerald>
npx tsx ../docs/research/esmeralda/emerald-state.ts <rom.gba> <americana.gba> <pokeemerald.sym> <carpeta> <caso>
npx tsx ../docs/research/esmeralda/emerald-room.ts <rom.gba> <namedAt.maps>
```
