// Solo en desarrollo: deja que `tools/app` maneje el juego desde fuera de la ventana, contando fotogramas del juego.
import type { Disposable, InputState } from '@ss-link/core';
import type { FromEngine } from '../engine/protocol';
import type { EngineClient } from './engine-client';

export type Driven = Extract<FromEngine, { t: 'driven' }>;

declare global {
  interface Window {
    /** Juega esos fotogramas con eso pulsado y devuelve lo que lee el motor al acabar. */
    sslinkDrive?: (frames: number, state: InputState) => Promise<Driven>;
  }
}

export function exposeDrive(client: Pick<EngineClient, 'send' | 'on'>): Disposable {
  let next = 0;
  const waiting = new Map<number, (m: Driven) => void>();
  const sub = client.on('driven', (m) => {
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  });
  const drive = (frames: number, state: InputState) =>
    new Promise<Driven>((done) => {
      waiting.set(++next, done);
      client.send({ t: 'drive', id: next, frames, state });
    });
  window.sslinkDrive = drive;
  return {
    dispose() {
      sub.dispose();
      waiting.forEach((done, id) => done({ t: 'driven', id, error: 'El juego se ha cerrado con la orden a medias' }));
      waiting.clear();
      if (window.sslinkDrive === drive) delete window.sslinkDrive;
    },
  };
}
