# Fase 1 (app con emulador y lectura de memoria): plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** App de escritorio Electron que ejecuta Pokémon SoulSilver (ROM española, `IPGS`) con el núcleo libretro melonDS DS y muestra en directo mapa, X/Y y equipo leídos de la RAM, con un explorador de memoria para encontrar las direcciones.

**Architecture:** La lógica del juego (`src/game/`) es TypeScript puro que solo recibe un `Uint8Array` con la RAM principal y una tabla de direcciones JSON; se prueba con Vitest sin emulador. El anfitrión libretro (`src/core/`) carga `melondsds_libretro.dll` con `koffi` y corre en el proceso de la ventana (Node activado), donde el bucle (`src/renderer/`) pinta en `<canvas>`, suena por Web Audio y lee teclado y ratón. El proceso principal (`src/main/`) solo crea la ventana y abre el diálogo de ROM.

**Tech Stack:** Electron 45, TypeScript 5 (compilado con `tsc` a CommonJS), koffi 3.4, Vitest 5, Node 24.

**Spec:** `docs/superpowers/specs/2026-12-07-fase1-app-y-lectura-de-memoria-design.md`

## Global Constraints

- Windows 11 x64. Nada que requiera compilador de C/C++.
- Licencia del proyecto: GPLv3 (archivo `LICENSE`).
- Nunca se versionan ROMs, partidas, BIOS ni el núcleo: `.gitignore` incluye `*.nds`, `*.sav`, `*.dsv`, `cores/`, `bios/`, `dist/`, `node_modules/`.
- El núcleo se descarga con `npm run setup` desde `https://buildbot.libretro.com/nightly/windows/x86_64/latest/melondsds_libretro.dll.zip` a `cores/melondsds_libretro.dll`.
- RAM principal de la DS: empieza en `0x02000000`; tamaño el que dé el núcleo (`retro_get_memory_size(2)`, 4 MiB en modo DS). Los punteros del juego son direcciones absolutas `0x02xxxxxx`.
- Las direcciones del juego viven en `data/roms/<código>.json` (código del juego en la cabecera de la ROM, bytes `0x0C–0x0F`; SoulSilver España = `IPGS`). Ninguna dirección del juego se escribe en código TypeScript.
- En esta fase el programa **no escribe** en la RAM del juego.
- Textos de la interfaz en español.

## Review Focus

1. **Juego sin cargar, en la pantalla de título o en una transición:** los punteros valen 0 o apuntan fuera de la RAM; el panel debe mostrar "—" y no lanzar errores. → test en Task 1 (`resolveChain` devuelve `null`) y en Task 5 (`readGameState` con RAM vacía).
2. **Equipo a medio escribir por el juego (suma de comprobación incorrecta):** ese Pokémon se omite y el resto se muestra. → test en Task 2 (`decodePartyPk4` devuelve `null`) y en Task 3.
3. **ROM distinta de `IPGS` (USA, HeartGold, otro juego):** la app avisa "Sin tabla de direcciones para XXXX" y sigue funcionando con el equipo encontrado automáticamente. → test en Task 5 (`loadAddressTable` devuelve `null`).
4. **Cerrar la ventana a mitad de partida:** la memoria de guardado se escribe antes de descargar el núcleo. → test en Task 6 (`SaveFile.flush` al cerrar) y verificación manual en Task 7.
5. **Audio que se adelanta o se atrasa respecto al vídeo:** el búfer no crece sin límite (descarta lo más antiguo) y, si se vacía, suena silencio, no ruido. → test en Task 6 (`AudioRing`).

---

### Task 1: Esqueleto del proyecto y lectura de RAM con cadenas de punteros

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `LICENSE` (texto GPLv3), `README.md`, `scripts/setup.mjs`
- Create: `src/game/ram.ts`
- Test: `test/game/ram.test.ts`

