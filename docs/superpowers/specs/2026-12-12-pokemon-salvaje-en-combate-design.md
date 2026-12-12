# Pokémon salvaje en combate: IVs, naturaleza, stats y habilidad

Fecha: 2026-12-12 · Estado: aprobado (fase 1)

## Objetivo

Cuando aparece un Pokémon salvaje, ver su tarjeta: naturaleza, estadísticas, IVs, EVs y **habilidad**. Hoy para HeartGold/SoulSilver, pero con un contrato que sirva a otros juegos de la familia Pokémon (Platino, Gen 5…) y que admita más adelante los rivales de entrenador y los combates dobles.

## Fases

- **Fase 1 (este diseño):** rivales salvajes en combate individual.
- **Fase 2 (después, con una partida guardada delante de un entrenador):** tipo de combate (`kind: 'wild' | 'trainer'`), qué Pokémon del entrenador está en el campo y una casilla *"Mostrar también los de entrenadores"* (desactivada por defecto). Amplía la capacidad: lleva su propio ADR.

## Lo que se sabe de la memoria (investigación del 2026-12-12)

Con `tools/headless` y una copia del `.sav` de HeartGold EU (Rev 10), en 5 sesiones distintas:

- **Habilidad:** byte `0x15` del PK4 (bloque A, `+0x0D`). Comprobado: Chikorita → 65 (Espesura), Hoothoot → 51 (Vista Lince).
- **Estructura del combate:** el puntero fijo `0x021D1110` (HG EU) apunta, durante un combate, a una estructura con cuatro punteros a **equipos de combate** en `+0x68` (jugador), `+0x6C` (rival), `+0x70` y `+0x74` (los otros dos de un combate doble; vacíos en uno individual).
- **Equipo de combate:** cabecera de 8 bytes (`u32` capacidad = 6, `u32` número de Pokémon) y después los PK4 de 236 bytes (formato del equipo, cifrados). Es la copia viva: pierde PS turno a turno.
- **Fuera de combate** el mismo puntero señala otra cosa: en `+0x6C` hay un `1`, no un puntero. Sin combate, la lectura no pasa las comprobaciones.
- **Al huir** desaparecen las copias del combate, pero **queda en la RAM una copia suelta y vieja del salvaje**. Buscar "cualquier PK4 válido que no sea mío" enseñaría el salvaje anterior: el respaldo nunca puede basarse en copias sueltas.
- **SoulSilver ES:** en `0x021D1150` (`+0x40` respecto a HG EU) hay un puntero con la misma huella fuera de combate (`+0x6C = 1`, `+0x74 ≈ 0x020FC5xx`). Casi seguro que es la misma raíz, **pendiente de confirmar** en un combate real.

## Diseño

### 1. Familia `pokemon` (contrato, ADR 0023)

```ts
export interface BattleReader {
  /** Sin combate: Unavailable('No hay combate'). `opponents`: los rivales en el campo (1 en individual, 2 en doble). */
  read(): { opponents: PartyMon[]; source: 'engine' | 'scan' } | Unavailable;
}
export const BATTLE = defineKey<BattleReader>('pokemon.battle');
```

- Sin respaldo genérico de familia: dónde está el combate depende de la estructura de cada motor. Un juego sin motor que la sepa no ofrece `BATTLE`.
- `PartyMon.ability: number` (byte `0x15`). `abilityName(id)`: nombre en español, con `data/abilities-es.json` generado desde PokeAPI con `scripts/gen-abilities.mjs` (como `species-es.json`). Fuera de rango, `null`.
- Un equipo de combate tiene la misma forma que el del jugador: se lee con el `readParty` que ya existe, exigiendo que se descifren los n Pokémon.
- Interfaz: `MonCard` gana `ability?: number` (solo local: `WireMonDetails` y el formato de red no cambian). `MonSummary` muestra "Habilidad: <nombre>" si viene.

