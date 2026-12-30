// Los objetos que dan los personajes de X e Y (ADR 0067). El juego no tiene una lista: salen del guion de cada mapa, y también la
// marca con la que se acuerda de haberlo dado.
import { archives, mapItems } from '../game';
import { type Call, NATIVE, openScript, scriptRoutes, type ScriptFunction } from '../script';

export interface Gift {
  item: number;
  count: number;
  flag: number;
  /** Los guiones del mapa que lo dan; ninguno si no se sabe. */
  scripts: number[];
}

const { flags } = mapItems;
const daily = (flag: number) => flag >= flags.daily.from && flag < flags.daily.to;
const flagOf = ({ native, args: [flag] }: Call, asked: number) => (native === asked && typeof flag === 'number' && flag > 0 ? flag : null);

/** La marca de un regalo: la primera que se pone después; si no hay, la última de antes. Null si no se sabe cuál es, o si vuelve a darse otro día. */
function flagAround(at: number, { calls }: ScriptFunction, useless: (flag: number) => boolean): number | null {
  const set = calls.flatMap((c) => {
    const flag = flagOf(c, NATIVE.setFlag);
    return flag === null ? [] : [{ at: c.at, flag }];
  });
  for (const { flag } of set.filter((s) => s.at > at)) {
    if (daily(flag)) return null;
    if (!useless(flag)) return flag;
  }
  return set.filter((s) => s.at < at && !useless(s.flag)).at(-1)?.flag ?? null;
}

/**
 * Los regalos del guion de un mapa, o null si no es un guion. `hides`: las marcas que esconden a algún personaje, que el juego
 * también pone por otras cosas. Los que no se sabe si ya se tienen no salen.
 */
export function giftsIn(file: Uint8Array, hides: ReadonlySet<number>, game: number): Gift[] | null {
  const script = openScript(file, game);
  if (!script) return null;
  const { functions } = script;
  const cleared = new Set(functions.flatMap((f) => f.calls.flatMap((c) => flagOf(c, NATIVE.clearFlag) ?? [])));
  const useless = (flag: number) => flag < flags.temporary || flag >= flags.count || daily(flag) || cleared.has(flag) || hides.has(flag);
  /** Las funciones que dan lo que se les dice y, si además lo apuntan ellas, cuál de sus datos es la marca. */
  const givers = new Map(
    functions.flatMap((f) => {
      if (!f.calls.some((c) => c.native === NATIVE.giveItem)) return [];
      const own = f.calls.flatMap(({ native, args: [flag] }) => (native === NATIVE.setFlag && typeof flag === 'object' ? flag.param : []))[0];
      return [[f.start, own] as const];
    }),
  );
  const routes = [...scriptRoutes(script)];
  return functions.flatMap((f) =>
    f.calls.flatMap(({ at, target, args }): Gift[] => {
      const [item, count] = args;
      if (target === undefined || !givers.has(target) || typeof item !== 'number' || item < 1 || item >= archives.texts.item.count) return [];
      const own = givers.get(target);
      const given = own === undefined ? undefined : args[own];
      const flag =
        own === undefined
          ? flagAround(at, f, useless)
          : typeof given === 'number' && given >= flags.temporary && given < flags.count && !daily(given)
            ? given
            : null;
      if (flag === null) return [];
      // Algunas funciones reciben ahí el número de una frase.
      const many = typeof count === 'number' && count > 0 && count < 100 ? count : 1;
      return [{ item, count: many, flag, scripts: routes.flatMap(([id, starts]) => (starts.has(f.start) ? id : [])) }];
    }),
  );
}
