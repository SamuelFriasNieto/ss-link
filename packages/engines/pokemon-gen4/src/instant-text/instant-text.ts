// El texto de golpe (ADR 0068): decide cuándo cambiar el código del juego y le deja el dato. Se mira en cada fotograma
// cómo está el juego en vez de fiarse de lo que se hizo: un estado guardado o un reinicio lo cambian.
import { type Memory, MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import type { InstantText } from '@ss-link/family-pokemon';
import { CodeFinder, type Overlay } from '@ss-link/system-nds';
import { type FreeArea, freeMemory } from '../overworld/game-call';
import { BLOCK_SIZE, buildHook, DATA_AT, findText, MARK, type TextHook, type TextSite } from './code';

/** Si el emulador no puede cambiar el código, cuántas llamadas se espera para volver a intentarlo: cada vez es una pausa. */
const RETRY_AFTER = 60;
/**
 * Desde el final de la memoria libre. Por encima van el tope de nivel y los demás bloques del motor (0x7a20), y por
 * debajo, desde 0x8000, el de hablar con los amigos (`interaction.ts`).
 */
export const FROM_END = 0x7c00;

const NOT_HERE = 'Esta versión del juego no permite el texto instantáneo';
const NO_ROOM = 'No queda sitio en la memoria del juego para el texto instantáneo';

export interface InstantTextDeps {
  program: FreeArea;
  memory: Memory;
  region: string;
  /** El código principal de esta ROM, o null si no se puede leer. */
  code(): Promise<Overlay | null>;
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const CODE_FROM = DATA_AT + 4;

export class GameInstantText implements InstantText {
  private site: TextSite | 'reading' | null = 'reading';
  private hook: TextHook | null = null;
  private retryIn = 0;

  constructor(private readonly deps: InstantTextDeps) {
    deps.code().then(
      (code) => (this.site = code && findText(code)),
      () => (this.site = null),
    );
  }

  apply(on: boolean): true | Unavailable {
    const { site } = this;
    if (site === 'reading') return true; // es leer un archivo: aún no hay ni textos
    if (!site) return unavailable(NOT_HERE);
    const now = this.read(site.at, site.game.length);
    if (!now) return true;
    const untouched = same(now, site.game);
    if (!on && untouched) return true;

    const free = freeMemory((address) => this.word(address), this.deps.program);
    const base = ((free?.to ?? 0) - FROM_END) & ~0xf;
    if (!free || base < free.from) return true; // el juego aún está arrancando
    if (this.hook?.block.address !== base) this.hook = buildHook(site, base);
    const { hook } = this;
    const ours = same(now, hook.site.bytes);
    // Ni lo del juego ni un salto nuestro, de esta versión de la app o de otra: todavía no ha cargado su código.
    if (!untouched && !ours && !this.jumpsInto(site.at, now, free)) return true;

    const block = this.read(base, BLOCK_SIZE);
    if (!block) return true;
    const whole = this.word(base) === MARK && same(block.subarray(CODE_FROM), hook.block.bytes.subarray(CODE_FROM));
    if (ours && whole) {
      if (this.word(base + DATA_AT) !== Number(on)) this.deps.memory.write(this.deps.region, base + DATA_AT, data(on));
      return true;
    }
    if (!on) return this.writeCode([{ address: site.at, bytes: site.game }]), true;
    if (this.word(base) !== MARK && block.some((b) => b !== 0)) return unavailable(NO_ROOM);
    const bytes = hook.block.bytes.slice();
    bytes.set(data(true), DATA_AT);
    this.writeCode([{ address: base, bytes }, hook.site]);
    return true;
  }

  private writeCode(pieces: Parameters<Memory['writeCode']>[1]): void {
    if (this.retryIn > 0) return void this.retryIn--;
    this.retryIn = this.deps.memory.writeCode(this.deps.region, pieces) ? 0 : RETRY_AFTER;
  }

  /** Una llamada que cae en la memoria libre: el juego no tiene ninguna. */
  private jumpsInto(at: number, bytes: Uint8Array, free: { from: number; to: number }): boolean {
    const to = new CodeFinder(new MemoryView({ name: 'call', base: at, size: bytes.length }, bytes)).callAt(at);
    return to !== null && to >= free.from && to < free.to;
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
  private word = (address: number): number | null => this.deps.memory.read(this.deps.region, { address, length: 4 })?.u32(address) ?? null;
}

const data = (on: boolean) => new Uint8Array(Uint32Array.of(Number(on)).buffer);
