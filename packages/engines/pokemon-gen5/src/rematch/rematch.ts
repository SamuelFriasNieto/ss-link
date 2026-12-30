// Volver a combatir contra un entrenador vencido al hablarle (ADR 0071), como en la 4.ª generación: al acabar su frase, el
// puntero de su guion se lleva a uno nuestro (`script.ts`), que espera la respuesta de la app. Solo se escriben datos: ni se
// cambia código del juego ni se toca la partida.
import { type Memory, type MemoryView, type Unavailable, unavailable } from '@ss-link/core';
import type { Rematch, RematchAsk } from '@ss-link/family-pokemon';
import { blockAt } from '../duo-battle/duel';
import { program } from '../game';
import { LEADERS } from '../games/bw/rematch';
import type { Field } from '../overworld/field';
import type { Texts } from '../texts';
import { ANSWER, askScript, type Orders, ORDERS, PATIENCE, VARS } from './script';

/** Un líder: su mapa, el guion que se abre al hablarle, su entrenador y la medalla que dice que está vencido. */
export interface Leader {
  map: number;
  script: number;
  trainer: number;
  badge: number;
  /** En qué juego, si solo está en uno. */
  game?: string;
  /** Solo si esa variable de la partida vale eso. */
  only?: readonly [variable: number, value: number];
}

const BLOCK_SIZE = 0x140;
/** Delante del guion: la marca, a quién se pregunta y dónde espera. Así se reconoce el de un estado guardado. */
const HEADER = { mark: 0, trainer: 4, leader: 6, from: 8, to: 10, size: 16 };
const MARK = 0x35544d52; // RMT5

/** El evento de un guion, sus datos y su intérprete (`overworld/talk.ts`). */
const EVENT = { parent: 0x00, work: 0x0c };
const WORK = { script: 0x00, holder: 0x04 };
const SCRIPT = { mark: 0x3643f, number: 0x04, vars: 0x7c };
const HOLDER_VM = 0x04;
const VM_POINTER = 0x14;

/** Los guiones de los entrenadores corrientes: a estos números se les suma el del entrenador. El otro es del segundo de una pareja. */
const FIRST = 3000;
const SECOND = 5000;
const AFTER = 7000;
/** Los saltos que puede haber entre cerrar la ventana y el final. */
const HOPS = 8;

export interface RematchDeps {
  memory: Memory;
  region: string;
  /** El juego de la versión: `white` o `black`. */
  gameId: string;
  /** El mapa en marcha. */
  field(): Field | null;
  /** Dónde está la partida. */
  save(): number | null;
  /** Qué número lleva cada orden en esta ROM. Null si no se reconocen; `undefined`, mientras se lee. */
  orders(): Orders | null | undefined;
  texts: Texts;
}

/** Una conversación: lo que se sabía de él al empezar. Tras la primera victoria, un médico se despide igual que siempre. */
interface Talk extends RematchAsk {
  script: number;
  number: number;
  map: number;
  beaten: boolean;
  /** Ya se le ha preguntado, o se ha intentado. */
  asked: boolean;
}

/** Dónde va lo nuestro: justo debajo del bloque de los combates en pareja, que es el más bajo de los del motor. */
export function placeOf(u32: (address: number) => number): number | null {
  const next = blockAt(u32);
  const at = (next ?? 0) - BLOCK_SIZE;
  return next !== null && at >= u32(program.map.freeFrom) ? at : null;
}

export class GameRematch implements Rematch {
  private talk: Talk | null = null;
  /** Dónde se escribe la respuesta, si ahora espera alguien. */
  private waiting: number | null = null;

  constructor(private readonly deps: RematchDeps) {}

