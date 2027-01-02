# Juegos compatibles

Busca tu juego y su idioma antes de descargar [ss-link](playing.es.md).

## Juegos e idiomas

| Juego | Inglés | Español | Otros idiomas |
|---|---|---|---|
| Pokémon HeartGold | ✅ Probado | 🟡 Debería ir | 🟡 Debería ir |
| Pokémon SoulSilver | 🟡 Debería ir | ✅ Probado | 🟡 Debería ir |
| Pokémon Platino | ✅ Probado | ✅ Probado | 🟡 Debería ir |
| Pokémon Diamante | 🟡 Debería ir | ✅ Probado | 🟡 Debería ir |
| Pokémon Perla | ✅ Probado | 🟡 Debería ir | 🟡 Debería ir |
| Pokémon Negro | 🟡 Debería ir | ✅ Probado | 🟡 Debería ir |
| Pokémon Blanco | ✅ Probado | ✅ Probado | 🟡 Debería ir |
| Pokémon X | ✅ Probado | ✅ Probado | ✅ Probado |
| Pokémon Y | ✅ Probado | ✅ Probado | ✅ Probado |
| Pokémon Rubí Omega | ✅ Probado | ✅ Probado | ✅ Probado |
| Pokémon Zafiro Alfa | ✅ Probado | ✅ Probado | ✅ Probado |
| Pokémon Esmeralda | ✅ Probado | ✅ Probado | ❌ Todavía no |

- ✅ **Probado**: lo hemos jugado con ss-link.
- 🟡 **Debería ir**: la app está hecha para todos los idiomas de estos juegos, pero este no lo hemos probado a fondo. Si lo pruebas, [cuéntanos qué tal](https://github.com/SamuelFriasNieto/ss-link/issues/new?template=he-probado-mi-version.yml).
- ❌ **Todavía no**: puedes jugar y guardar, pero la app no sabe leer el juego, así que no enseña ni tu equipo ni el de tus amigos.

Tú y tus amigos podéis jugar en idiomas distintos. Para saber qué juegos se encuentran en la misma sala, mira [la guía](playing.es.md#qué-juegos-se-encuentran).

### Pokémon X e Y

Cada cartucho lleva varios idiomas, y funciona en el que elegiste al empezar la partida. Solo hemos probado los cartuchos **europeos**, en la **versión 1.0** y sin actualizaciones. Puede que otros no funcionen.

Hacen [casi todo lo que hacen los demás](playing.es.md#pokémon-x-e-y). Además necesitan:

- Una tarjeta gráfica, o gráficos integrados, con **Vulkan 1.1** y los controladores al día. Si la tuya no lo tiene, la app te lo dice al abrir el juego.
- Un procesador con SSE4.2, que tienen casi todos los PC desde 2011.
- Alrededor de 1,5 GB de memoria libre mientras juegas.

### Pokémon Rubí Omega y Zafiro Alfa

**Todavía no están en la app instalada**: de momento, solo en la versión de desarrollo.

Funcionan como [X e Y](#pokémon-x-e-y), y necesitan lo mismo. Solo hemos probado los cartuchos **europeos**, **revisión 2**: Rubí Omega, jugando en inglés y en español, y Zafiro Alfa, en español.

Con tu pareja, de la historia se comparten los ocho líderes, vuestro rival, Blasco, los equipos Aqua y Magma y los entrenadores de los mapas. El jefe del equipo en la Caverna Abisal y el combate junto a Máximo en la Isla del Sur los gana cada uno. En la Liga podéis luchar juntos, la primera vez y la segunda.

### Pokémon Esmeralda

**Todavía no está en la app instalada**: de momento, solo en la versión de desarrollo.

Es el primer juego de Game Boy Advance: puedes jugar, guardar y ver los Pokémon salvajes y los objetos que te rodean, y a tus amigos por el mapa con su equipo, y hacer la historia juntos, pero [parte de lo que añade ss-link aún no está](playing.es.md#pokémon-esmeralda). Hemos probado el juego en español y el de Estados Unidos, en inglés.

### Otros juegos

Los demás, como Rojo Fuego, Rubí o Negro 2, todavía no funcionan: la app dice que no son compatibles y no los abre. Si te gustaría alguno, dínoslo en [Discord](https://ss-link-app.vercel.app/discord).

## Qué ROM necesitas

Una ROM es un archivo con una copia de tu cartucho. Tiene que ser tuya: ss-link no incluye ninguna, y no te vamos a decir dónde conseguirla.

| Juegos | Archivo | Ten en cuenta |
|---|---|---|
| HeartGold, SoulSilver, Platino, Diamante, Perla, Negro y Blanco | `.nds` | Si está en un `.zip`, descomprímelo antes |
| X, Y, Rubí Omega y Zafiro Alfa | `.3ds` o `.cci` | Tiene que estar completa y **descifrada**. Si está cifrada, la app te lo dice |
| Esmeralda | `.gba` | Si está en un `.zip`, descomprímelo antes |

Los juegos en inglés que hemos probado son los europeos, menos Blanco, que es el mismo en Estados Unidos y en Europa, y Esmeralda, que es el de Estados Unidos.

## Qué te dice la app de tu ROM

Al elegir tu ROM, la app mira lo que lleva dentro, no su nombre. Esto es lo que puede pasar:

- **Se abre sin decir nada**: es justo una de las versiones que hemos probado.
- **Dice que la versión no está verificada**: es uno de estos juegos, pero de otro idioma o región, o con algún cambio dentro, como un hack. Pulsa **Usar de todos modos** para jugar. En los juegos marcados con ✅ o 🟡 debería funcionar casi todo. Si algo no va, la app te lo dice o lo apaga.
- **Dice que el juego no es compatible**: no es ninguno de los de la tabla.
- **Dice que es una versión modificada que no sabe leer**: es un hack de Esmeralda que cambia demasiado el juego. Prueba con el original.

Para ver cuál es la tuya con el juego abierto, ve a **Ajustes → Diagnóstico → Reconocido**.