### 2. Motor HG/SS

- Dato de versión: `"battlePointer"` (opcional) en `versions/*.json`: HG EU `0x021D1110`. SS ES no lo lleva hasta confirmarlo en un combate real (probablemente `0x021D1150`): mientras, usa la búsqueda. Es lo único que cambia entre versiones.
- Constantes del motor (código del juego, iguales en todas las versiones de HG/SS): desplazamientos `+0x68` (jugador) y `+0x6C` (rival). Los de `+0x70` y `+0x74` se dejan documentados para la fase 2. Solo están comprobados en HG EU: si al confirmar SS ES salen otros, pasan a datos de versión.
- `battleReader(ctx, layout, party)`:
  1. Sin memoria → no disponible.
  2. Con `battlePointer`: `root = [battlePointer]`. Valen el combate y sus rivales si `[root+0x68]` y `[root+0x6C]` son equipos de combate válidos y el del jugador contiene algún PID del equipo actual (`PARTY`). Si no, `No hay combate`. `source: 'engine'`.
  3. Sin `battlePointer` (versión sin datos): respaldo `source: 'scan'`. Busca en la RAM una estructura cuyos `+0x68` y `+0x6C` apunten a equipos de combate válidos, con tu equipo en el primero. La dirección de la estructura se recuerda mientras siga valiendo, y la búsqueda no se repite más de una vez por intervalo (como `RETRY_MS` en `save-block.ts`): sin combate no se recorre la RAM cada 6 fotogramas. Nunca vale una copia suelta de un PK4.
  4. `opponents`: en la fase 1, el equipo rival **solo si tiene exactamente un Pokémon** (todos los combates contra salvajes). Con más, `No hay un salvaje en combate` (los entrenadores llegan en la fase 2). Un entrenador con un solo Pokémon también se verá: es inofensivo y temporal.
- Cada lectura pasa la comprobación de cordura: nunca se enseñan datos basura con apariencia de buenos.
- Versión nueva `versions/heart-gold-en.json` (HeartGold Europa Rev 10): huella, código, idioma, puntero al bloque de partida, desplazamientos y `battlePointer`, siguiendo `/nuevo-juego`.

### 3. Funcionalidad `features/encounter-panel` (paquete nuevo)

- `src/logic`: cada 6 fotogramas lee `BATTLE` y envía `EncounterMsg` por su canal: `{ opponents: PartyMon[] } | { reason: string }` (`PartyMon` ya lleva mote, nivel y todo lo de `MonCard`, como en el panel de estado). Sin `BATTLE` en la sesión, envía el motivo. Nunca DOM ni React.
- `src/ui`: `EncounterPanel`. Sin combate no muestra nada. En combate, título con el nombre y el nivel, y `MonSummary` abierto de cada rival con naturaleza, stats, IVs, EVs y habilidad. Usa la misma elección de estrellas o barras que las demás listas (`CHART_STORAGE_KEY`). Todo el texto va como texto, sin `style={…}` (CSP).
- Se registra en `apps/desktop` como las otras funcionalidades. Es solo local: no viaja por la sala.

### 4. Pruebas (TDD)

- Familia: la habilidad del PK4, `abilityName` y la línea de habilidad de `MonSummary`.
- Motor, con memoria sintética: en combate con un salvaje; fuera de combate (`+0x6C = 1`); punteros basura; un equipo rival de 2 o más (fase 1: no disponible); respaldo con la copia vieja suelta en la RAM, que la ignora; datos de versión con `battlePointer`.
- Funcionalidad: la lógica (motivo y rivales) y la interfaz (oculta sin combate, tarjeta con la habilidad).
- Manual: la app con HeartGold EU en un combate contra un salvaje, y huir (el panel desaparece).

## Fuera de alcance

- Rivales de entrenador, combates dobles y casilla (fase 2).
- Enviar la habilidad o el rival por la sala.
- Juegos que no sean HG/SS.
