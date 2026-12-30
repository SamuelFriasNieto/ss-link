import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Closing } from '../../src/main/closing';
import { EngineSupervisor, type ChildLike, type SupervisorEvent } from '../../src/main/supervisor';

class FakeChild implements ChildLike {
  sent: unknown[] = [];
  killed = false;
  private handlers: Record<string, ((x: unknown) => void)[]> = {};
  postMessage(m: unknown) {
    this.sent.push(m);
  }
  on(event: 'message' | 'exit', cb: (x: never) => void) {
    (this.handlers[event] ??= []).push(cb as (x: unknown) => void);
  }
  kill() {
    this.killed = true;
    this.emit('exit', 1);
  }
  emit(event: 'message' | 'exit', x: unknown) {
    for (const h of this.handlers[event] ?? []) h(x);
  }
}

function setup() {
  const children: FakeChild[] = [];
  const events: SupervisorEvent[] = [];
  const connected: FakeChild[] = [];
  const sup = new EngineSupervisor(
    () => {
      const c = new FakeChild();
      children.push(c);
      return c;
    },
    (e) => events.push(e),
    (child) => connected.push(child as FakeChild),
    () => 'es',
  );
  return { sup, children, events, connected };
}

describe('EngineSupervisor', () => {
  test('cada ROM arranca un proceso nuevo, conectado', async () => {
    const { sup, children, connected } = setup();
    const binding = { save: 'a (2)', sha1: 'huella' };
    await sup.load('a.nds', binding);
    expect(children).toHaveLength(1);
    expect(connected).toEqual(children);
    expect(children[0].sent).toEqual([{ t: 'load', romPath: 'a.nds', binding }]);
  });

  test('al cargar otra ROM, el motor anterior guarda y para antes de arrancar el nuevo', async () => {
    const { sup, children } = setup();
    await sup.load('a.nds');
    const loadingB = sup.load('b.nds');
    await Promise.resolve();
    expect(children[0].sent.at(-1)).toEqual({ t: 'stop', changing: true });
    expect(children).toHaveLength(1); // el nuevo espera a que el anterior termine de guardar
    children[0].emit('message', { t: 'stopped' });
    await loadingB;
    expect(children[0].killed).toBe(true);
    expect(children).toHaveLength(2);
    expect(children[1].sent).toEqual([{ t: 'load', romPath: 'b.nds' }]);
  });

  test('las cargas van en orden aunque se pidan seguidas', async () => {
    const { sup, children } = setup();
    await sup.load('a.nds');
    const b = sup.load('b.nds');
    const c = sup.load('c.nds');
    await Promise.resolve();
    children[0].emit('message', { t: 'stopped' });
    await new Promise((r) => setTimeout(r, 0));
    children[1]?.emit('message', { t: 'stopped' });
    await Promise.all([b, c]);
    expect(children.map((ch) => ch.sent[0])).toEqual([
      { t: 'load', romPath: 'a.nds' },
      { t: 'load', romPath: 'b.nds' },
      { t: 'load', romPath: 'c.nds' },
    ]);
  });

  test('sabe si hay un juego abierto', async () => {
    const { sup, children } = setup();
    expect(sup.running).toBe(false);
    await sup.load('a.nds');
    expect(sup.running).toBe(true);
    children[0].emit('exit', 1);
    expect(sup.running).toBe(false);
  });

  test('si el proceso del motor cae, avisa con su código', async () => {
    const { sup, children, events } = setup();
    await sup.load('a.nds');
    children[0].emit('exit', 3221225477);
    expect(events).toEqual([{ t: 'engine-crashed', code: 3221225477 }]);
  });

  test('un proceso que paramos nosotros no cuenta como caída', async () => {
    const { sup, children, events } = setup();
    await sup.load('a.nds');
    const b = sup.load('b.nds');
    await Promise.resolve();
    children[0].emit('message', { t: 'stopped' });
    await b;
    expect(events).toEqual([]);
  });

  describe('stop', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    test('pide parar y espera a que el motor guarde y diga "stopped"', async () => {
      const { sup, children, events } = setup();
      await sup.load('a.nds');
      let done = false;
      const stopping = sup.stop(3000).then(() => (done = true));
      expect(children[0].sent.at(-1)).toEqual({ t: 'stop' });
      await vi.advanceTimersByTimeAsync(100);
      expect(done).toBe(false);
      children[0].emit('message', { t: 'stopped' });
      await stopping;
      expect(children[0].killed).toBe(true);
      expect(events).toEqual([]);
    });

    test('si el motor no responde, lo mata al pasar el tiempo límite', async () => {
      const { sup, children } = setup();
      await sup.load('a.nds');
      const stopping = sup.stop(3000);
      await vi.advanceTimersByTimeAsync(3000);
      await stopping;
      expect(children[0].killed).toBe(true);
    });

    test('sin proceso, parar no hace nada', async () => {
      await expect(setup().sup.stop()).resolves.toBeUndefined();
    });
  });
});

test('un cambio rechazado no mata al motor', async () => {
  const { sup, children } = setup();
  await sup.load('a.nds');
  const changing = sup.stop(3000, true);
  children[0].emit('message', { t: 'blocked', message: 'combate' });
  await expect(changing).rejects.toThrow('combate');
  expect(sup.running).toBe(true);
  const retry = sup.stop(3000, true);
  children[0].emit('message', { t: 'stopped' });
  await retry;
  expect(sup.running).toBe(false);
});

test('una segunda carga no sustituye al motor si rechaza el cambio', async () => {
  const { sup, children } = setup();
  await sup.load('a.nds');
  const next = sup.load('b.nds');
  await Promise.resolve();
  children[0].emit('message', { t: 'blocked', message: 'combate' });
  await expect(next).rejects.toThrow('combate');
  expect(children).toHaveLength(1);
  expect(children[0].killed).toBe(false);
});
test('el plazo de cierre solo comienza al cerrar, incluso con un cambio en curso', async () => {
  vi.useFakeTimers();
  try {
    const { sup, children } = setup();
    const closing = new Closing(
      (changing) => sup.stop(40, changing),
      () => 'es',
    );
    await sup.load('a.nds');
    const change = closing.changeGame();
    await vi.advanceTimersByTimeAsync(80);
    expect(children[0].killed).toBe(false);
    const end = closing.shutdown();
    await vi.advanceTimersByTimeAsync(40);
    expect(children[0].killed).toBe(true);
    expect(children[0].sent).toHaveLength(2);
    await Promise.all([change, end]);
    expect(closing.done).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
