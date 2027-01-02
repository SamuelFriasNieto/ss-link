import type { VideoFrame } from '@ss-link/core';

/** Buzón de un solo hueco: si la ventana va más lenta que el motor, los fotogramas no se acumulan. */
export class FrameMailbox {
  private held: VideoFrame | 'repeated' | null = null;

  put(frame: VideoFrame): void {
    this.held = frame;
  }

  /** El juego sigue enseñando la última. Si esa aún no ha salido, es la que tiene que salir. */
  repeat(): void {
    this.held ??= 'repeated';
  }

  take(): VideoFrame | 'repeated' | null {
    const f = this.held;
    this.held = null;
    return f;
  }
}
