// Lo que se le pide a tools/app, ya entendido. Lo de jugar se escribe corto, pero es lo mismo que un plan de tools/headless.
import { resolve } from 'node:path';
import { SPEEDS } from '../../apps/desktop/src/engine/protocol';
import { parsePlan, type PlanStep, type UntilPlanStep } from '../headless/plan';

export type PlayerName = 'A' | 'B';
type Playing = Extract<PlanStep, { wait: number } | { press: unknown } | { touch: unknown } | { shot: string }> | UntilPlanStep;
export type Action = Playing | { click: string } | { text: true } | { js: string };

export const DO_USAGE = `Acciones: until:<condición>[/<teclas>[/<máx>]]  press:<teclas>[/<fotogramas>[/<pausa>]]  touch:<x>,<y>  wait:<fotogramas>
          click:<texto del botón>  text  shot:<nombre>  js:<expresión>`;

/** Tras una pulsación, lo que se deja reaccionar al juego. */
const AFTER = 20;
const PLAYERS: Record<string, PlayerName[] | undefined> = { a: ['A'], b: ['B'], ab: ['A', 'B'] };

const number = (text: string | undefined) => (text === undefined ? undefined : text === '' ? NaN : Number(text));
/** Sin las claves que no se han dicho: el plan pone las suyas. */
const given = (step: Record<string, unknown>) => Object.fromEntries(Object.entries(step).filter(([, v]) => v !== undefined));

function parseAction(text: string, touchScreen?: readonly [number, number]): Action {
  if (text === 'text') return { text: true };
  const at = text.indexOf(':');
  const [name, value] = [text.slice(0, at), text.slice(at + 1)];
  if (at < 0 || !value) throw new Error('no la entiendo');
  if (name === 'click') return { click: value };
  if (name === 'js') return { js: value };
  const [first, second, third, ...rest] = value.split('/');
  if (rest.length) throw new Error('sobran partes');
  const step =
    name === 'until'
      ? given({ until: first, press: second || undefined, max: number(third) })
      : name === 'press'
        ? { press: first, frames: number(second) ?? 6, after: number(third) ?? AFTER }
        : name === 'touch'
          ? { touch: first.split(',').map(Number), frames: number(second) ?? 6, after: number(third) ?? AFTER }
          : name === 'wait'
            ? { wait: Number(value) }
            : name === 'shot'
              ? { shot: value }
              : null;
  if (!step) throw new Error('no la entiendo');
  return parsePlan([step], { until: true, touchScreen })[0] as Playing;
}

/** `touchOf`: lo que mide la táctil de la consola de cada copia, si no es la DS. Con las dos a la vez, vale la de la primera. */
export function parseDo(argv: readonly string[], touchOf?: (player: PlayerName) => [number, number] | undefined): { players: PlayerName[]; actions: Action[] } {
  const args = argv.filter((a) => a !== '--');
  const players = PLAYERS[args[0]?.toLowerCase() ?? ''];
  const touchScreen = touchOf?.(players?.[0] ?? 'A');
  const actions = (players ? args.slice(1) : args).map((text) => {
    try {
      return parseAction(text, touchScreen);
    } catch (err) {
      throw new Error(`«${text}»: ${(err as Error).message.replace(/^paso 1: /, '')}\n${DO_USAGE}`, { cause: err });
    }
  });
  return { players: players ?? ['A'], actions };
}

export interface OpenOptions {
  rom: string;
  romB: string;
  /** Null: sin partida, el juego empieza de cero. */
  sav: string | null;
  savB: string | null;
  two: boolean;
  speed: number;
  /** Entrar en la partida al abrir. */
  enter: boolean;
  /** Dónde van las capturas; null, en la carpeta temporal, que se borra al cerrar. */
  shots: string | null;
}

/** `from`: la carpeta desde la que se lanzó, para las rutas relativas. */
export function parseOpen(argv: readonly string[], from: string): OpenOptions {
  const paths: Record<string, string | undefined> = {};
  const flags = new Set<string>();
  let speed = 5;
  for (const arg of argv) {
    if (arg === '--') continue;
    const [, name, value] = /^(--[a-z-]+)=(.+)$/.exec(arg) ?? [];
    if (name === '--speed') {
      speed = Number(value);
      if (!SPEEDS.includes(speed)) throw new Error(`--speed=${value} no es una velocidad de la app: ${SPEEDS.join(', ')}`);
    } else if (['--rom', '--rom-b', '--sav', '--sav-b', '--shots'].includes(name)) paths[name] = resolve(from, value);
    else if (['--two', '--new', '--no-enter'].includes(arg)) flags.add(arg);
    else throw new Error(`No entiendo «${arg}»`);
  }
  const rom = paths['--rom'];
  if (!rom) throw new Error('Falta --rom=<rom>');
  const sav = paths['--sav'] ?? null;
  if (!sav && !flags.has('--new')) throw new Error('Falta --sav=<partida> (se copia: la tuya solo se lee). Para empezar de cero, --new');
  if (sav && flags.has('--new')) throw new Error('--new empieza sin partida: quita --sav, o quita --new');
  const other = paths['--rom-b'] !== undefined && paths['--rom-b'] !== rom;
  if (sav && other && !paths['--sav-b']) throw new Error('Falta --sav-b: la partida de --sav es del otro juego');
  return {
    rom,
    romB: paths['--rom-b'] ?? rom,
    sav,
    savB: paths['--sav-b'] ?? sav,
    two: flags.has('--two') || !!paths['--rom-b'] || !!paths['--sav-b'],
    speed,
    enter: !flags.has('--no-enter') && !flags.has('--new'),
    shots: paths['--shots'] ?? null,
  };
}