**Interfaces:**
- Produces: `RAM_BASE = 0x02000000`; `class Ram { constructor(bytes: Uint8Array); u8(addr: number): number | null; u16(addr): number | null; u32(addr): number | null; bytes(addr: number, len: number): Uint8Array | null; contains(addr: number, len?: number): boolean }` (lecturas little-endian; `null` si la dirección cae fuera); `resolveChain(ram: Ram, base: number, offsets: number[]): number | null`.

- [ ] **Step 1: Inicializar el repositorio**

`git init` en `C:\Users\saeni\proyectos\ss-link`, `.gitignore` según Global Constraints, `package.json` con scripts `build` (`tsc && node scripts/copy-static.mjs`), `start` (`npm run build && electron .`), `test` (`vitest run`), `setup` (`node scripts/setup.mjs`) y `"main": "dist/main/main.js"`. Dependencias: `koffi@^3.4.1`; desarrollo: `electron@^45`, `typescript@^5`, `vitest@^5`, `jsdom`, `@types/node`. `tsconfig`: `module: commonjs`, `target: es2022`, `outDir: dist`, `rootDir: src`, `strict: true`.

- [ ] **Step 2: Escribir `scripts/setup.mjs`**

Descarga el zip de la URL de Global Constraints y extrae `melondsds_libretro.dll` a `cores/` (con `tar -xf`, que viene con Windows 11). Si el archivo ya existe, no hace nada y lo dice.

- [ ] **Step 3: Ejecutar setup e instalar**

Run: `npm install && npm run setup`
Expected: existe `cores/melondsds_libretro.dll`.

- [ ] **Step 4: Escribir los tests que fallan**

```ts
// test/game/ram.test.ts
const buf = new Uint8Array(0x100);
const ram = new Ram(buf);
// u32 little-endian en 0x02000010 = 0x02000040; u16 en 0x02000044 = 0x1234
test('lee little-endian', () => { expect(ram.u16(0x02000044)).toBe(0x1234); expect(ram.u32(0x02000010)).toBe(0x02000040); });
test('fuera de rango devuelve null', () => { expect(ram.u32(0x01FFFFFF)).toBeNull(); expect(ram.u32(0x020000FE)).toBeNull(); });
test('cadena vacía = dirección fija', () => { expect(resolveChain(ram, 0x02000044, [])).toBe(0x02000044); });
test('sigue punteros', () => { expect(resolveChain(ram, 0x02000010, [4])).toBe(0x02000044); });
test('puntero nulo o fuera de la RAM devuelve null', () => { /* u32 en base = 0 */ expect(resolveChain(ram, 0x02000020, [4])).toBeNull(); /* u32 en base = 0x08000000 */ expect(resolveChain(ram, 0x02000030, [0])).toBeNull(); });
```

- [ ] **Step 5: Ejecutar y ver que fallan**

Run: `npx vitest run test/game/ram.test.ts`
Expected: FAIL, `Ram` no existe.

- [ ] **Step 6: Implementar `src/game/ram.ts`**

`resolveChain`: `a = base`; para cada `off`: `p = ram.u32(a)`; si `p` es `null` o `!ram.contains(p)` → `null`; `a = p + off`. Al final devuelve `a` si `ram.contains(a)`, si no `null`.

- [ ] **Step 7: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 8: Commit** (incluye `docs/`)

```bash
git add -A && git commit -m "chore: esqueleto del proyecto y lectura de RAM con cadenas de punteros"
```

---

### Task 2: Pokémon PK4 (descifrado), texto de Gen 4 y nombres de especies

**Files:**
- Create: `src/game/pk4.ts`, `src/game/text4.ts`, `src/game/species.ts`, `scripts/gen-species.mjs`, `data/species-es.json`
- Test: `test/game/pk4.test.ts`, `test/game/text4.test.ts`, `test/game/species.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `PK4_PARTY_SIZE = 236`
  - `interface PartyMon { pid: number; species: number; nickname: string; level: number; hp: number; maxHp: number }`
  - `decodePartyPk4(raw: Uint8Array): PartyMon | null` (`raw` de 236 bytes cifrados; `null` si la suma no cuadra, la especie no está en 1–493 o `maxHp` es 0)
  - `encodePartyPk4(mon: { pid: number; species: number; nickname: string; level: number; hp: number; maxHp: number }): Uint8Array` (solo para tests y futuras fases)
  - `decodeText4(units: Uint16Array): string`, `encodeText4(s: string): Uint16Array`
  - `speciesName(id: number): string` (devuelve `#id` si no existe)

