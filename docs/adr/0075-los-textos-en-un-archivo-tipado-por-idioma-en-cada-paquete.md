# 0075. Los textos, en un archivo tipado por idioma en cada paquete

- Fecha: 2026-12-26

## Contexto

La app solo está en español, con los textos dentro del código, y queremos traducirla, empezando por el inglés (#354).

- Los paquetes no pueden importar de la app (ADR 0003): un archivo único de textos en la app no les sirve.
- No todo sale de la interfaz. Los avisos y los motivos se escriben en el proceso del motor (ADR 0005), y muchos nacen en un motor de juego, que las funcionalidades no pueden importar.
- Los nombres de movimientos, habilidades y objetos ya salen de la ROM de cada jugador (ADR 0042): no se traducen.

## Decisión

- **Cada paquete guarda sus textos en `src/texts/`**: un archivo por idioma (`es.ts`, `en.ts`, `pt-BR.ts`, `fr.ts`) e `index.ts`, que los junta en `texts: Record<Locale, Texts>`. Se usan con `texts[locale]`.
  - El español es la referencia: `Texts = typeof es`. A los demás idiomas no les puede faltar ni sobrar un texto, porque no compila.
  - Un texto con variables o plurales es una función.
- **El núcleo define `Locale`**, la lista de idiomas, y tiene sus propios textos como un paquete más. No conoce los de los demás.
- **En francés, `:`, `;`, `!`, `?`, `%` y las comillas llevan un espacio duro (U+00A0) escrito en el propio texto.** Cuando es el código el que junta dos partes con dos puntos, usa `COLON[locale]` (núcleo).
- **Lo que se escribe en el motor sale ya traducido**, con `ctx.locale` (`SessionContext`). La app se lo da al proceso del motor al arrancarlo (`EngineConfig.locale`) y no cambia durante la sesión.
  - `startSession` usa el español si no se le dice otra cosa, para las herramientas y los tests. Quien aloja una partida no puede olvidarlo: `EngineHostDeps.locale` es obligatorio.
- **Lo que se escribe antes de que haya sesión recibe el idioma**: `SystemPlugin.readHeader(rom, locale)`, que puede decir por qué una ROM no sirve (ADR 0074), a través de `identifyRom`. Este usa el español si no se le dice otra cosa, como `startSession`.
- **Las tablas de datos de un juego llevan la clave del texto, no el texto**: así siguen siendo datos, iguales en todos los idiomas. Los jefes de la historia son `BossData`, y `nameBosses` (familia) les pone los nombres.
- **En portugués de Brasil, los nombres propios van en inglés** (ciudades, líderes, objetos, naturalezas): estos juegos no salieron en portugués, y es lo que el jugador lee en su ROM.
- **El `name` de un plugin no se traduce**: es para los registros. Cómo se llama cada funcionalidad para el jugador lo dice la ventana, por su id, con sus propios textos (`featureName`, en `apps/desktop/src/texts`).
- **Las interfaces reciben `locale` como propiedad**, y se la pasan a sus componentes.
- **Los dos motivos que ya viajaban por la sala llevan al lado su idioma**, `lang`, opcional: por qué alguien no puede combatir (`busy` en los retos y `why` en los combates en pareja). Si es el del lector, se enseña; si no, un motivo general en el suyo. Sin `lang` (una app anterior) cuenta como español.
- Los mensajes para quien programa (`console.error`) y los de las herramientas siguen en español.
- **El idioma se elige en Ajustes → Aspecto, y de fábrica sigue al sistema**: el primero de los idiomas del sistema que tenga la app y, si no tiene ninguno, el inglés. Solo se mira la lengua, no el país: a un sistema en `pt-PT` le sale `pt-BR`. Lo guarda el proceso principal en `config.json` (`Language`), no la ventana con los demás ajustes: hace falta para los diálogos y para arrancar el motor.
- **Los nombres de los juegos y de sus versiones los pone la ventana, por su id** (`gameName`, `versionName` y `sessionName`, en `apps/desktop/src/texts`). `EngineGame.name` y `label` siguen en español, y `label` sigue viajando así en el anuncio de juego: solo se enseña si la app no conoce la versión (la de un amigo con una app más nueva, o una ROM de la que no hay datos: ahí es el nombre del juego y su código, y el nombre sale en el idioma de la app). `room-link.ts` cambia el de cada amigo antes de dárselo al motor.

## Alternativas consideradas

- **Una librería (i18next, FormatJS…):** otra dependencia para lo que TypeScript ya hace. Comprobar claves y variables al compilar pide configuración aparte.
- **JSON por idioma:** más conocido para quien traduce, pero habría que escribir las variables, los plurales y la comprobación de claves.
- **Mandar códigos a la ventana y traducir allí:** la ventana tendría que conocer los textos de cada motor, y los motivos (`Unavailable.reason`) dejarían de ser un texto listo para enseñar.
- **Mandar por la sala un código en vez del motivo:** daría todo el detalle a todos, pero muchos de esos motivos los escriben los motores (`Unavailable.reason`): habría que cambiar las capacidades y todos los motores.
- **Que quien aloja mande `label` en su idioma, o en el de cada amigo:** el primero lo leerían mal los demás, y el segundo cambia el formato del anuncio. El id de la versión ya viaja.
- **Un contexto de React con el idioma:** si se olvida ponerlo, sale el idioma por defecto sin avisar; una propiedad que falta no compila. Además, el núcleo no puede tener React y una funcionalidad puede no ser de ninguna familia.

## Consecuencias

- Un texto nuevo se escribe en todos los idiomas en el mismo cambio.
- Añadir un idioma es añadirlo a `Locale`: el compilador señala cada paquete al que le falta su archivo.
- Quien traduce edita TypeScript, aunque sea un archivo con solo textos.
- Cambiar de idioma con un juego abierto cambia la ventana, pero los avisos del motor siguen en el de antes hasta abrir otro juego.
- Un juego o una versión nuevos necesitan su nombre en los textos de la ventana: lo exige un test.
- De un amigo no se dice que su versión no está verificada: el anuncio solo lo lleva dentro de `label`.
- Un texto escrito por el motor no debe viajar por la sala: el amigo lo leería en el idioma de quien lo manda.
