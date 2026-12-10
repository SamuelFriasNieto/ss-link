import { CapabilityRegistry, EventBus, MemoryView, PortRegistry, UI_BRIDGE, type CoreEvents, type SessionContext, type UiBridge } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import type { ExplorerCmd, ExplorerMsg } from '../messages';
import { memoryExplorerLogic } from './index';

const MAIN = { name: 'main', base: 0x02000000, size: 0x100 };

function setup(withMemory = true) {
  const buf = new Uint8Array(MAIN.size);
  const posted: ExplorerMsg[] = [];
  let toLogic: (m: ExplorerCmd) => void = () => {};
  const bridge: UiBridge = {
    channel: <M>() => ({
      post: (m: M) => void posted.push(m as ExplorerMsg),
      on: (cb: (m: M) => void) => ((toLogic = cb as (m: ExplorerCmd) => void), { dispose() {} }),
    }),
  };
  const ports = new PortRegistry();
  ports.set(UI_BRIDGE, bridge);
  const events = new EventBus<CoreEvents>();
  const c: SessionContext = {
    rom: { sha1: 'x', header: { title: 'T', gameCode: 'IPGS' }, systemId: 'nds' },
    match: null,
    capabilities: new CapabilityRegistry(),
    ports,
    events,
    memory: () => (withMemory ? new MemoryView(MAIN, buf) : null),
  };
  memoryExplorerLogic.activate(c);
  const dv = new DataView(buf.buffer);
  let count = 0; // los fotogramas siguen contando entre llamadas
  const frames = (n: number) => {
    for (let i = 0; i < n; i++) events.emit('frame', ++count);
  };
  return { posted, send: (m: ExplorerCmd) => toLogic(m), dv, frames };
}

describe('memoryExplorerLogic', () => {
  test('busca en el motor y responde con el número de candidatos', () => {
    const { posted, send, dv } = setup();
    send({ t: 'start', width: 16 });
    expect(posted.at(-1)).toMatchObject({ t: 'count', count: 128 });
    dv.setUint16(0x10, 5, true);
    send({ t: 'apply', filter: { kind: 'changed' } });
    expect(posted.at(-1)).toEqual({ t: 'count', count: 1, candidates: [{ addr: 0x02000010, value: 5, previous: 0 }] });
  });

  test('refresca los valores de los candidatos cada 6 fotogramas', () => {
    const { posted, send, dv, frames } = setup();
    send({ t: 'start', width: 16 });
    dv.setUint16(0x10, 5, true);
    send({ t: 'apply', filter: { kind: 'changed' } });
    dv.setUint16(0x10, 9, true);
    frames(6);
    expect(posted.at(-1)).toEqual({ t: 'count', count: 1, candidates: [{ addr: 0x02000010, value: 9, previous: 0 }] });
  });

  test('busca punteros a una dirección', () => {
    const { posted, send, dv } = setup();
    dv.setUint32(0x04, 0x02000080, true);
    send({ t: 'pointers', target: 0x02000090 });
    expect(posted.at(-1)).toEqual({ t: 'pointers', target: 0x02000090, found: [{ addr: 0x02000004, offset: 0x10 }] });
  });

  test('filtrar sin haber empezado, o sin memoria, da un error claro', () => {
    const a = setup();
    a.send({ t: 'apply', filter: { kind: 'changed' } });
    expect(a.posted.at(-1)).toMatchObject({ t: 'error', message: expect.stringMatching(/Nueva búsqueda/) });
    const b = setup(false);
    b.send({ t: 'start', width: 16 });
    expect(b.posted.at(-1)).toMatchObject({ t: 'error', message: expect.stringMatching(/memoria/) });
  });

  test('un mensaje con forma desconocida se ignora sin romper nada', () => {
    const { posted, send } = setup();
    send({ t: 'otra cosa' } as unknown as ExplorerCmd);
    expect(posted).toEqual([]);
  });
});
