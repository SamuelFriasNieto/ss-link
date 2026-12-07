import type { VideoFrame } from '@ss-link/core';

/** Buzón de un solo hueco: si la ventana va más lenta que el motor, los fotogramas no se acumulan. */
export class FrameMailbox {
  private frame: VideoFrame | null = null;

  put(frame: VideoFrame): void {
    this.frame = frame;
  }

  take(): VideoFrame | null {
    const f = this.frame;
    this.frame = null;
    return f;
  }
}