Formato PK4 (equipo, 236 bytes): `0x00` PID (u32), `0x06` suma de comprobación (u16), `0x08–0x87` cuatro bloques de 32 bytes cifrados, `0x88–0xEB` datos de combate cifrados. Al descifrar los bloques: semilla = suma; para cada u16, `seed = (seed * 0x41C64E6D + 0x6073) >>> 0` y se hace XOR con `seed >>> 16`. Los datos de combate igual, con semilla = PID. Orden de bloques: `shift = ((pid & 0x3E000) >>> 13) % 24`, indexando esta lista, que da el orden en que aparecen guardados:

```
ABCD ABDC ACBD ACDB ADBC ADCB BACD BADC BCAD BCDA BDAC BDCA
CABD CADB CBAD CBDA CDAB CDBA DABC DACB DBAC DBCA DCAB DCBA
```

La suma es la suma de los 64 u16 de `0x08–0x87` ya descifrados y ordenados, `& 0xFFFF`. Ya en orden ABCD: especie u16 en `0x08` (bloque A, +0); mote 11 u16 en `0x48` (bloque C, +0) terminado en `0xFFFF`. Datos de combate: nivel u8 en `0x8C`, PS actuales u16 en `0x8E`, PS máximos u16 en `0x90`.

Tabla de caracteres: portar la de Gen 4 de PKHeX (convertidor de texto de Gen 4 en `PKHeX.Core`, GPLv3, compatible) a `text4.ts`, con todas las letras acentuadas del español.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// text4
expect(decodeText4(Uint16Array.of(0x012B, 0x0145, 0x0121, 0x01DE, 0xFFFF, 0x012B))).toBe('Aa0 ');
expect(decodeText4(encodeText4('Ñandú'))).toBe('Ñandú');
// species
expect(speciesName(1)).toBe('Bulbasaur'); expect(speciesName(152)).toBe('Chikorita'); expect(speciesName(493)).toBe('Arceus'); expect(speciesName(999)).toBe('#999');
// pk4 (ida y vuelta con varios PID para cubrir varios órdenes de bloque)
for (const pid of [0, 0x2000, 0x5E000, 0xDEADBEEF]) {
  const raw = encodePartyPk4({ pid, species: 155, nickname: 'Cyndaquil', level: 5, hp: 18, maxHp: 20 });
  expect(raw.length).toBe(236);
  expect(decodePartyPk4(raw)).toEqual({ pid, species: 155, nickname: 'Cyndaquil', level: 5, hp: 18, maxHp: 20 });
}
// suma incorrecta → null
const bad = encodePartyPk4({ pid: 1, species: 155, nickname: 'X', level: 5, hp: 1, maxHp: 1 }); bad[0x10] ^= 0xFF;
expect(decodePartyPk4(bad)).toBeNull();
// todo ceros (ranura vacía) → null
expect(decodePartyPk4(new Uint8Array(236))).toBeNull();
```

- [ ] **Step 2: Ejecutar y ver que fallan**

Run: `npx vitest run test/game`
Expected: FAIL, módulos no existen.

- [ ] **Step 3: Generar `data/species-es.json`**

`scripts/gen-species.mjs` descarga `https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/pokemon_species_names.csv`, filtra `local_language_id == 7` (español) e ids 1–493, y escribe un array de 494 cadenas (índice 0 = `""`). Ejecutar `node scripts/gen-species.mjs`; el JSON se versiona.

- [ ] **Step 4: Implementar `text4.ts`, `species.ts` y `pk4.ts`**

- [ ] **Step 5: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: descifrado PK4, texto Gen 4 y nombres de especies"
```

---

