import { beforeEach, describe, expect, test } from 'vitest';
import type { CaseResult } from '../duo-battle/batch';
import { complaints, type Job, ownEnv, runAll } from './run';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Un trabajo de mentira, que apunta cuándo empieza y cuándo acaba. */
const log: string[] = [];
beforeEach(() => void log.splice(0));
function job(id: string, state: CaseResult['state'], output = `lo de ${id}`): Job {
  return {
    id,
    async run() {
      log.push(`+${id}`);
      await wait(10);
      log.push(`-${id}`);
      return { state, output, seconds: 1 };
    },
  };
}

async function all(checks: Job[], games: Job[], slots = 4) {
  const said: string[] = [];
  let free = slots;
  const ok = await runAll({
    checks,
    games,
    say: (text) => said.push(text),
    async slot() {
      while (free === 0) await wait(1);
      free--;
      return () => void free++;
    },
  });
  return { ok, said: said.join('\n'), free };
}

describe('runAll', () => {
  test('si falta una ROM o una partida, no dice que todo está bien', async () => {
    const said: string[] = [];
    await runAll({ checks: [job('lint', 'bien')], games: [], missing: ['CPUS:tope'], slot: async () => () => {}, say: (text) => said.push(text) });
    expect(said.join()).not.toContain('Todo bien');
    expect(said.at(-1)).toContain('CPUS:tope');
  });

  test('si todo va bien, lo dice en pocas líneas y sin la salida de nadie', async () => {
    const { ok, said, free } = await all([job('lint', 'bien'), job('test', 'bien')], [job('IPGS:tope', 'bien')]);
    expect(ok).toBe(true);
    expect(said).toContain('Todo bien');
    expect(said).not.toContain('lo de');
    expect(free).toBe(4);
  });

  test('las comprobaciones, a la vez; los juegos, a la vez y en su orden, cuando han acabado todas', async () => {
    await all([job('lint', 'bien'), job('test', 'bien')], [job('a', 'bien'), job('b', 'bien')]);
    expect(log.slice(0, 2)).toEqual(['+lint', '+test']);
    expect(log.slice(4, 6)).toEqual(['+a', '+b']);
  });

  test('no pasa de los huecos que hay, tampoco con las comprobaciones: puede haber otra sesión probando', async () => {
    await all([job('lint', 'bien'), job('test', 'bien')], [], 1);
    expect(log).toEqual(['+lint', '-lint', '+test', '-test']);
  });

  test('un fallo del juego enseña lo suyo y cómo repetir solo eso', async () => {
    const { ok, said } = await all([job('lint', 'bien')], [job('IPGS:tope', 'mal'), job('IPGS:sala', 'bien'), job('CPUS:tope', 'mal')]);
    expect(ok).toBe(false);
    expect(said).toContain('lo de IPGS:tope');
    expect(said).not.toContain('lo de IPGS:sala');
    expect(said).toContain('--only IPGS:tope,CPUS:tope');
  });

  test('si no compila o falla un test, el código va a cambiar: los juegos no se corren', async () => {
    const { ok, said } = await all([job('typecheck', 'mal')], [job('IPGS:sala', 'bien')]);
    expect(ok).toBe(false);
    expect(log).not.toContain('+IPGS:sala');
    expect(said).toContain('lo de typecheck');
    expect(said).toMatch(/sin probar\s+IPGS:sala/);
    expect(said).not.toContain('--only');
  });

  test.each(['format:check', 'lint'])('con un fallo de %s sí: arreglarlo no cambia lo que hacen', async (name) => {
    const { ok } = await all([job(name, 'mal')], [job('IPGS:sala', 'bien')]);
    expect(ok).toBe(false);
    expect(log).toContain('-IPGS:sala');
  });

  test('lo que el juego no tiene no es un fallo, y se dice', async () => {
    const { ok, said } = await all([], [job('IRBS:battle', 'no disponible')]);
    expect(ok).toBe(true);
    expect(said).toMatch(/no disponible\s+IRBS:battle/);
  });
});

test('las comprobaciones no heredan el «silencioso» de `pnpm -s`: un fallo saldría sin decir cuál', () => {
  expect(
    ownEnv({ PATH: 'x', npm_config_loglevel: 'silent', NPM_CONFIG_REPORTER: 'silent', pnpm_config_reporter: 'silent', npm_lifecycle_event: 'ready' }),
  ).toEqual({ PATH: 'x', npm_lifecycle_event: 'ready' });
});

describe('complaints: de la salida, solo lo que dice qué ha fallado', () => {
  test('el emulador escribe en medio de las líneas de la prueba', () => {
    const output =
      'OK    todo\nretro_get_memory_data(RETRO_MEMFALLO otro entrenador no está\n[melonDS] PU region 5\nMAL   el primero del rival cae\nError: se paró\n    at main (cli.ts:3)\n';
    expect(complaints(output)).toBe('FALLO otro entrenador no está\nMAL   el primero del rival cae\nError: se paró\n    at main (cli.ts:3)');
  });

  test('si nada lo dice, el final de la salida', () => {
    const lines = Array.from({ length: 100 }, (_, i) => `línea ${i}`);
    expect(complaints(lines.join('\n')).split('\n')).toEqual(lines.slice(-30));
  });

  test('como mucho 60 líneas: es para leerlo', () => {
    expect(complaints('FALLO x\n'.repeat(500)).split('\n').length).toBeLessThanOrEqual(60);
  });
});
