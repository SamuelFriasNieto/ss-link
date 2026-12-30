# X e Y: amigos en el mapa con su ropa (#581, parte 1 del #515)

**Se puede.** Un amigo sale con la ropa, el peinado, el color de pelo y la piel que lleva en su partida. Caben de cinco a siete con conjuntos distintos, según el mapa; los demás se quedan con el aspecto de ahora (modelos 147 y 148).

Probado en X e Y europeas 1.0, sin ventana, con copias de las partidas. Las direcciones son las mismas en las dos ROMs y en la X de EE. UU. de RE-DEX. Los programas con los que se midió, `kit.ts` y `cli.ts`, están en esta carpeta; para usarlos, cópialos a `tools/dress/` sin versionarlos (entran en el código del motor, y en `tools/` eso no se admite) y, desde `tools/`, `npx tsx dress/cli.ts <escenario> <rom> <copia de la partida> <carpeta temporal>`.

Fuente de partida: RE-DEX (MIT, github.com/Recoi1/RE-DEX), `docs/re/x-field-move-models.md`, apartados «Appearance» y «Dressed puppets»; `puppet.rs` y `wardrobe.rs`. Lo marcado con (nuevo) no está allí.

## La ropa del jugador

- En los datos de la partida, bloque `trainer` (`program.story.blocks.trainer.memory`, `0x129b0`): `+0x05` es el sexo (1, chica) y `+0x30`, 16 bytes con todo el aspecto: cuatro palabras de campos de bits. En el archivo, `0x14005` y `0x14030`.
- La tabla de campos y sus máximos está en RE-DEX. El juego sustituye por el conjunto de fábrica lo que se salga, **menos la piel, que no comprueba**: hay que validarla al recibirla (en las partidas solo se han visto 1, 2 y 3).

## Vestir a un amigo

Modelos: 2, chico; 1, chica. Funciones, en el programa: `0x12EA10` (chico) y `0x12ED30` (chica), `(cuerpo, ropa)`, pasan los 16 bytes a un cuerpo de 0x40; `0x46E834(montónA, montónB, conjunto)` empieza a cargar un conjunto. En `DllField`: `+0x52428` (pedir) y `+0x5250C` (soltar), `(sistema, conjunto)`. `sistema` es `[gestor+0x14B0]`; los montones, `[sistema+4]` y `[sistema+0xC]`.

El conjunto: `0, chico?1:0, 0xFF, marca, 0xFFFF, 0xFFFF, puntero al cuerpo`. La marca es siempre **0**: con 1 usa las piezas del jugador, que gastan 2,35 MB cada vez. Es lo que habíamos medido en el #449.

Con la marca a 0 tal cual hay dos problemas, y los dos se arreglan igual (nuevo):

- las chicas salen sin pelo;
- cada amigo gasta 135 KB del montón `0x14c`, y con el sexto el juego se para.

**El arreglo:** al empezar a cargar, el cargador crea una entrada (lista en `[[0x5E9EE4]+0x3C]+4`, 20 punteros) cuyo campo `+0x10` es el hueco del jugador: -1 con la marca a 0. Si vale 1 cuando el montador la lee, monta el pelo entero, y crear al amigo gasta 6 KB de `0x14c`. No llega a usar los montones del jugador.

1. Una rutina nuestra, en una sola llamada: `0x46E834`, buscar la entrada en estado 1 (primer byte) y poner 1 en `+0x10`. Tiene que ser seguido, porque la vuelta siguiente del mapa ya la lee.
2. Pedir el conjunto con `DllField+0x52428`: se queda con la entrada ya empezada.
3. Esperar a que su hueco (`sistema+0x1DF8`, 20 de 16 bytes: petición, estado, conjunto) esté en petición 0 y estado 3: de 70 a 126 fotogramas. Los siete pedidos seguidos tardan 263.
4. Devolver `+0x10` a -1. Si no, al soltar el conjunto se vacía el hueco del jugador.
5. Crear al personaje como ahora, con el conjunto de cuarto dato en vez de 0. `CREATE` pone hoy un 0 ahí.

El código está en `requestWith` y `dressed` (`kit.ts`).

## Cuánto gasta y qué hay que dejar libre

| Montón | Cada amigo | Dejar libre |
| --- | --- | --- |
| `0x5a` (memoria normal, en `0x821B18C`; no cuelga de `heaps.root`) | 45-59 KB | **540 KB**: con 528 KB, al cruzar andando de zona el juego se para; con 535 KB, no. Guardar pide unos 475 KB |
| `0x5d` | 0,28-0,5 MB; la primera chica, 1,2 MB, o 1,35 MB en la tienda | lo que gasta el amigo y margen; 512 KB es prudente (se ha guardado con 591 KB; no se ha buscado el mínimo) |
| `0x14b` | 34 KB | lo de ahora |
| `0x14c` | 6 KB | lo de ahora |

Quien lleva la misma ropa que otro amigo comparte sus piezas. Los rivales de ahora no gastan `0x5a`.

Libre sin amigos, y cuántos caben dejando esos márgenes (el número es el que sale de las medidas; con siete solo se ha comprobado que el juego sigue en marcha):

| Mapa | `0x5a` | `0x5d` | Caben |
| --- | --- | --- | --- |
| Ruta 2 (259) y Pueblo Acuarela (8) | 842 KB | 3,85 MB | 5 |
| Tienda de Pueblo Acuarela (10) | sin medir | 3,26 MB | 4-5: con 6 quedan 2 KB, y con el séptimo se para |
| Yantra (172) | 849 KB | 5,11 MB | 5 |
| Témpera (211) | 2,94 MB | 5,14 MB | 7 |
| Luminalia (67) | 2,91 MB | 4,84 MB | 7 |
| Fluxus (222) | sin medir | 5,82 MB | 7 por `0x5d` |

## Lo que se ha comprobado

- **Quitar y cambiar de ropa:** quitar al personaje, esperar 60 fotogramas y soltar el conjunto. Doce veces seguidas, y la memoria vuelve exacta. RE-DEX vio colgarse el juego si se suelta en el mismo fotograma; no lo hemos repetido.
- **Combates y pantallas que tapan el mapa** (equipo, mochila…): los personajes siguen, pero el juego suelta toda la ropa. Al volver hay que pedirla otra vez. Los del sexo del jugador se dibujan solos; a los del otro hay que quitarlos y crearlos de nuevo con la ropa ya cargada, porque el juego no recarga su modelo.
- **Puertas:** desaparecen con el mapa, ropa incluida. Se empieza de cero.
- **Andar a otra zona y volver:** siguen vestidos (hasta cinco).
- **Guardar:** con tres delante, la partida guardada se abre limpia.
- **Andar y correr:** las acciones 26 y 27 de ahora valen. La 77 pone la postura de la bici, sin bici.
- **Ropa igual que la del jugador:** no se mezcla con la suya, por la marca.

## Lo que falta por mirar en la parte 2

- Un estado guardado a mitad de una carga: la entrada puede quedarse con el 1 en `+0x10`. Al empezar, conviene devolver a -1 las que tengan la marca a 0.
- Con un amigo en Surf (hundido hasta la cintura) o en los raíles de Luminalia.
- Cambiarse de ropa en una boutique con amigos vestidos delante.
- Huellas de las funciones (`fingerprint`) en vez de direcciones, como en `commands.ts`.