  update(on: boolean): RematchAsk | null | Unavailable {
    this.waiting = null;
    if (!on) {
      this.talk = null;
      return null; // si alguien esperaba, su guion se cansa y sigue como en el juego
    }
    const orders = this.deps.orders();
    if (!orders) return orders === null ? unavailable(this.deps.texts.unknownVersion) : null;
    const field = this.deps.field();
    if (!field) return null; // en un combate, la conversación sigue a medias
    if (!field.event) {
      this.talk = null;
      return null;
    }
    const running = this.scriptOf(field.event) ?? this.scriptOf(this.word(field.event + EVENT.parent));
    if (!running) return null;
    const { script, pointerAt } = running;
    const pointer = this.word(pointerAt);
    const box = placeOf(this.word);
    if (!pointer || box === null) return null;

    const block = this.read(box, HEADER.size);
    const ours = block?.u32(box + HEADER.mark) === MARK;
    if (ours && pointer >= box + block.u16(box + HEADER.from)! && pointer < box + block.u16(box + HEADER.to)!) {
      const vars = script + SCRIPT.vars;
      if (this.half(vars + VARS.answer * 2) !== 0) return null; // contestado: está saliendo
      this.write(vars + VARS.left * 2, PATIENCE);
      this.waiting = vars + VARS.answer * 2;
      return { trainer: block.u16(box + HEADER.trainer)!, leader: block.u16(box + HEADER.leader) === 1 };
    }

    const talk = this.talkingTo(field.map, script, this.word(script + SCRIPT.number));
    if (!talk?.beaten || talk.asked) return null;
    const close = this.farewell(pointer);
    if (close === null) return null;
    talk.asked = true;
    if (!ours && this.read(box, BLOCK_SIZE)?.raw.some(Boolean) !== false) return null; // hay otra cosa en su sitio
    const { bytes, asking } = askScript(orders, box + HEADER.size, close, talk);
    const out = new Uint8Array(HEADER.size + bytes.length);
    new Uint16Array(out.buffer, 0, 6).set([MARK & 0xffff, MARK >>> 16, talk.trainer, +talk.leader, asking.from - box, asking.to - box]);
    out.set(bytes, HEADER.size);
    const { memory, region } = this.deps;
    if (memory.write(region, box, out)) memory.write(region, pointerAt, new Uint8Array(Uint32Array.of(box + HEADER.size).buffer));
    return null;
  }

  answer(yes: boolean): void {
    if (this.waiting === null) return;
    this.write(this.waiting, yes ? ANSWER.yes : ANSWER.no);
    this.waiting = null;
  }

  /** El guion de ese evento y dónde lleva su puntero, o null si no es de un guion. */
  private scriptOf(event: number): { script: number; pointerAt: number } | null {
    const work = event && this.word(event + EVENT.work);
    const script = work && this.word(work + WORK.script);
    if (!script || this.word(script) !== SCRIPT.mark) return null;
    const holder = this.word(work + WORK.holder);
    const vm = holder && this.word(holder + HOLDER_VM);
    return vm ? { script, pointerAt: vm + VM_POINTER } : null;
  }

  /** Con quién se habla en ese guion, o null si no es un entrenador que se pueda repetir. */
  private talkingTo(map: number, script: number, number: number): Talk | null {
    if (this.talk?.script === script && this.talk.number === number && this.talk.map === map) return this.talk;
    this.talk = null;
    const leader = LEADERS.find((l) => l.map === map && l.script === number && (!l.game || l.game === this.deps.gameId));
    if (!leader && (number < FIRST || number >= AFTER)) return null;
    const trainer = leader?.trainer ?? number - (number < SECOND ? FIRST : SECOND);
    return (this.talk = { script, number, map, trainer, leader: !!leader, beaten: leader ? this.hasWonBadge(leader) : this.isBeaten(trainer), asked: false });
  }

  /** Lo que mira el guion de un líder. */
  private hasWonBadge({ badge, only }: Leader): boolean {
    const save = this.deps.save();
    if (save === null) return false;
    const { vars, badges } = program.story;
    if (only && this.half(save + vars.at + (only[0] - vars.first) * 2) !== only[1]) return false;
    return ((this.byte(save + badges) >> badge) & 1) === 1;
  }

  private isBeaten(trainer: number): boolean {
    const save = this.deps.save();
    const flag = program.story.trainerFlag + trainer;
    if (save === null || flag >= program.items.flags) return false;
    return ((this.byte(save + program.save.flags + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  }

  /**
   * Si el guion está en su despedida («esperar botón, cerrar ventana» y el final), dónde está el cerrar. El puntero va en el
   * esperar, o ya detrás de él. El final es volver al guion que lo llamó, en los corrientes, o soltar a todos y acabar, en los
   * líderes. Con otra cosa detrás no es la despedida: la conversación sigue.
   */
  private farewell(pointer: number): number | null {
    const close = this.half(pointer) === ORDERS.waitButton ? pointer + 2 : pointer;
    if (this.half(close - 2) !== ORDERS.waitButton || this.half(close) !== ORDERS.closeMsg) return null;
    let at = close + 2;
    for (let i = 0; i < HOPS && this.half(at) === ORDERS.goTo; i++) at += 6 + (this.word(at + 2) | 0);
    if (this.half(at) === ORDERS.back) return close;
    return [ORDERS.release, ORDERS.popMusic, ORDERS.end].every((order, i) => this.half(at + i * 2) === order) ? close : null;
  }

  private read = (address: number, length: number): MemoryView | null => this.deps.memory.read(this.deps.region, { address, length });
  private word = (address: number): number => this.read(address, 4)?.u32(address) ?? 0;
  private half = (address: number): number => this.read(address, 2)?.u16(address) ?? 0;
  private byte = (address: number): number => this.read(address, 1)?.u8(address) ?? 0;
  private write = (address: number, value: number) => this.deps.memory.write(this.deps.region, address, new Uint8Array(Uint16Array.of(value).buffer));
}
