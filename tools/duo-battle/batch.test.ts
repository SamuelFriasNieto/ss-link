import { describe, expect, test } from 'vitest';
import { longestFirst, runBatch, takeSlot, type CaseResult } from './batch';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('los largos van primero: si no, el último alarga la tanda él solo', () => {
  expect(longestFirst(['ganar', 'sala', 'solo', 'sala-liga-campeon', 'perder', 'sala-liga'])).toEqual(['sala-liga-campeon', 'sala-liga', 'sala', 'ganar', 'solo', 'perder']);
});

describe('runBatch', () => {
  /** Una tanda de mentira. `results`: cómo acaba cada caso. */
  async function batch(results: Record<string, CaseResult['state']>) {
    const said: string[] = [];
    let slots = 2;
    let running = 0;
    let most = 0;
    const ok = await runBatch(Object.keys(results), {
      async slot() {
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
    return { ok, said: said.join('\n'), most };
  }

  test('usa los huecos que hay, sin pasarse', async () => {
    expect((await batch({ a: 'bien', b: 'bien', c: 'bien', d: 'bien', e: 'bien' })).most).toBe(2);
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

test('los huecos son de todo el PC: quien no cabe espera a que otro suelte', async () => {
  const ports = [47811, 47812];
  const [first] = [await takeSlot(ports), await takeSlot(ports)];
  let waited = 0;
  let third = false;
  const taking = takeSlot(ports, () => waited++).then((release) => ((third = true), release));
  await wait(700);
  expect([third, waited]).toEqual([false, 1]);
  first();
  (await taking)();
  expect(third).toBe(true);
});
