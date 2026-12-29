// Volver a combatir contra un entrenador vencido al hablarle (ADR 0071). Después de su frase, el guion del juego espera el
// botón, cierra la ventana y acaba. Ahí se lleva su puntero a un guion nuestro (`script.ts`), que espera la respuesta de la
// app. Solo se escriben datos: ni se cambia código del juego ni se toca la partida.
import type { Memory, MemoryView, Unavailable } from '@ss-link/core';
import type { Rematch, RematchAsk } from '@ss-link/family-pokemon';
import { type FreeArea, freeMemory } from '@ss-link/system-nds';
import type { StoryProgram } from '../game';
import type { Field } from '../overworld/field';
import { flagsAt, readBadges } from '../story/story';
import type { RematchData } from './data';
import { ANSWER, askScript, COMMON, PATIENCE, VARS } from './script';

/**
 * Desde el final de la memoria libre: justo debajo del bloque de hablar con los amigos (0x8000, `interaction.ts`), que es el
 * más bajo de los del motor.
 */
export const FROM_END = 0x8100;
const BLOCK_SIZE = 0x100;
/** Delante del guion: la marca, a quién se pregunta y dónde espera. Así se reconoce el de un estado guardado. */
const HEADER = { mark: 0, trainer: 4, leader: 6, from: 8, to: 10, size: 16 };
const MARK = 0x31544d52; // RMT1

/** El guion en marcha (`TaskManager`, `ScriptEnvironment` y `ScriptContext` de pret). */
const TASK_ENV = 12;
const ENV = { size: 0x44, mark: 222271, number: 10, context: 0x38 };
const POINTER = 8;

/** Los guiones de los entrenadores corrientes, comunes a todos los mapas: uno por entrenador, y otro por el segundo de una pareja. */
const FIRST = 3000;
const SECOND = 5000;
const AFTER = 7000;

export interface RematchDeps {
  program: StoryProgram & FreeArea;
  data: RematchData;
  memory: Memory;
  region: string;
  /** El mapa en marcha. */
  field(): Field | null;
  /** Dónde está la partida. */
  save(): number | null;
}

/** Una conversación: lo que se sabía de él al empezar. Tras la primera victoria su frase es la misma, y ahí no se pregunta. */
interface Talk extends RematchAsk {
  env: number;
  number: number;
  map: number;
  beaten: boolean;
  /** Ya se le ha preguntado, o se ha intentado. */
  asked: boolean;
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
    const field = this.deps.field();
    if (!field) return null; // en un combate, la conversación sigue a medias
    if (!field.task) {
      this.talk = null;
      return null;
    }
    const env = this.word(field.task + TASK_ENV);
    const script = env ? this.read(env, ENV.size) : null;
    if (!env || script?.u32(env) !== ENV.mark) return null;
    const pointerAt = script.u32(env + ENV.context)! + POINTER;
    const pointer = this.word(pointerAt);
    const box = this.box();
    if (!pointer || box === null) return null;

    const block = this.read(box, HEADER.size);
    const ours = block?.u32(box + HEADER.mark) === MARK;
    if (ours && pointer >= box + block.u16(box + HEADER.from)! && pointer < box + block.u16(box + HEADER.to)!) {
      const vars = env + this.deps.data.vars;
      if (this.read(vars + VARS.answer * 2, 2)?.u16(vars + VARS.answer * 2) !== 0) return null; // contestado: está saliendo
      this.write(vars + VARS.left * 2, PATIENCE);
      this.waiting = vars + VARS.answer * 2;
      return { trainer: block.u16(box + HEADER.trainer)!, leader: block.u16(box + HEADER.leader) === 1 };
    }

    const talk = this.talkingTo(field.map, env, script.u16(env + ENV.number)!);
    if (!talk?.beaten || talk.asked) return null;
    const close = this.farewell(pointer);
    if (close === null) return null;
    talk.asked = true;
    if (!ours && this.read(box, BLOCK_SIZE)?.raw.some(Boolean) !== false) return null; // hay otra cosa en su sitio
    const { bytes, asking } = askScript(this.deps.data, box + HEADER.size, close, talk);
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

  /** Con quién se habla en ese guion, o null si no es un entrenador que se pueda repetir. */
  private talkingTo(map: number, env: number, number: number): Talk | null {
    if (this.talk?.env === env && this.talk.number === number && this.talk.map === map) return this.talk;
    this.talk = null;
    const leader = this.deps.data.leaders.find(([m, script]) => m === map && script === number);
    if (!leader && (number < FIRST || number >= AFTER)) return null;
    const trainer = leader?.[2] ?? number - (number < SECOND ? FIRST : SECOND) + 1;
    const beaten = leader ? this.hasBadge(leader[3]) : this.isBeaten(trainer);
    return (this.talk = { env, number, map, trainer, leader: !!leader, beaten, asked: false });
  }

  /** Lo que mira el guion de un líder. */
  private hasBadge(bit: number): boolean {
    const { program } = this.deps;
    const save = this.deps.save();
    if (save === null) return false;
    const at = save + program.profile.at;
    return ((readBadges(program, (offset) => this.byte(at + offset)) >> bit) & 1) === 1;
  }

  private isBeaten(trainer: number): boolean {
    const { program } = this.deps;
    const save = this.deps.save();
    const flag = program.trainerFlagBase + trainer;
    if (save === null || flag >= program.varsFlags.flags) return false;
    return ((this.byte(save + flagsAt(program) + (flag >> 3)) >> (flag & 7)) & 1) === 1;
  }

  /**
   * Si el guion está en su despedida («esperar botón, cerrar ventana, soltar a todos, fin»), dónde está el cerrar. El
   * puntero va en el esperar, o ya detrás de él. Con otra cosa detrás no lo es: la conversación sigue.
   */
  private farewell(pointer: number): number | null {
    const { waitButton, closeMsg } = this.deps.data.ops;
    const first = this.half(pointer);
    const close = first === waitButton ? pointer + 2 : pointer;
    const orders = [waitButton, closeMsg, COMMON.releaseAll, COMMON.end];
    return orders.every((order, i) => this.half(close - 2 + i * 2) === order) ? close : null;
  }

  private box(): number | null {
    const free = freeMemory((address) => this.word(address), this.deps.program);
    const box = ((free?.to ?? 0) - FROM_END) & ~0xf;
    return free && box >= free.from ? box : null;
  }

  private read = (address: number, length: number): MemoryView | null => this.deps.memory.read(this.deps.region, { address, length });
  private word = (address: number): number | null => this.read(address, 4)?.u32(address) ?? null;
  private half = (address: number): number | null => this.read(address, 2)?.u16(address) ?? null;
  private byte = (address: number): number => this.read(address, 1)?.u8(address) ?? 0;
  private write = (address: number, value: number) => this.deps.memory.write(this.deps.region, address, new Uint8Array(Uint16Array.of(value).buffer));
}
