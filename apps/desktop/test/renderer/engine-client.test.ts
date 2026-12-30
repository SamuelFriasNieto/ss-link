import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { afterEach, describe, expect, test } from 'vitest';
import type { FromEngine, ToEngine } from '../../src/engine/protocol';
import { EngineClient } from '../../src/renderer/engine-client';

const opened: MessagePort[] = [];
afterEach(() => opened.splice(0).forEach((p) => p.close()));
const tick = () => new Promise((r) => setTimeout(r, 20));

function pair() {
  const { port1, port2 } = new MessageChannel();
  opened.push(port1, port2);
  const client = new EngineClient(port2 as unknown as globalThis.MessagePort);
  const engineGot: ToEngine[] = [];
  port1.on('message', (m: ToEngine) => engineGot.push(m));
  return { client, engine: (m: FromEngine) => port1.postMessage(m), engineGot };
}

describe('EngineClient', () => {
  test('entrega cada mensaje del motor a quien escucha ese tipo', async () => {
    const { client, engine } = pair();
    const sessions: unknown[] = [];
    const errors: unknown[] = [];
    client.on('session', (m) => sessions.push(m.label));
    client.on('error', (m) => errors.push(m.message));
    const hello = { systemId: 'nds', familyId: null, engineId: null, versionId: null, label: 'SS', familyWire: null, features: [] };
    engine({
      t: 'session',
      label: 'SS',
      gameId: null,
      locale: 'es',
      level: 'exact',
      gameCode: 'IPGS',
      features: [],
      hello,
      keepsSound: true,
      canWiden: false,
      resolution: { wanted: 1, shown: 1 },
      screens: [],
      stick: false,
      withoutXY: false,
      clockSetInGame: false,
      savedAt: null,
      states: { slots: [null, null, null, null], canUndo: false },
    });
    await tick();
    expect(sessions).toEqual(['SS']);
    expect(errors).toEqual([]);
  });

  test('envía mensajes al motor', async () => {
    const { client, engineGot } = pair();
    client.send({ t: 'frame-ack' });
    await tick();
    expect(engineGot).toEqual([{ t: 'frame-ack' }]);
  });

  test('cada plugin tiene su canal con su lógica en el motor', async () => {
    const { client, engine, engineGot } = pair();
    const got: unknown[] = [];
    const ch = client.channel<string>('status-panel');
    ch.on((m) => got.push(m));
    engine({ t: 'plugin', id: 'status-panel', msg: 'hola' });
    engine({ t: 'plugin', id: 'otro', msg: 'no' });
    ch.post('desde la ventana');
    await tick();
    expect(got).toEqual(['hola']);
    expect(engineGot).toEqual([{ t: 'plugin', id: 'status-panel', msg: 'desde la ventana' }]);
  });
});