### Task 3: Búsqueda automática del equipo en la RAM

**Files:**
- Create: `src/game/party.ts`
- Test: `test/game/party.test.ts`

**Interfaces:**
- Consumes: `Ram`, `RAM_BASE` (Task 1); `decodePartyPk4`, `encodePartyPk4`, `PK4_PARTY_SIZE`, `PartyMon` (Task 2).
- Produces: `readParty(ram: Ram, addr: number): PartyMon[] | null` (lee la estructura `Party` en `addr`: u32 capacidad = 6, u32 cantidad 1–6, y luego 6 × 236 bytes; `null` si la cabecera no cuadra; omite los Pokémon que no se descifran); `findParties(ram: Ram): number[]` (direcciones, alineadas a 4, donde `readParty` devuelve al menos un Pokémon y la cantidad coincide con los descifrados).

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// RAM falsa de 64 KiB con un equipo de 2 en 0x02001000 (capacidad 6, cantidad 2)
expect(findParties(ram)).toEqual([0x02001000]);
expect(readParty(ram, 0x02001000)!.map(m => m.species)).toEqual([155, 16]);
// segundo Pokémon corrompido → readParty devuelve 1 y findParties NO lo propone (cantidad 2 ≠ 1 válido)
// cabecera falsa (6, 2) sin Pokémon válidos detrás → no aparece en findParties
// RAM toda a cero → []
```

- [ ] **Step 2: Ejecutar y ver que fallan**

Run: `npx vitest run test/game/party.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/game/party.ts`**

Recorrido de 4 en 4 bytes; descifra solo donde la cabecera cuadra, para que una pasada sobre 4 MiB tarde menos de 200 ms.

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: búsqueda automática del equipo en RAM"
```

---

### Task 4: Lógica del explorador de memoria

**Files:**
- Create: `src/game/scanner.ts`
- Test: `test/game/scanner.test.ts`

**Interfaces:**
- Consumes: `Ram`, `RAM_BASE` (Task 1).
- Produces:
  - `type Width = 8 | 16 | 32`
  - `type Filter = { kind: 'eq'; value: number } | { kind: 'changed' } | { kind: 'unchanged' } | { kind: 'increased'; by?: number } | { kind: 'decreased'; by?: number }`
  - `class Scanner { constructor(width: Width); start(ram: Ram): void; apply(ram: Ram, f: Filter): number; candidates(limit?: number): { addr: number; value: number; previous: number }[]; count: number }`. `start` toma la primera instantánea con todos los candidatos alineados al ancho; `apply` compara con la instantánea anterior, deja los que pasan, guarda la nueva y devuelve cuántos quedan.
  - `findPointersTo(ram: Ram, target: number, maxDistance: number): { addr: number; offset: number }[]` (palabras u32 alineadas cuyo valor `v` cumple `0 <= target - v <= maxDistance`; `offset = target - v`).

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// RAM de 256 bytes; Scanner(16).start(); se escribe 5 en 0x02000010 y 9 en 0x02000020
s.apply(ram, { kind: 'changed' }) // → 2
s.apply(ram2 /* 0x02000010 pasa a 6 */, { kind: 'increased', by: 1 }) // → 1; candidates()[0] = { addr: 0x02000010, value: 6, previous: 5 }
s.apply(ram3, { kind: 'eq', value: 6 }) // → 1
s.apply(ram3, { kind: 'unchanged' }) // → 1
// decreased sin 'by' acepta cualquier bajada; con 'by' solo esa cantidad
// findPointersTo: u32 0x02000080 en 0x02000004 → findPointersTo(ram, 0x02000090, 0x40) = [{ addr: 0x02000004, offset: 0x10 }]; con maxDistance 0x08 → []
```

- [ ] **Step 2: Ejecutar y ver que fallan**

Run: `npx vitest run test/game/scanner.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `src/game/scanner.ts`**

