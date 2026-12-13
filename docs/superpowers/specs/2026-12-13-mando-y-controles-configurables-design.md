# Mando y controles configurables

Fecha: 2026-12-13 · Rama: `feat/mando-y-controles`

## Objetivo

Que se pueda jugar con un mando (Xbox, PlayStation, Switch Pro… cualquiera que Chromium reconozca) y que el jugador
pueda cambiar qué tecla o qué botón del mando hace cada cosa: los botones de la DS y los atajos de la app.

## Alcance

Dentro:

- Los 12 botones de la DS (A, B, X, Y, L, R, Start, Select, ↑ ↓ ← →) desde teclado y mando.
- El stick izquierdo del mando también hace de cruceta.
- Los atajos de la app **frenar**, **acelerar** e **intercambiar pantallas**, configurables en teclado y en mando.
- Una ventana **Controles**, abierta desde la barra del emulador, para cambiar las asignaciones y restaurar las de
  fábrica.
- Las asignaciones se recuerdan entre sesiones, para todos los juegos.

Fuera (por ahora):

- La pantalla táctil con el stick: sigue siendo el ratón.
- Varias teclas o botones para una misma acción.
- Perfiles por modelo de mando: una sola asignación vale para todos.
- Vibración.
- Los atajos de **estados de guardado** (`F1`–`F4` cargan; `Shift` izquierdo + `F1`–`F4` guardan) siguen fijos y solo
  en teclado: combinan tecla y modificador y no encajan en el modelo de «una tecla por acción».

## Decisión de enfoque

El mando se lee en la ventana de la app (renderer) con la **API Gamepad** de Chromium (`navigator.getGamepads()`).
Chromium normaliza los mandos habituales a la distribución estándar (`mapping: "standard"`), así que una asignación por
índice de botón sirve para todos.

- No hay dependencias nuevas, ni cambios en el núcleo, en los puertos ni en el protocolo ventana↔motor: el mando acaba
  en el mismo `InputState` (`buttons` + `pointer`) que ya produce el teclado. Por eso no hace falta ADR.
- Todo vive en `apps/desktop/src/renderer`.
- Descartado: leer el mando de forma nativa en el proceso del motor con SDL (dependencia nativa de peso, para ganar solo
  el mando con la ventana minimizada) y un puerto `InputSource` del núcleo con un adaptador (hoy tendría una única
  implementación; la futura versión web también usaría la API Gamepad). Si un día hace falta, se extrae.

## Modelo: acciones y asignaciones (`renderer/controls.ts`)

```ts
type DsButton = 'a' | 'b' | 'x' | 'y' | 'l' | 'r' | 'start' | 'select' | 'up' | 'down' | 'left' | 'right';
type AppShortcut = 'slower' | 'faster' | 'swap';
type Action = DsButton | AppShortcut;

interface Controls {
  /** `KeyboardEvent.code`, o null si la acción no tiene tecla. */
  keyboard: Record<Action, string | null>;
  /** Índice del botón del mando (distribución estándar), o null si no tiene. */
  gamepad: Record<Action, number | null>;
}
```

- Cada `DsButton` se corresponde con su bit libretro (`JOYPAD` de `input.ts`).
- **Una tecla por acción y una acción por tecla** (lo mismo en el mando). `assign(controls, device, action, code)`
  devuelve unas asignaciones nuevas en las que, si `code` ya era de otra acción, esa otra acción se queda en `null`.
  También devuelve qué acción lo ha perdido, para que la ventana lo señale.
- No se pueden asignar en teclado `Escape` (sale de la pantalla completa y cancela una captura), `F1`–`F4` (estados
  de guardado, que siguen fijos) ni `ShiftLeft` (el modificador que guarda el estado).
- Persistencia en `localStorage`, clave `sslink.controls`, con el criterio de `settings.ts`: `loadControls` valida cada
  entrada por separado (teclado: cadena no vacía que no sea `Escape`, `F1`–`F4` ni `ShiftLeft`; mando: entero de 0 a 31) y la que no se entienda
  vuelve a su valor de fábrica sin afectar a las demás. Si al cargar dos acciones comparten la misma tecla, se queda con
  ella la primera en el orden de la tabla y la otra se queda en `null`.
  `saveControls` registra el error en consola si no puede guardar, como `saveSettings`.

