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
  receive(m: ToEngine) {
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

const config = { t: 'config', dll: 'x.dll', system: 's', saves: 'v', storageRoot: 'r' };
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

  test('si una orden falla dentro del motor, la ventana recibe el error', async () => {
    const { port } = start(() => ({
      handle: async () => {
        throw new Error('fallo interno');
      },
      stop: async () => {},
    }));
    port.receive({ t: 'load', romPath: 'a.nds' });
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

  test('parar sin motor también avisa (para no hacer esperar al proceso principal)', async () => {
    const { parent } = start(() => {
      throw new Error('no debería crearse');
    });
    parent.send({ t: 'stop' });
    await flush();
    expect(parent.posted).toEqual([{ t: 'stopped' }]);
  });
});
