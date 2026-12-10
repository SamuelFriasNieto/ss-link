import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { afterEach, describe, expect, test } from 'vitest';
import { createUiBridge, type PortLike } from './index';

const opened: MessagePort[] = [];
afterEach(() => opened.splice(0).forEach((p) => p.close()));

/** Un extremo de un MessageChannel real, adaptado a PortLike. */
function portLike(port: MessagePort): PortLike {
  opened.push(port);
  return {
    postMessage: (m) => port.postMessage(m),
    on: (cb) => {
      const h = (m: unknown) => cb(m);
      port.on('message', h);
      return { dispose: () => port.off('message', h) };
    },
  };
}

const nextTick = () => new Promise((r) => setTimeout(r, 20));

describe('createUiBridge', () => {
  test('lo enviado por un lado llega al mismo canal del otro, y no a otros canales', async () => {
    const { port1, port2 } = new MessageChannel();
    const engine = createUiBridge(portLike(port1));
    const ui = createUiBridge(portLike(port2));
    const panel: unknown[] = [];
    const explorer: unknown[] = [];
    ui.channel('status-panel').on((m) => panel.push(m));
    ui.channel('memory-explorer').on((m) => explorer.push(m));

    engine.channel<{ x: number }>('status-panel').post({ x: 1 });
    await nextTick();
    expect(panel).toEqual([{ x: 1 }]);
    expect(explorer).toEqual([]);
  });

  test('funciona en los dos sentidos y se puede dejar de escuchar', async () => {
    const { port1, port2 } = new MessageChannel();
    const engine = createUiBridge(portLike(port1));
    const ui = createUiBridge(portLike(port2));
    const got: unknown[] = [];
    const sub = engine.channel('memory-explorer').on((m) => got.push(m));
    ui.channel('memory-explorer').post({ t: 'start' });
    await nextTick();
    sub.dispose();
    ui.channel('memory-explorer').post({ t: 'otra' });
    await nextTick();
    expect(got).toEqual([{ t: 'start' }]);
  });

  test('ignora mensajes que no son de plugins', async () => {
    const { port1, port2 } = new MessageChannel();
    const ui = createUiBridge(portLike(port2));
    const got: unknown[] = [];
    ui.channel('status-panel').on((m) => got.push(m));
    port1.postMessage({ t: 'frame' });
    port1.postMessage('basura');
    opened.push(port1);
    await nextTick();
    expect(got).toEqual([]);
  });
  test('un oyente que falla no impide que lleguen los demás ni rompe el canal', async () => {
    const { port1, port2 } = new MessageChannel();
    const engine = createUiBridge(portLike(port1));
    const ui = createUiBridge(portLike(port2));
    const got: unknown[] = [];
    engine.channel('x').on(() => {
      throw new Error('plugin roto');
    });
    engine.channel('x').on((m) => got.push(m));
    ui.channel('x').post(1);
    ui.channel('x').post(2);
    await nextTick();
    expect(got).toEqual([1, 2]);
  });
});
