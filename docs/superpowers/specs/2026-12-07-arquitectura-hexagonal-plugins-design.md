# Arquitectura base: hexagonal y orientada a plugins

Fecha: 2026-12-07
Estado: borrador para aprobación
Relacionado: `2026-12-07-fase1-app-y-lectura-de-memoria-design.md` (fase 1, ya implementada en la rama `fase-1`).

## Intención

ss-link va a crecer mucho: más versiones de juegos, más juegos de Pokémon, otras consolas, quizá juegos que no son de Pokémon, y muchas funcionalidades (verse en el mapa, intercambios, combates, cooperativo, reglas como el tope de nivel...). Además lo van a desarrollar varios colaboradores ayudándose de agentes de IA.

Para que eso escale hace falta, antes de seguir añadiendo cosas, una arquitectura en la que:

- añadir una versión nueva de un juego ya soportado sea **añadir datos, no código**;
- añadir un juego, una consola o una funcionalidad sea **añadir un paquete**, sin tocar el núcleo ni los demás plugins;
- cada pieza tenga límites claros, comprobados por herramientas, para que un colaborador (o su agente) pueda trabajar en un paquete sin entender ni romper el resto.

Este documento fija esa arquitectura y la migración del código de la fase 1 a ella. El harness de IA (ADRs, comprobaciones, revisiones) es un proyecto aparte con su propio diseño, aunque se apoya en las reglas de límites de este.

## Objetivos

1. **Núcleo agnóstico**: no sabe qué es un Pokémon, ni qué consola hay, ni si corre en escritorio o en navegador.
2. **Plugins por capas**: sistemas (consolas), familias (p. ej. Pokémon), motores (código de un grupo de juegos que comparten código) y funcionalidades.
3. **Versiones de un juego como datos**, al estilo de LinkCable: identificación por huella SHA-1 y, si no se conoce, por el código del juego.
4. **Funcionalidades que piden capacidades**, no juegos concretos: una funcionalidad sirve para todo juego que ofrezca lo que necesita, y si falta algo se desactiva diciendo por qué.
5. **Arquitectura hexagonal**: todo lo que toca el mundo exterior (emulador, archivos, red, interfaz, cualquier API exclusiva de escritorio) entra por **puertos** con **adaptadores** intercambiables.
6. **Preparada para la web** sin limitarse en escritorio: lo exclusivo de escritorio vive en adaptadores; en la web esos puertos no existen y los plugins que los necesitan aparecen como "solo escritorio".
7. **Salas multijuego** como LinkCable: jugadores con juegos o versiones distintos de la misma familia comparten sala.
8. **Migrar la fase 1 sin perder nada**: la app sigue haciendo exactamente lo mismo y todos los tests siguen pasando.

## Fuera de este proyecto

- Cargar plugins de terceros en tiempo de ejecución (los plugins son paquetes del repositorio, registrados al compilar).
- Construir la versión web (solo se mantiene posible).
- Implementar la red, las salas o cualquier funcionalidad nueva. Aquí solo se definen los puertos y los formatos que las harán posibles.
- Soportar juegos o consolas nuevos.
- El harness de IA (proyecto aparte).

## Anti-objetivos

- **El núcleo conociendo a Pokémon** (o a cualquier juego o consola concretos).
- **Un plugin importando a otro plugin.** Solo se comunican a través del núcleo (capacidades, eventos, puertos).
- **Código distinto por versión de un juego.** Las diferencias entre versiones son datos.
- **APIs de escritorio fuera de los adaptadores** (Node, Electron, koffi, sistema de archivos...).
- **Una reescritura que deje la app rota** durante semanas: la migración avanza por pasos, cada uno con la app funcionando.
- **Arquitectura de cartón**: capas que existen en carpetas pero que nada impide saltarse. Los límites se comprueban automáticamente.

## Restricciones

- TypeScript estricto, Windows como plataforma principal de desarrollo, Node 24.
- Licencia GPLv3 (el núcleo melonDS DS lo es).
- Electron para escritorio; el emulador sigue siendo un núcleo libretro cargado con koffi (ver fase 1). Electron prohíbe las vistas directas sobre memoria nativa: se copia.
- Los colaboradores trabajan con agentes de IA: los paquetes deben ser pequeños, autocontenidos y documentados para que un agente pueda trabajar en uno con poco contexto.

## Enfoques considerados

### Quién escribe los plugins

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **A. Solo el equipo, dentro del repositorio, registrados al compilar** (elegido) | Simple; los plugins pueden fiarse unos de otros; cambiar una API solo rompe código propio | No hay mercado de plugins |
| B. También terceros, instalados en tiempo de ejecución | Comunidad | Carga dinámica, API versionada inmutable, aislamiento de seguridad: mucho más trabajo |