Candidatos como `Uint32Array` de desplazamientos más un `Uint8Array` o `Uint16Array` o `Uint32Array` de valores previos (no objetos: 4 MiB / 2 = 2 M candidatos en 16 bits).

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: lógica del explorador de memoria"
```

---

### Task 5: Tabla de direcciones por ROM y lector del estado del juego

**Files:**
- Create: `src/game/addresses.ts`, `src/game/state.ts`, `data/roms/IPGS.json`
- Test: `test/game/state.test.ts`

**Interfaces:**
- Consumes: `Ram`, `resolveChain` (Task 1); `PartyMon` (Task 2); `readParty`, `findParties` (Task 3).
- Produces:
  - `interface FieldRef { base: number; offsets: number[]; type: 'u8' | 'u16' | 'u32' }`
  - `interface AddressTable { game: string; notes?: string; fields: { mapId?: FieldRef; x?: FieldRef; y?: FieldRef; party?: { base: number; offsets: number[] } } }`. En el JSON los números van como texto hexadecimal (`"0x0211186C"`) o decimales.
  - `parseAddressTable(json: unknown): AddressTable` (lanza un error claro si el formato es inválido)
  - `loadAddressTable(dataDir: string, gameCode: string): AddressTable | null` (`null` si no existe `<dataDir>/roms/<gameCode>.json`)
  - `gameCodeFromRom(rom: Uint8Array): string` (bytes `0x0C–0x0F` como ASCII)
  - `interface GameState { mapId: number | null; x: number | null; y: number | null; party: PartyMon[]; partySource: 'table' | 'auto' | 'none' }`
  - `class GameStateReader { constructor(table: AddressTable | null); read(ram: Ram): GameState }`. Si la tabla no tiene `party` o falla, usa `findParties` y guarda la dirección encontrada; repite la búsqueda automática como mucho una vez cada 2 s mientras no encuentre nada.

`data/roms/IPGS.json` se crea con `{ "game": "IPGS", "notes": "Rellenar con el explorador (Task 9)", "fields": {} }`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
expect(gameCodeFromRom(romConCabecera('IPGS'))).toBe('IPGS');
expect(loadAddressTable(tmpDir, 'XXXX')).toBeNull();
expect(parseAddressTable({ game: 'IPGS', fields: { x: { base: '0x02000010', offsets: ['0x4'], type: 'u16' } } }).fields.x).toEqual({ base: 0x02000010, offsets: [4], type: 'u16' });
expect(() => parseAddressTable({ game: 'IPGS', fields: { x: { base: 'hola' } } })).toThrow(/x/);
// RAM vacía, tabla con mapId/x/y → todo null, party [], partySource 'none', sin excepciones
// RAM con x/y vía puntero y equipo en una dirección sin tabla → x/y correctos, partySource 'auto'
// tabla con party correcta → partySource 'table'
```

- [ ] **Step 2: Ejecutar y ver que fallan**

Run: `npx vitest run test/game/state.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `addresses.ts` y `state.ts`**

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: tabla de direcciones por ROM y lector del estado del juego"
```

---

### Task 6: Anfitrión libretro, partidas guardadas y búfer de audio

**Files:**
- Create: `src/core/libretro-types.ts`, `src/core/libretro.ts`, `src/core/savefile.ts`, `src/core/audio-ring.ts`
- Test: `test/core/savefile.test.ts`, `test/core/audio-ring.test.ts`, `test/core/libretro.smoke.test.ts`

