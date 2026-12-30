// Monta un guion con las órdenes del propio juego, para la memoria libre (ADR 0071). En la 4.ª y la 5.ª generación las
// órdenes son de 16 bits y los saltos se escriben igual: solo cambia qué número lleva cada una.

/** Los números de las dos órdenes que saltan: siempre, y según la última comparación. */
export interface JumpOrders {
  goTo: number;
  goToIf: number;
}

/** Cómo salió la última comparación, para `goToIf`. */
export const WHEN = { less: 0, equal: 1, notEqual: 5 };

/** Órdenes con sus saltos, que son relativos a lo que va detrás de ellos: a una etiqueta o a una dirección. */
export class ScriptOrders {
  private readonly bytes: number[] = [];
  private readonly labels = new Map<string, number>();
  private readonly jumps: { at: number; to: string | number }[] = [];
  constructor(
    private readonly base: number,
    private readonly orders: JumpOrders,
  ) {}

  add(...words: number[]): this {
    for (const w of words) this.bytes.push(w & 0xff, w >> 8);
    return this;
  }
  raw(bytes: readonly number[]): this {
    this.bytes.push(...bytes);
    return this;
  }
  label(name: string): this {
    this.labels.set(name, this.bytes.length);
    return this;
  }
  goTo = (to: string | number) => this.add(this.orders.goTo).jump(to);
  goToIf = (condition: number, to: string | number) => this.add(this.orders.goToIf).raw([condition]).jump(to);
  // oxlint-disable-next-line no-unused-private-class-members -- goTo y goToIf la llaman al final de una cadena, y oxlint no lo ve
  private jump(to: string | number): this {
    this.jumps.push({ at: this.bytes.length, to });
    return this.raw([0, 0, 0, 0]);
  }
  at = (name: string) => this.base + this.labels.get(name)!;
  build(): Uint8Array {
    const out = Uint8Array.from(this.bytes);
    const view = new DataView(out.buffer);
    for (const { at, to } of this.jumps) view.setInt32(at, (typeof to === 'string' ? this.at(to) : to) - (this.base + at + 4), true);
    return out;
  }
}