**Elegido por el usuario: A**, diseñado con contratos (puertos y capacidades) estables y explícitos, para poder abrirse a B en el futuro.

### Organización del repositorio

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| **A. Monorepo con paquetes (pnpm workspaces)** (elegido) | Límites físicos (solo se importa lo declarado); cada paquete con su contexto (bueno para agentes); tests y build por paquete; camino natural hacia plugins de terceros | Más configuración (un `package.json` y `tsconfig` por paquete) |
| B. Un paquete con carpetas por capa | Simple | Límites solo por lint, fáciles de saltar; extraer plugins después cuesta |
| C. Nx | Grafo de proyectos, generadores, "affected" | Demasiada herramienta para el tamaño del equipo |

**Elegido por el usuario: A.**

### En qué proceso corre cada cosa

| Opción | Ventajas | Inconvenientes |
|---|---|---|
| X. Todo en la ventana (como la fase 1 y LinkCable escritorio) | Simple | Un plugin pesado congela la interfaz; la ventana tiene Node: un fallo en la interfaz es acceso total al equipo |
| **Y. Motor en un proceso aparte (`utilityProcess`) e interfaz aislada** (elegido) | Misma forma que la web (Web Worker + página); interfaz fluida; ventana sin Node | Capa de mensajes; copiar cada fotograma (~0,4 MB a 60 fps, asumible) |
| Z. Motor en el proceso principal de Electron | — | Bloquea los eventos de la ventana |

**Elegido por el usuario: Y.**

### Otras decisiones de este diseño

- **Salas multijuego al estilo LinkCable** (decisión del usuario).
- **Web posible, escritorio sin límites**: lo exclusivo de escritorio por puertos con adaptadores; en web esos puertos no existen (decisión del usuario).
- **React para la interfaz** (decisión del asistente): muchos plugins aportarán paneles; es lo que mejor conocen los agentes.
- **pnpm workspaces**, con Turborepo solo si hace falta caché de tareas (decisión del asistente).

## Diseño

### Capas y reglas de dependencia

```
core                 ← no depende de ningún otro paquete del repo
systems/<consola>    → core
families/<familia>   → core
engines/<motor>      → core, systems/*, families/*
features/<función>   → core, families/*          (nunca engines/*, nunca otras features)
adapters/<adaptador> → core (+ bibliotecas de plataforma)
apps/<app>           → todo (raíz de composición)
```

- **Solo `adapters/*`, `apps/*` y la entrada `desktop` de una funcionalidad** (ver más abajo) pueden importar APIs de plataforma: `node:*`, `electron`, `koffi`, sistema de archivos, etc.
- **La parte de lógica de cualquier paquete** no importa DOM ni React. La parte de interfaz de una funcionalidad (`ui`) sí puede usar DOM y React, pero nunca Node.
- Estas reglas se comprueban con lint (p. ej. `eslint-plugin-boundaries` o `dependency-cruiser`) y fallan la comprobación si se rompen.

### Núcleo (`packages/core`)

- **Registro de plugins** (lista fija, construida en la raíz de composición) y su ciclo de vida: `activate(context)` → devuelve algo que se puede desactivar.
- **Sesión de juego**: ROM cargada, sistema, motor y versión identificados; arranque y parada.
- **Registro de capacidades**: los motores (y, como respaldo, las familias) las ofrecen; las funcionalidades las piden; el núcleo las conecta. Si hay varias implementaciones, gana la más específica: la del motor anula la genérica de la familia. Si una funcionalidad necesita algo que no hay, queda desactivada con un motivo legible.
- **Bus de eventos** tipado (p. ej. "fotograma terminado", "juego cargado").
- **Definición de los puertos** (interfaces TypeScript, sin implementación):
  - `Emulator`: cargar ROM, ejecutar fotograma, entrada, salida de imagen y sonido, memoria de guardado.
  - `Memory`: lectura (y en el futuro escritura) por **regiones con nombre**, cada una con su dirección base y tamaño; instantáneas.
  - `Storage`: partidas, configuración, datos de plugins.
  - `Network`: salas, presencia y mensajes (el transporte se decide en la fase 2 con su propio ADR).
  - `UiBridge`: canal tipado entre la lógica (motor) y la interfaz (ventana).
- **Puertos opcionales**: un puerto puede no existir en una plataforma; el núcleo lo trata como una capacidad que falta.

### Sistemas (`packages/systems/<consola>`)