**Interfaces:**
- Consumes: nada de tareas anteriores.
- Produces:
  - `interface CoreCallbacks { video(rgba: Uint8ClampedArray, width: number, height: number): void; audio(samples: Int16Array /* estéreo intercalado */): void; input(port: number, device: number, index: number, id: number): number }`
  - `class LibretroCore { constructor(dllPath: string, dirs: { system: string; save: string }, cb: CoreCallbacks); systemInfo(): { name: string; version: string; needFullpath: boolean }; loadGame(romPath: string): { fps: number; sampleRate: number; width: number; height: number }; runFrame(): void; memory(id: 0 | 2): Uint8Array | null /* 0 = SAVE_RAM, 2 = SYSTEM_RAM; vista sin copia con koffi.view */; unload(): void }`
  - Constantes en `libretro-types.ts`: `DEVICE_JOYPAD = 1`, `DEVICE_POINTER = 6`; botones `B 0, Y 1, SELECT 2, START 3, UP 4, DOWN 5, LEFT 6, RIGHT 7, A 8, X 9, L 10, R 11`; puntero `X 0, Y 1, PRESSED 2`.
  - `class SaveFile { constructor(path: string); restoreInto(mem: Uint8Array): boolean; flushIfChanged(mem: Uint8Array): boolean; flush(mem: Uint8Array): void }` (escritura atómica: escribe `.tmp` y renombra)
  - `class AudioRing { constructor(capacityFrames: number); push(stereo: Int16Array): void; pull(left: Float32Array, right: Float32Array): void; get size(): number }` (si se llena, descarta lo más antiguo; si se vacía, rellena con 0)

Entorno libretro (`cmd & 0xFFFF`): `1` GET_CAN_DUPE → true; `9` GET_SYSTEM_DIRECTORY → `dirs.system`; `31` GET_SAVE_DIRECTORY → `dirs.save`; `10` SET_PIXEL_FORMAT → acepta 1 (XRGB8888) y 2 (RGB565); `14` SET_HW_RENDER → false; cualquier otro → false. Los callbacks de koffi se registran una vez y se guardan en el objeto, para que el recolector de basura no los libere. En el vídeo, `data` nulo significa repetir el fotograma anterior; convertir a RGBA respetando `pitch`.

- [ ] **Step 1: Escribir los tests que fallan**

```ts
// AudioRing
const r = new AudioRing(4); r.push(Int16Array.of(1,2, 3,4, 5,6, 7,8, 9,10)); expect(r.size).toBe(4); // descartó el primer frame
const L = new Float32Array(6), R = new Float32Array(6); r.pull(L, R);
expect(Array.from(L.slice(4))).toEqual([0, 0]); expect(L[0]).toBeCloseTo(3 / 32768);
// SaveFile (carpeta temporal)
const s = new SaveFile(join(tmp, 'a.sav')); const mem = new Uint8Array(8);
expect(s.restoreInto(mem)).toBe(false);
mem[0] = 7; expect(s.flushIfChanged(mem)).toBe(true); expect(s.flushIfChanged(mem)).toBe(false);
const mem2 = new Uint8Array(8); expect(new SaveFile(join(tmp, 'a.sav')).restoreInto(mem2)).toBe(true); expect(mem2[0]).toBe(7);
// libretro smoke (se salta si no existe cores/melondsds_libretro.dll)
expect(new LibretroCore(dll, dirs, noopCb).systemInfo().name).toMatch(/melonDS/i);
```

- [ ] **Step 2: Ejecutar y ver que fallan**

Run: `npx vitest run test/core`
Expected: FAIL.

