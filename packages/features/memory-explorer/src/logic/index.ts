import { type FeaturePlugin, type MemoryView, UI_BRIDGE } from '@ss-link/core';
import type { ExplorerCmd, ExplorerMsg } from '../messages';
import { findPointersTo, Scanner, type Width } from './scanner';

export const MEMORY_EXPLORER_ID = 'memory-explorer';
const REFRESH_EVERY_FRAMES = 6;
const SHOWN = 50;
const MAX_LISTED = 100_000; // con más candidatos no se listan (solo el número)
const POINTER_DISTANCE = 0x1000;

const readWidth = (view: MemoryView, addr: number, width: Width) =>
  (width === 8 ? view.u8(addr) : width === 16 ? view.u16(addr) : view.u32(addr)) ?? 0;

/** Explorador de memoria: busca y filtra en el motor (donde está la memoria) y envía los resultados a su interfaz. */
export const memoryExplorerLogic: FeaturePlugin = {
  kind: 'feature',
  id: MEMORY_EXPLORER_ID,
  name: 'Explorador de memoria',
  requires: [],
  requiresPorts: [UI_BRIDGE],
  activate(ctx) {
    const channel = ctx.ports.get(UI_BRIDGE)!.channel<ExplorerMsg | ExplorerCmd>(MEMORY_EXPLORER_ID);
    const post = (m: ExplorerMsg) => channel.post(m);
    let scanner: Scanner | null = null;

    const report = (view: MemoryView) => {
      if (!scanner) return;
      const width = scanner.width;
      const candidates =
        scanner.count > MAX_LISTED ? [] : scanner.candidates(SHOWN).map((c) => ({ ...c, value: readWidth(view, c.addr, width) }));
      post({ t: 'count', count: scanner.count, candidates });
    };

    const onCmd = (m: ExplorerCmd) => {
      const view = ctx.memory();
      if (!view) return post({ t: 'error', message: 'No hay memoria del juego: carga una ROM primero' });
      if (m.t === 'start') {
        scanner = new Scanner(m.width);
        scanner.start(view);
        return report(view);
      }
      if (m.t === 'apply') {
        if (!scanner) return post({ t: 'error', message: 'Pulsa "Nueva búsqueda" primero' });
        scanner.apply(view, m.filter);
        return report(view);
      }
      if (m.t === 'pointers') {
        const found = findPointersTo(view, m.target, POINTER_DISTANCE)
          .sort((a, b) => a.offset - b.offset)
          .slice(0, SHOWN);
        return post({ t: 'pointers', target: m.target, found });
      }
    };

    const subs = [
      channel.on((m) => {
        if (m && typeof m === 'object' && ['start', 'apply', 'pointers'].includes((m as ExplorerCmd).t)) onCmd(m as ExplorerCmd);
      }),
      ctx.events.on('frame', (n) => {
        const view = n % REFRESH_EVERY_FRAMES === 0 && scanner ? ctx.memory() : null;
        if (view) report(view);
      }),
    ];
    return { dispose: () => subs.forEach((s) => s.dispose()) };
  },
};