Por consola: mapa de memoria (regiones: en DS, la RAM principal desde `0x02000000`; en GBA, EWRAM `0x02000000` e IWRAM `0x03000000`), lectura de la cabecera de la ROM (título, código del juego) y qué núcleos de emulador la soportan. El primero es `systems/nds`.

### Familias (`packages/families/<familia>`)

Lo común a un grupo de juegos que pueden hablar entre sí. La primera es `families/pokemon`:

- **Contratos de capacidad** de la familia (p. ej. leer el equipo, leer la posición; más adelante escribir un Pokémon para intercambios).
- **Formato común de red** (un Pokémon, una posición en el mundo) y su versión de protocolo.
- **Reglas de compatibilidad** entre juegos de la familia (objetos o formas que no existen en el juego del otro).
- **Códecs por generación** compartidos por varios motores. Ejemplo: el formato PK4 (cifrado y orden de bloques) y la estructura del equipo de Gen 4 son comunes a Diamante, Perla, Platino, HeartGold y SoulSilver.
- **Capacidades genéricas de respaldo**, que no dependen de direcciones: por ejemplo, la búsqueda automática del equipo de Gen 4 recorriendo la memoria (la de la fase 1). Así, con cualquier juego Gen 4 de DS, aunque no haya datos de su versión, el equipo sigue apareciendo como en la fase 1.

### Motores (`packages/engines/<motor>`)

El **código** de un grupo de juegos que comparten código fuente; se escribe una vez. El primero es `engines/pokemon-hgss` (HeartGold, SoulSilver y, en el futuro, sus hacks).

- Implementa las capacidades de la familia para ese código.
- **Versiones como datos** en `versions/*.json`: huella SHA-1, código del juego, idioma, nombre, y cómo obtener las direcciones (tabla propia o, cuando exista una tabla base de la versión USA, un ajuste por zonas como hace LinkCable).
- **Identificación** (como LinkCable), con tres niveles de coincidencia que la sesión expone:
  1. **Exacta**: la huella SHA-1 está en un `versions/*.json`. Se usan sus datos.
  2. **Por código completo** (las 4 letras, p. ej. `IPGS`): misma versión e idioma pero otra huella (un hack o un volcado distinto). Se usan los datos de esa versión, marcada como **"no verificada"**, y cada capacidad que dependa de direcciones hace una comprobación de cordura antes de dar datos (los punteros caen dentro de la RAM, los valores son plausibles, el equipo se descifra). Si falla, esa capacidad aparece como no disponible con el motivo.
  3. **Por prefijo** (3 letras: `IPG` = SoulSilver, `IPK` = HeartGold) de otra región o idioma sin datos: el motor se carga **sin tabla de direcciones**. Solo funcionan las capacidades genéricas de la familia; el resto aparece como no disponible ("no hay datos para esta versión").
  - Una ROM que **ningún motor reconoce** arranca igual (el sistema basta para emular): funcionan las funcionalidades que no piden capacidades del juego, como el explorador de memoria, y las genéricas de la familia si la consola y el formato encajan.
- **Parches de código**, cuando lleguen: localizados por patrones de bytes en la ROM, no por direcciones fijas.

### Funcionalidades (`packages/features/<función>`)

Cada una con dos puntos de entrada:

- `logic`: corre en el motor; declara las capacidades y puertos que necesita; nunca DOM ni Node.
- `ui`: corre en la ventana; componentes React; se comunica con su `logic` por el `UiBridge`.

Una funcionalidad puede **definir su propio puerto y traer su adaptador** (p. ej. "estado en Discord": puerto `Discord` + adaptador de escritorio). Para eso tiene un tercer punto de entrada opcional:

- `desktop`: el adaptador de escritorio de su propio puerto. Es la **única parte de una funcionalidad que puede importar Node o Electron**; implementa la interfaz del puerto, que se define (solo tipos) en `logic`. La raíz de composición de la app de escritorio lo registra. La web no lo importa: en la web el puerto no existe y la funcionalidad aparece como "solo escritorio".

Los paquetes `adapters/*` quedan para la infraestructura compartida (emulador, almacenamiento, canal de mensajes, red); lo que solo usa una funcionalidad vive en la propia funcionalidad.

### Adaptadores (`packages/adapters/<adaptador>`)

- `libretro-desktop`: el anfitrión libretro de la fase 1 (koffi), implementando `Emulator` y `Memory`.
- `storage-fs`: partidas y configuración en disco.
- `ui-bridge-electron`: el canal de mensajes entre `utilityProcess` y la ventana.
- Más adelante: adaptadores web (núcleo WebAssembly, IndexedDB, WebRTC...).

### App de escritorio (`apps/desktop`)

Raíz de composición: crea los adaptadores, registra los plugins y arranca.

