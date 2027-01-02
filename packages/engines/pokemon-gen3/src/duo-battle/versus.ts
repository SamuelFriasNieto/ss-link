// Entre jugadores (ADR 0058), quién se ha enfrentado a quién: el juego solo lo lleva de los rivales del lado 0, y aquí los dos ganan
// experiencia. Sale de las órdenes, que los dos ven iguales.

/** Los combatientes del lado 0 son los pares, y los del 1, los impares. Un hueco es el de cada uno en su equipo. */
export class Faced {
  private readonly out: (number | null)[];
  /** De cada combatiente, un bit por cada hueco del otro equipo que ha tenido delante. */
  private readonly met: number[];

  constructor(first: readonly number[]) {
    this.out = [...first];
    this.met = first.map((_, i) => this.opposite(i));
  }

  private against = (battler: number): number[] => this.out.flatMap((_, i) => ((i ^ battler) & 1 ? [i] : []));
  private opposite = (battler: number): number => this.against(battler).reduce((bits, i) => bits | (this.out[i] === null ? 0 : 1 << this.out[i]!), 0);

  /** Sale ese, del hueco que sea. */
  sends(battler: number, slot: number): void {
    if (battler >= this.out.length) return;
    this.out[battler] = slot;
    this.met[battler] = this.opposite(battler);
    for (const i of this.against(battler)) this.met[i] |= 1 << slot;
  }
  /** Ha caído ese: a quiénes ha tenido delante. */
  falls(battler: number): number {
    if (battler >= this.out.length) return 0;
    this.out[battler] = null;
    return this.met[battler];
  }
}
