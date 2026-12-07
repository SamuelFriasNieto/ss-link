/** Pinta los fotogramas del núcleo (RGBA) en el canvas. */
export class Video {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  draw(rgba: Uint8ClampedArray<ArrayBuffer>, width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
  }
}
