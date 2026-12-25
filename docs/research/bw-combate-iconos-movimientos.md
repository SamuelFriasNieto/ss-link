# Blanco y Negro: combate en curso, iconos y movimientos por nivel

Investigación del issue #346. Comprobado el 2026-12-25 con las ROMs de España, `IRAS` (Blanco) e `IRBS` (Negro). Solo hechos; lo que no se ha comprobado va marcado **[sin confirmar]**. Completa `bw-capacidades.md` (rama `research/bw-capacidades`).

## Archivos de la ROM

`a/0/0/7`, `a/0/1/6`, `a/0/1/8` y `a/0/2/1` son idénticos byte a byte en las dos ROMs.

### Iconos: `a/0/0/7`

- Archivo 0: las paletas (NCLR). Del 1 al 6: animación. Desde el 7, dos archivos por icono `n`: el normal en `7 + 2n` y el de la hembra en `8 + 2n`. El de la hembra solo tiene contenido con `n` = 521 (Unfezant), 592 (Frillish) y 593 (Jellicent).
- `n` es la especie hasta la 649; 650, el huevo; 651, el huevo de Manaphy; desde 652, las formas.
- Qué paleta lleva cada icono: tabla de 712 bytes en `0x0209E45C` del ARM9. Los cuatro bits bajos, la del normal; los altos, la de la hembra.
- Rutinas del ARM9: `0x0201BAD8` (qué archivo) y `0x0201BB78` (qué paleta).

### Ficha de la especie: `a/0/1/6`

| Sitio | Qué es |
| --- | --- |
| `+0x1C` (u16) | número de los datos de su primera forma; 0, no tiene propios |
| `+0x1E` (u16) | puesto de su primera forma entre los iconos de formas (`n` = 652 + puesto); el 0 es un puesto de verdad, el de Unown |
| `+0x20` (u8) | cuántas formas |
| `+0x21`, bit `0x80` | todas las formas llevan el mismo icono |

### Movimientos: `a/0/1/8`, `a/0/2/1` y textos 202

Las listas por nivel están en `a/0/1/8`, una por ficha de datos (también las de formas); los datos de cada movimiento, en `a/0/2/1`; las descripciones, en el archivo 202 de `a/0/0/2` (560 textos). Las 649 especies y las 13 formas con lista propia coinciden con las de PKHeX.

### Textos comprimidos

Los nombres de entrenador (archivo 190 de `a/0/0/2`) empiezan por `0xF100`: siguen letras de 9 bits seguidas, desde el bit bajo y usando los 16 bits de cada unidad, y acaban en `0x1FF`. En la memoria del combate el nombre llega igual, comprimido.

## El combate en la memoria

`0x021F6358`, igual en `IRAS` y en `IRBS`, está en los datos del overlay 93 (el combate entero, cargado en `0x021B60C0`) y señala el módulo del combate, M.

| Sitio | Qué es |
| --- | --- |
| `M+0x00` | puntero a los datos con los que empieza, S |
| `M+0xC8` | puntero a M: así empieza la copia **que se enseña**. Deja de cuadrar al acabar el combate |
| `M+0xCC` | cuatro bandos de `0x1C` bytes: seis punteros a combatientes y cuántos son (u8 en `+0x18`) |
| `M+0x1B0` | la copia de **quien decide** el combate, con la misma forma. Va por delante de lo que se ve |
| `S+0x00` (u32) | clase: 0 salvaje, 1 entrenador. Otras (otra persona, Metro Batalla) **[sin confirmar]** |
| `S+0x04` (u32) | 0 individual, 1 doble, 2 triple, 3 rotatorio |
| `S+0x48` | punteros a los entrenadores, uno por bando. En `+0x14` de cada uno, el puntero al nombre: letras (u16) en `+0x02` y texto desde `+0x08` |

- **Bandos**: 0, tú; 1, el rival; 2, tu compañero, y 3, el segundo rival **[sin confirmar: 2 y 3]**.
- **Orden de los punteros**: el del campo. Al salir uno cambia su sitio con el que se va. En el campo están los 1, 2 o 3 primeros; en el rotatorio, los tres están a la vista y lucha el primero.

Un combatiente:

| Sitio | Qué es |
| --- | --- |
| `+0x00` | puntero a su PK5 completo (220 bytes) |
| `+0x0C` (u16) | especie |
| `+0x0E` (u16) | PS máximos |
| `+0x10` (u16) | PS |
| `+0x18` (u8) | nivel |
| `+0x19` (u8) | su puesto: 0–5 los tuyos, 12–17 los del rival |
| `+0x104` | cuatro movimientos de 14 bytes: número (u16), PP (u8), PP máximos (u8) |

Al subir de nivel el juego actualiza también el PK5.

## Cómo se comprobó

- Con un salvaje, hasta el final, en los dos juegos: los PS bajan con cada golpe y al acabar no hay combate.
- Con N y seis Pokémon, hasta el final, en los dos juegos (ROMs copiadas y modificadas para llegar a él desde el principio): salieron en el orden 1, 3, 4, 6, 5, 2, y se leyó bien cada uno. También los cambios propios.
- Doble, triple y rotatorio: solo en `IRAS`, cambiando la regla del combate en la copia de la ROM.
- Iconos: 24 de 24 idénticos, píxel a píxel, a los del menú de equipo del juego, en los dos.

## Qué se sabe para el contrato `BATTLE`

`BattleSide.active` basta para triples y rotatorios: lleva tres huecos, y en el rotatorio el primero es el que lucha. Un Pokémon con Ilusión (Zoroark) sale como lo que es.