### Valores de fábrica

| Acción | Teclado | Mando (índice estándar) |
|---|---|---|
| A | `KeyX` | 1 · botón derecho (B en Xbox, ○ en PlayStation) |
| B | `KeyZ` | 0 · botón de abajo (A en Xbox, ✕) |
| X | `KeyS` | 3 · botón de arriba (Y en Xbox, △) |
| Y | `KeyA` | 2 · botón izquierdo (X en Xbox, □) |
| L | `KeyQ` | 4 · LB / L1 |
| R | `KeyW` | 5 · RB / R1 |
| Start | `Enter` | 9 · Start / Options |
| Select | `ShiftRight` | 8 · Back / Share |
| ↑ ↓ ← → | flechas | 12 · 13 · 14 · 15 · cruceta |
| Frenar | `Comma` | 6 · LT / L2 |
| Acelerar | `Period` | 7 · RT / R2 |
| Intercambiar pantallas | `KeyE` | 11 · R3 (pulsar el stick derecho) |

Los botones de la DS van **por posición**, como en una DS: el A de la DS es el botón de la derecha.

## Lectura

### Mando (`renderer/gamepad.ts`)

`GamepadReader` recibe la función `getGamepads` (inyectada, para probarlo con mandos falsos) y las asignaciones. Su
`poll()` devuelve:

- `buttons`: máscara de bits libretro con los botones de la DS pulsados, juntando **todos** los mandos conectados (OR).
- `shortcuts`: los atajos cuyo botón **acaba de pulsarse** en esta lectura (flanco de subida; mantenerlo no repite).
- El stick izquierdo (ejes 0 y 1) suma ↑ ↓ ← → cuando pasa de la zona muerta, **0,5**, en ese eje.
- Un botón cuenta como pulsado si `pressed` o si `value > 0,5` (los gatillos analógicos).
- Los mandos sin `mapping: "standard"` también se leen por índice. Sus valores de fábrica pueden no tener sentido, pero
  se pueden reasignar.

`setControls()` cambia las asignaciones en caliente.

La app llama a `poll()` una vez por fotograma (`requestAnimationFrame`) mientras la ventana existe. Si no hay mandos, no
hace nada.

### Teclado y unión (`renderer/input.ts`)

- `Input` deja de usar `DEFAULT_KEYS`: recibe las asignaciones de teclado (y `setKeys()` para cambiarlas).
- Guarda por separado la máscara del teclado y la del mando, y el `InputState` que manda al motor lleva las dos unidas
  (OR). Solo avisa (`onChange`) cuando el resultado cambia, como hoy.
- El `blur` suelta el teclado, como hoy. El mando sigue lo que diga la API. **A comprobar con un mando real**: si
  Chromium entrega datos con la ventana visible pero sin foco. Si no los entrega, se acepta y se documenta en el README.

### Atajos (`renderer/shortcuts.ts`)

- `listenShortcuts` lee frenar, acelerar e intercambiar de las asignaciones de teclado (con `setKeys()` para
  cambiarlas). Los estados (`F1`–`F4`) siguen como están.
- La guarda actual «con Select pulsado, las F no hacen nada» mira la tecla que tenga asignada Select, no `ShiftRight`
  fija.
- Con la ventana Controles abierta, los atajos se **suspenden** (`setSuspended()`, como `Input`): el teclado no los ejecuta
  ni les quita su efecto (`preventDefault`), para que Enter, Espacio o Tab sigan sirviendo en la ventana; los del mando
  se descartan en la app.
- Los atajos del mando salen de `GamepadReader.poll().shortcuts` y llegan por el mismo `run(shortcut)`.

## Ventana Controles (`renderer/ControlsWindow.tsx`)

