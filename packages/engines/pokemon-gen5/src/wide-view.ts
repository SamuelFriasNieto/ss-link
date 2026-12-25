// La panorámica (ADR 0064): la cámara del mapa abarca más a lo ancho. Aquí basta un dato, la proporción de la cámara: el
// juego vuelve a preparar su matriz con ella en cada fotograma del mapa. La cámara es del mapa en marcha: con otra
// pantalla (un combate, un menú) no la hay, y al volver es otra, con la proporción de siempre.
import type { Memory, WideView } from '@ss-link/core';
import { program } from './game';
import type { GameVersion } from './versions';

/** `GFL_G3D_CAMERA`: cómo proyecta (0, en perspectiva), el seno y el coseno de su ángulo, y la proporción. Todo en `fx32`. */
const CAMERA = { size: 0x10, type: 0, sin: 4, cos: 8, aspect: 12 };
const ONE = 0x1000;
/** 4/3, como lo escribe el juego. */
const NATIVE = 0x1555;
/** Lo más estrecho y lo más ancho que se reconoce como puesto por la app (también en un estado de guardado). */
const PUT = { from: 0x1599, to: 0x2000 };

export function wideView(memory: Memory, region: string, version: GameVersion): WideView {
  /** Lo que señala el puntero de `address`, o null si no señala a la memoria. */
  const next = (address: number): number | null => {
    const view = memory.read(region, { address, length: 4 });
    const to = view?.u32(address) ?? null;
    return to !== null && memory.read(region, { address: to, length: 4 }) ? to : null;
  };
  /** La cámara del mapa en marcha y su proporción, o null si no hay mapa o lo que hay no es una cámara. */
  const camera = () => {
    const game = next(version.gamePointer);
    const field = game === null ? null : next(game + program.field);
    const at = field === null ? null : next(field + program.fieldCamera);
    const view = at === null ? null : memory.read(region, { address: at, length: CAMERA.size });
    if (at === null || !view) return null;
    const [type, sin, cos, aspect] = [CAMERA.type, CAMERA.sin, CAMERA.cos, CAMERA.aspect].map((o) => view.u32(at + o)! | 0);
    const angle = type === 0 && Math.abs(Math.hypot(sin, cos) - ONE) < 4;
    return angle && (aspect === NATIVE || (aspect >= PUT.from && aspect <= PUT.to)) ? { at, aspect } : null;
  };

  return {
    apply(ratio) {
      const now = camera();
      if (!now) return null;
      const aspect = ratio === null ? NATIVE : Math.round(ratio * ONE);
      if (now.aspect !== aspect) memory.write(region, now.at + CAMERA.aspect, new Uint8Array(Uint32Array.of(aspect).buffer));
      return ratio;
    },
  };
}
