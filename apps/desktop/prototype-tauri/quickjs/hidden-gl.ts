// PROTOTIPO (#544). OpenGL lo abre y lo usa Rust (src-tauri/src/gl.rs). Aquí solo queda lo que mira emulator.ts: si este equipo
// puede, y si el núcleo dibuja con él.
import { native } from './globals';

export class HiddenGl {
  constructor() {
    native.openGl();
  }
  get active(): boolean {
    return native.usesGl();
  }
}