- [ ] **Step 3: Implementar `audio-ring.ts`, `savefile.ts`, `libretro-types.ts` y `libretro.ts`**

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS, incluido el smoke test con la DLL real.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: anfitrión libretro con koffi, partidas guardadas y búfer de audio"
```

---

### Task 7: Ventana, bucle de emulación, imagen, sonido y controles

**Files:**
- Create: `src/main/main.ts`, `src/renderer/index.html`, `src/renderer/style.css`, `src/renderer/app.ts`, `src/renderer/loop.ts`, `src/renderer/video.ts`, `src/renderer/audio.ts`, `src/renderer/input.ts`, `scripts/copy-static.mjs`
- Modify: `README.md` (cómo arrancar, teclas y que, si el núcleo falla sin BIOS, se pueden copiar `bios7.bin`, `bios9.bin` y `firmware.bin` propios a `<userData>/system`)
- Test: `test/renderer/input.test.ts`

**Interfaces:**
- Consumes: `LibretroCore`, `CoreCallbacks`, `SaveFile`, `AudioRing` y las constantes (Task 6).
- Produces:
  - IPC `'pick-rom'` → `string | null` (main: `dialog.showOpenDialog` con filtro `.nds`; recuerda la última ruta en `<userData>/config.json`)
  - `class Input { constructor(target: HTMLElement, canvas: HTMLCanvasElement); state(port: number, device: number, index: number, id: number): number }`
  - `DEFAULT_KEYS: Record<string, number>`: `ArrowUp/Down/Left/Right` → UP/DOWN/LEFT/RIGHT, `KeyX` → A, `KeyZ` → B, `KeyS` → X, `KeyA` → Y, `KeyQ` → L, `KeyW` → R, `Enter` → START, `ShiftRight` → SELECT
  - `class Emulator { start(romPath: string): Promise<void>; stop(): void; ram(): Uint8Array | null; romBytes(): Uint8Array | null; onFrame(cb: () => void): void }` (en `app.ts`/`loop.ts`)

Ventana: `webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false }`, carga `dist/renderer/index.html`. El núcleo se crea en la ventana con `system = <userData>/system`, `save = <userData>/saves`. Bucle con `requestAnimationFrame` y acumulador de tiempo al `fps` del núcleo; como mucho 3 fotogramas de recuperación por vuelta. Audio: `new AudioContext({ sampleRate })` del núcleo y `ScriptProcessorNode` de 2048 frames que tira de un `AudioRing(16384)`. Ratón sobre el canvas → puntero libretro en el rango `-0x7FFF..0x7FFF` respecto al tamaño del fotograma completo; `PRESSED` mientras el botón está pulsado. Guardado: `SaveFile(<userData>/saves/<nombre de la ROM>.sav)` sobre `memory(0)`, restaurado justo tras `loadGame` si `memory(0)` existe, `flushIfChanged` cada 300 fotogramas y `flush` en `beforeunload` antes de `unload()`.

- [ ] **Step 1: Escribir el test que falla**

```ts
// input: jsdom (vitest environment 'jsdom' solo en este archivo)
dispatch keydown KeyX → state(0, DEVICE_JOYPAD, 0, A) === 1; keyup → 0
// canvas 256x384 en la página: mousedown en (128, 288) → PRESSED 1, X ≈ 0, Y ≈ 0x3FFF (±2 %)
// mouseup → PRESSED 0
```

- [ ] **Step 2: Ejecutar y ver que falla**

Run: `npx vitest run test/renderer/input.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `input.ts` y el resto de archivos de la tarea**

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Verificación manual con la ROM**

Run: `npm start` → "Cargar ROM" → elegir la ROM española de SoulSilver.
Expected: las dos pantallas a ~60 fps, con sonido limpio, controles por teclado y táctil con el ratón. Guardar en el juego, cerrar la ventana, volver a abrir y cargar: "Continuar" muestra la partida.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: ventana con emulación, imagen, sonido, controles y guardado"
```

---

### Task 8: Panel de estado y explorador de memoria en la interfaz

**Files:**
- Create: `src/renderer/panel.ts`, `src/renderer/explorer.ts`
- Modify: `src/renderer/index.html`, `src/renderer/style.css`, `src/renderer/app.ts`
- Test: `test/renderer/panel.test.ts`

**Interfaces:**
- Consumes: `Ram` (Task 1), `speciesName` (Task 2), `GameStateReader`, `GameState`, `loadAddressTable`, `gameCodeFromRom` (Task 5), `Scanner`, `findPointersTo` (Task 4), `Emulator.ram()`, `Emulator.romBytes()`, `Emulator.onFrame` (Task 7).
- Produces: `renderPanel(el: HTMLElement, s: GameState, gameCode: string, hasTable: boolean): void`; `class Explorer { constructor(el: HTMLElement, getRam: () => Ram | null) }`.

Panel (refresco cada 6 fotogramas): código del juego; aviso "Sin tabla de direcciones para XXXX" si `loadAddressTable` da `null`; "Mapa", "X", "Y" (o "—"); equipo como lista "Mote (Especie) Nv. N — PS a/b", con la etiqueta "equipo encontrado automáticamente" si `partySource === 'auto'`. Explorador: selector de ancho (8/16/32), botones "Nueva búsqueda", "Igual a [valor]", "Ha cambiado", "No ha cambiado", "Ha subido [en]", "Ha bajado [en]"; contador de candidatos; lista de los 50 primeros con dirección en hexadecimal, valor y valor previo, refrescados en directo; botón "Buscar punteros" por candidato (distancia máxima `0x1000`) que lista `dirección del puntero + desplazamiento`; botón "Copiar como JSON" que copia un `FieldRef` listo para pegar en `data/roms/IPGS.json`.

- [ ] **Step 1: Escribir el test que falla**

```ts
// jsdom
renderPanel(el, { mapId: null, x: null, y: null, party: [], partySource: 'none' }, 'IPGS', false)
// → el.textContent contiene 'Sin tabla de direcciones para IPGS' y '—'
renderPanel(el, { mapId: 41, x: 12, y: 7, party: [{ pid: 1, species: 155, nickname: 'Fuego', level: 5, hp: 18, maxHp: 20 }], partySource: 'auto' }, 'IPGS', true)
// → contiene 'Fuego (Cyndaquil) Nv. 5', 'PS 18/20', 'equipo encontrado automáticamente', y no contiene 'Sin tabla'
```

- [ ] **Step 2: Ejecutar y ver que falla**

Run: `npx vitest run test/renderer/panel.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar `panel.ts`, `explorer.ts` y la integración en `app.ts`**

