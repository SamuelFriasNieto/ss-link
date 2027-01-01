// Lo que ya está en el código pero aún no se publica. `false`: solo en desarrollo; `true`: también en la versión publicada.
// Se decide al compilar (ADR 0016). Cuando algo se publica y se queda, se quita de aquí.

/** Null en desarrollo. Lo pone build.mjs al compilar; en los tests y en `tools/`, que no pasan por él, no existe. */
declare const __PRODUCT__: object | null | undefined;

export const FLAGS = {
  /** Pokémon Esmeralda y su consola, la Game Boy Advance. Al encenderlo, quita los avisos del README, `docs/games*.md` y `docs/playing*.md`, y ponla en la portada de `apps/site`. */
  gen3: false,
  /** Pokémon Rubí Omega y Zafiro Alfa, del mismo motor que X e Y (#619). Al encenderlo, quita los avisos de `docs/games*.md`, y ponlos en el README, `docs/playing*.md` y la portada de `apps/site`. */
  oras: false,
};

export type Flags = Record<keyof typeof FLAGS, boolean>;

const allOn = Object.fromEntries(Object.keys(FLAGS).map((flag) => [flag, true])) as Flags;

export const flagsFor = ({ release }: { release: boolean }): Flags => (release ? FLAGS : allOn);

export const flags: Flags = flagsFor({ release: typeof __PRODUCT__ !== 'undefined' && __PRODUCT__ !== null });
