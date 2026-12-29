import { describe, expect, test } from 'vitest';
import { runEngineProcess, type ParentLike, type PortMainLike } from '../../src/engine/process';
import type { FromEngine, ToEngine } from '../../src/engine/protocol';

class FakePort implements PortMainLike {
  posted: FromEngine[] = [];
  private cb: (e: { data: unknown }) => void = () => {};
  on(_event: 'message', cb: (e: { data: unknown }) => void) {
    this.cb = cb;
  }
  start() {}
  postMessage(m: unknown) {
    this.posted.push(m as FromEngine);
  }
  receive(m: unknown) {
    this.cb({ data: m });
  }
}

class FakeParent implements ParentLike {
  posted: unknown[] = [];
  private cb: (e: { data: unknown; ports: PortMainLike[] }) => void = () => {};
  on(_event: 'message', cb: (e: { data: unknown; ports: PortMainLike[] }) => void) {
    this.cb = cb;
  }
  postMessage(m: unknown) {
    this.posted.push(m);
  }
  send(data: unknown, ports: PortMainLike[] = []) {
    this.cb({ data, ports });
  }
}

const config = { t: 'config', cores: 'c', system: 's', saves: 'v', storageRoot: 'r' };
const flush = () => new Promise((r) => setTimeout(r, 0));

function start(createHost: Parameters<typeof runEngineProcess>[1]) {
  const parent = new FakeParent();
  const port = new FakePort();
  runEngineProcess(parent, createHost);
  parent.send(config);
  parent.send({ t: 'port' }, [port]);
  return { parent, port };
}

describe('runEngineProcess', () => {
  test('si el motor no puede crearse (p. ej. falta el núcleo), la ventana recibe el error', async () => {
    const { parent, port } = start(() => {
      throw new Error('No se encuentra cores/melondsds_libretro.dll');
    });
    parent.send({ t: 'load', romPath: 'a.nds' });
    await flush();
    expect(port.posted).toContainEqual({ t: 'error', message: expect.stringMatching(/melondsds_libretro\.dll/) });
  });

  test('el motor se crea sabiendo qué ROM se va a cargar: de ella depende el emulador', async () => {
    const created: unknown[][] = [];
    const { parent } = start((config, _post, romPath) => {
      created.push([config.cores, romPath]);
      return { handle: async () => {}, stop: async () => {} };
    });
    parent.send({ t: 'load', romPath: 'a.3ds' });
    await flush();
    expect(created).toEqual([['c', 'a.3ds']]);
  });

  test('si una orden falla dentro del motor, la ventana recibe el error', async () => {
    const { parent, port } = start(() => ({
      handle: async () => {
        throw new Error('fallo interno');
      },
      stop: async () => {},
    }));
    parent.send({ t: 'load', romPath: 'a.nds' });
    await flush();
    expect(port.posted).toContainEqual({ t: 'error', message: expect.stringMatching(/fallo interno/) });
  });

  test('las órdenes llegan al motor, y al parar avisa al proceso principal', async () => {
    const got: ToEngine[] = [];
    let stopped = false;
    const { parent, port } = start(() => ({
      handle: async (m) => void got.push(m),
      stop: async () => void (stopped = true),
    }));
    parent.send({ t: 'load', romPath: 'a.nds' });
    port.receive({ t: 'frame-ack' });
    parent.send({ t: 'stop' });
    await flush();
    expect(got).toEqual([{ t: 'load', romPath: 'a.nds' }, { t: 'frame-ack' }]);
    expect(stopped).toBe(true);
    expect(parent.posted).toEqual([{ t: 'stopped' }]);
  });

  test('la ventana no puede cargar una ROM ni parar el motor: solo lo pide el proceso principal', async () => {
    let created = 0;
    const got: unknown[] = [];
    let stopped = false;
    const { parent, port } = start(() => {
      created++;
      return { handle: async (m) => void got.push(m), stop: async () => void (stopped = true) };
    });
    port.receive({ t: 'load', romPath: '\\\\equipo\\recurso\\juego.nds' }); // antes de que exista el motor
    await flush();
    expect(created).toBe(0);
    parent.send({ t: 'load', romPath: 'a.nds' });
    port.receive({ t: 'load', romPath: 'b.nds' }); // con el motor ya creado
    port.receive({ t: 'stop' });
    await flush();
    expect(created).toBe(1);
    expect(got).toEqual([{ t: 'load', romPath: 'a.nds' }]);
    expect(stopped).toBe(false);
    expect(parent.posted).toEqual([]);
    expect(port.posted.filter((m) => m.t === 'error')).toHaveLength(3);
  });

  test('lo que manda la ventana y no es una orden se rechaza sin tumbar el motor', async () => {
    const got: unknown[] = [];
    const { parent, port } = start(() => ({ handle: async (m) => void got.push(m), stop: async () => {} }));
    parent.send({ t: 'load', romPath: 'a.nds' });
    for (const junk of [null, undefined, 'basura', 42, {}, { t: 7 }]) port.receive(junk);
    port.receive({ t: 'frame-ack' });
    await flush();
    expect(got).toEqual([{ t: 'load', romPath: 'a.nds' }, { t: 'frame-ack' }]);
    expect(port.posted.filter((m) => m.t === 'error')).toHaveLength(6);
  });

  test('la ventana puede pasar al motor quién hay en la sala y lo que llega por ella', async () => {
    const got: unknown[] = [];
    const { parent, port } = start(() => ({ handle: async (m) => void got.push(m), stop: async () => {} }));
    parent.send({ t: 'load', romPath: 'a.nds' });
    port.receive({ t: 'room', peers: [] });
    port.receive({ t: 'net', from: 'p1', ch: 'x', msg: 1 });
    await flush();
    expect(got).toEqual([
      { t: 'load', romPath: 'a.nds' },
      { t: 'room', peers: [] },
      { t: 'net', from: 'p1', ch: 'x', msg: 1 },
    ]);
    expect(port.posted.filter((m) => m.t === 'error')).toHaveLength(0);
  });

  test('parar sin motor también avisa (para no hacer esperar al proceso principal)', async () => {
    const { parent } = start(() => {
      throw new Error('no debería crearse');
    });
    parent.send({ t: 'stop' });
    await flush();
    expect(parent.posted).toEqual([{ t: 'stopped' }]);
  });
});

test('el cambio rechazado llega al principal sin anunciar una parada', async () => {
  const { parent } = start(() => ({
    handle: async () => {},
    stop: async (changing) => {
      if (changing) throw Error('combate');
    },
  }));
  parent.send({ t: 'load', romPath: 'a.nds' });
  parent.send({ t: 'stop', changing: true });
  await flush();
  expect(parent.posted).toEqual([{ t: 'blocked', message: 'combate' }]);
});