- [ ] **Step 4: Ejecutar los tests**

Run: `npm test`
Expected: PASS.

- [ ] **Step 5: Verificación manual**

Run: `npm start`, cargar la partida.
Expected: el equipo aparece solo con la etiqueta "automáticamente" y los PS cambian al recibir daño. En el explorador, andar a la derecha un paso y filtrar "Ha subido en 1" reduce los candidatos.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: panel de estado y explorador de memoria"
```

---

### Task 9: Encontrar y guardar las direcciones de la ROM española (sesión con el usuario)

**Files:**
- Modify: `data/roms/IPGS.json`, `README.md` (sección "Cómo encontrar direcciones")

**Interfaces:**
- Consumes: la app de Task 8.
- Produces: `data/roms/IPGS.json` con `mapId`, `x`, `y` y `party` como cadenas de punteros estables.

Esta tarea necesita al usuario jugando; quien implemente guía y anota.

- [ ] **Step 1: Coordenadas X e Y**

Nueva búsqueda de 16 bits; dar pasos a la derecha y filtrar "Ha subido en 1"; luego a la izquierda y "Ha bajado en 1"; quedarse quieto y "No ha cambiado"; repetir hasta 1–5 candidatos. Lo mismo arriba y abajo para Y. Guía de qué estructura buscar: el objeto del jugador en el mundo (`sFieldSystem` → jugador → posición) de `pret/pokeheartgold`.

- [ ] **Step 2: Mapa**

Entrar y salir de un edificio con "Ha cambiado" / "No ha cambiado" / "Igual a [valor anterior]" al volver.

- [ ] **Step 3: Hacerlas estables**

Para cada dirección: "Buscar punteros", elegir uno situado en zona estática (direcciones bajas, que no cambian al reiniciar) y, si hace falta, repetir sobre el puntero hasta tener una cadena. Probar cerrando la app, reabriendo y cargando la partida.

- [ ] **Step 4: Equipo**

Con el equipo encontrado automáticamente, "Buscar punteros" a su dirección y guardar la cadena en `party`.

- [ ] **Step 5: Verificación**

Run: `npm start` dos veces seguidas, cargando la partida cada vez.
Expected: el panel ya no muestra "Sin tabla"; mapa, X e Y cambian al andar y al entrar en edificios; el equipo aparece sin la etiqueta "automáticamente".

- [ ] **Step 6: Commit**

```bash
git add data/roms/IPGS.json README.md && git commit -m "data: direcciones de SoulSilver España (IPGS)"
```