- **Botón en la barra** (`Toolbar.tsx`) con icono de mando y título «Controles». Funciona también sin juego cargado.
- **Ventana modal** encima del juego:
  - Arriba, el estado del mando: el `id` del primer mando conectado (p. ej. «Xbox 360 Controller (XInput STANDARD
    GAMEPAD)»), o «No hay ningún mando: conéctalo y pulsa un botón» (Chromium no muestra un mando hasta que se pulsa
    algo).
  - Una tabla con una fila por acción: primero los botones de la DS y, bajo el título «Atajos», los tres atajos.
    Columnas **Teclado** y **Mando**.
  - Cada casilla enseña un nombre legible:
    - Teclas: «Flecha arriba», «X», «Enter», «Mayús dcha.», «,», «.»…; si el código no tiene un nombre conocido, el
      propio código.
    - Mando: «Derecha (B / ○)», «Abajo (A / ✕)», «Arriba (Y / △)», «Izquierda (X / □)», «LB», «RB», «LT», «RT»,
      «Back», «Start», «L3», «R3», «Cruceta ↑/↓/←/→», «Guía» o «Botón N».
    - Sin asignar: «—».
  - **Captura**: al pulsar una casilla, pasa a «Pulsa una tecla…» o «Pulsa un botón…». La siguiente tecla (en la
    columna Teclado) o el siguiente botón del mando (en la columna Mando) se asigna y la captura acaba. La columna
    Teclado no hace caso al mando, ni la columna Mando al teclado. `Esc` cancela la captura; fuera de una captura, cierra
    la ventana. Solo hay una captura a la vez.
  - Una **×** pequeña en cada casilla asignada la deja en «—».
  - Si la tecla o el botón era de otra acción, esa fila se queda en «—» y se resalta un momento.
  - Abajo: **Restaurar valores de fábrica** y **Cerrar**.
- **Mientras la ventana está abierta**, el juego no recibe entrada (la máscara que se manda es 0, ni teclado ni mando) y
  los atajos no actúan. Al cerrar, el foco vuelve al juego (`focusGame`, como hace la barra).
- Cada cambio se guarda y se aplica al momento.

## Errores y casos límite

- `localStorage` ilegible o con valores raros: valores de fábrica por entrada (ver Persistencia).
- Se desconecta el mando con un botón pulsado: deja de aparecer en `getGamepads()` y su máscara vuelve a 0.
- Dos mandos a la vez: se suman. La ventana enseña el nombre del primero.
- Acción sin asignar: simplemente no se puede usar con ese dispositivo.

## Pruebas (TDD: cada test se ve fallar antes de implementar)

- `controls.test.ts`: valores de fábrica; `loadControls` con JSON roto, entradas inválidas o duplicadas; `assign` quita
  la tecla o el botón a la otra acción y dice cuál; `Escape`, `F1`–`F4` y `ShiftLeft` no se asignan; `saveControls` y `loadControls` de ida y
  vuelta.
- `gamepad.test.ts` (con `getGamepads` falso): botones → máscara; gatillo por `value`; stick dentro y fuera de la zona
  muerta; dos mandos; atajo solo en el flanco de subida; sin mandos → nada; `setControls` en caliente.
- `input.test.ts`: teclado y mando unidos; las teclas salen de las asignaciones; `onChange` solo cuando cambia el
  resultado.
- `shortcuts.test.ts`: las teclas de los atajos salen de las asignaciones; la guarda de Select sigue la tecla asignada.
- `controls-window.test.tsx`: capturar en teclado y en mando (falso); la columna equivocada no captura; `Esc` cancela;
  × deja «—»; conflicto deja «—» en la otra fila; restaurar; con la ventana abierta el juego no recibe entrada.
- `toolbar.test.tsx`: el botón abre la ventana.
- A mano, en la app y con un mando real: jugar, reasignar, reiniciar la app y ver que se recuerda, y qué pasa sin foco.

## Documentación

- README: la tabla de teclas pasa a ser «valores de fábrica» de teclado **y** mando, con la nota de que se cambian en
  **Controles**. Se añade Controles a la tabla de la barra.