- **Proceso principal**: ventana, diálogos, ciclo de vida.
- **`utilityProcess` del motor**: núcleo, emulador, lógica de los plugins.
- **Ventana**: React, `contextIsolation` activado, sin `nodeIntegration`; el preload solo expone el canal de mensajes.
- **Mensajes**: fotogramas (copiados, ~0,4 MB), sonido, entrada, eventos y canales de los plugins. El sonido se reproduce en la ventana (Web Audio), alimentado desde el motor.

### Red y salas (solo contratos en este proyecto)

- Por la red nunca viaja memoria de una versión: viajan mensajes del **formato común de la familia**, con versión de protocolo.
- Al unirse a una sala, cada jugador anuncia sistema, juego, versión y capacidades; una función entre jugadores solo se activa si ambos la tienen.
- La presencia en el mapa solo se muestra si ambos están en el mismo "mundo" (p. ej. Johto con Johto); si no, solo en la lista de la sala.

### Migración de la fase 1

Correspondencia del código actual:

| Actual | Destino |
|---|---|
| `src/game/ram.ts` (lectura, cadenas de punteros) | `core` (utilidades de memoria por regiones) |
| `src/game/pk4.ts`, `party.ts`, `text4.ts`, `species.ts`, `data/species-es.json`, `data/text4-int.json` | `families/pokemon` (códecs Gen 4 y datos de la familia) |
| `src/game/addresses.ts`, `state.ts`, `data/roms/IPGS.json` | `engines/pokemon-hgss` (capacidades + `versions/soul-silver-es.json`, identificada por su SHA-1 `beaae88bb1dc7d09de5f393a67ef0559bde508c8`) |
| `src/game/scanner.ts` + `src/renderer/explorer.ts` | `features/memory-explorer` (logic + ui) |
| `src/renderer/panel.ts` | `features/status-panel` (logic + ui) |
| `src/core/*` (libretro, savefile, audio-ring) | `adapters/libretro-desktop`, `adapters/storage-fs`; `audio-ring` a la ventana |
| `src/main`, `src/renderer` (resto) | `apps/desktop` |
| `tools/` | se queda en `tools/` |

- La migración se hace **por pasos, cada uno con la app funcionando y los tests en verde**. Los tests existentes se mueven con su código.
- Comportamiento visible idéntico al de la fase 1: mismo panel, mismo explorador, mismo guardado, mismas teclas.

## Cuándo está terminado

- La estructura de paquetes existe y las reglas de dependencia se comprueban automáticamente: romper una falla la comprobación.
- El núcleo no contiene nada de Pokémon ni de una consola concreta (comprobable buscando en su código).
- La app de escritorio funciona como en la fase 1, con el motor en `utilityProcess` y la ventana sin Node.
- SoulSilver ES se reconoce por su huella (coincidencia exacta). Con tests de identificación: una ROM con código `IPGS` y otra huella usa los datos españoles como "no verificada"; una con código `IPGE` (USA) se reconoce como SoulSilver sin tabla, mapa y posición salen como no disponibles con motivo, y el equipo sigue apareciendo por la búsqueda genérica de la familia.
- El panel de estado y el explorador de memoria son funcionalidades que piden capacidades. Si se cargara un juego sin la capacidad "equipo", el panel lo indicaría en vez de fallar.
- Todos los tests de la fase 1 pasan en su nueva ubicación, más los nuevos de núcleo (registro de plugins, capacidades, identificación de versiones).

## Decisiones tomadas tras la revisión del diseño (del asistente)

- **Tres niveles de identificación** (exacta, código completo "no verificada" con comprobaciones de cordura, prefijo sin tabla), para que una ROM conocida a medias nunca muestre datos basura con apariencia de buenos.
- **Las familias pueden ofrecer capacidades genéricas de respaldo**, para conservar el comportamiento de la fase 1 (el equipo aparece con cualquier juego Gen 4) sin que cada motor lo repita.
- **Tercera entrada `desktop` en las funcionalidades** para su adaptador propio, como única excepción a "solo adapters y apps tocan la plataforma".

## Lo que queda a criterio de quien lo construya

- Nombres exactos de los paquetes (`@ss-link/core`...), de las capacidades y de los eventos.
- Herramienta concreta para comprobar los límites (`eslint-plugin-boundaries`, `dependency-cruiser` o ambas).
- Si usar Turborepo desde el principio o solo scripts de pnpm.
- Formato exacto de los mensajes entre motor y ventana y de los `versions/*.json`, siempre que cubran lo descrito.
- Biblioteca de estado de React (o ninguna).
- Orden de los pasos de la migración.
