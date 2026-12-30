import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, test } from 'vitest';
import { forkCase, IN_BATCH, longestFirst, NOT_AVAILABLE, runBatch, takeSlot, type CaseResult } from './batch';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('los largos van primero: si no, el último alarga la tanda él solo', () => {
  expect(longestFirst(['ganar', 'sala', 'solo', 'sala-liga-campeon', 'perder', 'sala-liga'])).toEqual([
    'sala-liga-campeon',
    'sala-liga',
    'sala',
    'ganar',
    'solo',
    'perder',
  ]);
});

describe('runBatch', () => {
  /** Una tanda de mentira. `results`: cómo acaba cada caso. */
  async function batch(results: Record<string, CaseResult['state']>) {
    const said: string[] = [];
    let slots = 2;
    let running = 0;
    let most = 0;
    const mine: number[] = [];
    const ok = await runBatch(Object.keys(results), {
      async slot(own) {
        mine.push(own);
        while (slots === 0) await wait(1);
        slots--;
        return () => void slots++;
      },
      async run(name) {
        most = Math.max(most, ++running);
        await wait(5);
        running--;
        return { state: results[name], output: `== ${name}\nlo suyo`, seconds: 5 };
      },
      say: (text) => said.push(text),
    });
    return { ok, said: said.join('\n'), most, mine };
  }

  test('usa los huecos que hay, sin pasarse', async () => {
    expect((await batch({ a: 'bien', b: 'bien', c: 'bien', d: 'bien', e: 'bien' })).most).toBe(2);
  });

  test('al pedir hueco dice cuántos casos suyos hay en marcha: si los ocupa ella, no hay nadie más probando', async () => {
    expect((await batch({ a: 'bien', b: 'bien', c: 'bien' })).mine).toEqual([0, 1, 2]);
  });

  test('dice qué caso empieza, que lo suyo no sale hasta que acaba', async () => {
    const { said } = await batch({ a: 'bien', b: 'bien' });
    expect(said.indexOf('Empieza a')).toBeGreaterThanOrEqual(0);
    expect(said.indexOf('Empieza a')).toBeLessThan(said.indexOf('== a'));
  });

  test('lo de cada caso sale junto, aunque vayan a la vez', async () => {
    const { said } = await batch({ a: 'bien', b: 'bien', c: 'bien' });
    for (const name of 'abc') expect(said).toContain(`== ${name}\nlo suyo`);
  });

  test('al final, un resumen, y cómo repetir solo lo que ha fallado', async () => {
    const { ok, said } = await batch({ ganar: 'bien', sala: 'mal', liga: 'mal', tope: 'no disponible' });
    expect(ok).toBe(false);
    expect(said).toMatch(/MAL\s+sala/);
    expect(said).toMatch(/no disponible\s+tope/);
    expect(said).toContain('--casos sala,liga');
  });

  test('lo que el juego no tiene no es un fallo', async () => {
    const { ok, said } = await batch({ ganar: 'bien', tope: 'no disponible' });
    expect(ok).toBe(true);
    expect(said).not.toContain('--casos');
  });
});

describe('forkCase', () => {
  const dir = mkdtempSync(join(tmpdir(), 'duo-batch-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  /** Un caso de mentira: un proceso de verdad con este código. */
  const fake = (name: string, code: string) => {
    const file = join(dir, name + '.cjs');
    writeFileSync(file, code);
    return forkCase(file, ['--casos', 'ganar']);
  };

  test('si sale con 0, está bien, y recoge las dos salidas; recibe las opciones y que va en una tanda', async () => {
    const got = await fake('bien', `console.log(process.argv.slice(2).join(' '), process.env.${IN_BATCH}); console.error('un aviso'); process.disconnect();`);
    expect(got.state).toBe('bien');
    expect(got.output).toContain('--casos ganar 1');
    expect(got.output).toContain('un aviso');
  });

  test('si sale con otro código, o lo matan, está mal', async () => {
    expect((await fake('mal', `console.log('${NOT_AVAILABLE} x'); process.exitCode = 1; process.disconnect();`)).state).toBe('mal');
    expect((await fake('muerto', `process.kill(process.pid, 'SIGKILL');`)).state).toBe('mal');
  });

  test('uno que no acaba se corta, y lo dice', async () => {
    const file = join(dir, 'eterno.cjs');
    writeFileSync(file, `console.log('sigo'); setInterval(() => {}, 1000);`);
    const got = await forkCase(file, [], 1);
    expect(got.state).toBe('mal');
    expect(got.output).toContain('Error: no ha acabado en 1 s');
  });

  test('si dice que ese juego no lo tiene, no está disponible', async () => {
    expect((await fake('sin', `console.log('${NOT_AVAILABLE} tope: no hay'); process.disconnect();`)).state).toBe('no disponible');
  });
});

test('los huecos son de todo el PC: quien no cabe espera a que otro suelte', async () => {
  const base = 20000 + (process.pid % 14000) * 2; // otra sesión puede estar pasando estos tests
  const ports = [base, base + 1];
  const first = await takeSlot(ports);
  const second = await takeSlot(ports);
  let waited = 0;
  let third = false;
  const taking = takeSlot(ports, () => waited++).then((release) => ((third = true), release));
  await wait(700);
  expect([third, waited]).toEqual([false, 1]);
  first();
  (await taking)();
  second();
  expect(third).toBe(true);
});
