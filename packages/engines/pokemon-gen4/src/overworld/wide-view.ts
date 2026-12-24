// La panorámica (ADR 0064): la cámara del mapa abarca más a lo ancho. El juego dibuja lo que hay a los lados, y la imagen
// sale apretada; la ensancha quien la enseña. Solo se cambian datos: la proporción de la cámara, que el juego usa cada
// vez que prepara su matriz, y la matriz que ya tiene preparada, porque en HG/SS y Platino solo lo hace al entrar en el mapa.
import type { Memory, WideView } from '@ss-link/core';
import { CodeFinder } from '@ss-link/system-nds';
import type { FieldProgram } from '../game';
import { findAlternative } from '../patterns';
import { CAMERA } from './field';
import type { FieldWatch } from './field-watch';
import { CODE_PART } from './game-code';

/** El final de `Camera_ApplyPerspectiveType`, que empieza leyendo dónde está `NNS_G3dGlb.projMtx`. */
const APPLY = [{ print: '4809 425a .... 1c20 .... .... 4907 2050 6fca 3544 4382 67ca 2001 7028', reads: 0 }];
/** En la matriz: cuánto se aprieta a lo ancho y a lo alto, y las marcas de lo que ya se ha calculado con ella. */
const MATRIX = { size: 0xf8, across: 0, down: 20, flags: 0xf4 };
/** Las que quita el juego al cambiar la matriz: sus inversas ya no valen. */
const INVERSES = 0x50;
/** 4/3 en `fx32`, como lo escribe el juego. */
const NATIVE = 0x1555;
/** Lo más ancho que se reconoce como puesto por la app (también en un estado de guardado). */
const WIDEST = 0x2000;

export function createWideView(memory: Memory, region: string, data: FieldProgram, watch: FieldWatch): WideView {
  /** Dónde está la matriz; undefined: aún no se ha buscado. Null: en esta versión no aparece. */
  let matrix: number | null | undefined;
  const findMatrix = () => {
    const view = memory.read(region, CODE_PART);
    const code = view && new CodeFinder(view);
    const found = code && findAlternative(code, APPLY);
    return found ? code.pointerAt(found.at) : null;
  };
  const write = (address: number, value: number) => memory.write(region, address, new Uint8Array(Uint32Array.of(value).buffer));

  return {
    apply(ratio) {
      const field = watch.read();
      if (!field?.camera) return null;
      const now = field.camera.aspect;
      // En el Subsuelo, el mapa se dibuja en la pantalla táctil.
      const wanted = ratio === null || data.undergroundMaps?.includes(field.map) ? null : ratio;
      const aspect = wanted === null ? NATIVE : Math.round(wanted * 0x1000);
      if (now === aspect) return wanted;
      if (now < NATIVE || now > WIDEST) return null;

      // Con el mapa en marcha, el código del juego ya está en su sitio: se busca una vez.
      if (matrix === undefined) matrix = findMatrix();
      const view = matrix ? memory.read(region, { address: matrix, length: MATRIX.size }) : null;
      if (!matrix || !view) return null;
      const [across, down] = [view.u32(matrix + MATRIX.across)! | 0, view.u32(matrix + MATRIX.down)! | 0];
      // Al entrar en un mapa, la matriz puede ser aún la de lo que había antes.
      if (across <= 0 || Math.abs((across * now) / 0x1000 - down) > 0x10) return null;
      write(matrix + MATRIX.across, Math.round((down * 0x1000) / aspect));
      write(matrix + MATRIX.flags, view.u32(matrix + MATRIX.flags)! & ~INVERSES);
      write(field.cameraAt + CAMERA.aspect, aspect);
      return wanted;
    },
  };
}
