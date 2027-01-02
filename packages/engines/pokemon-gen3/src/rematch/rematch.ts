// Volver a combatir contra un entrenador vencido al hablarle (ADR 0071), como en la 4.ª y la 5.ª generación: al acabar su
// frase, el puntero de su guion se lleva a uno nuestro (`script.ts`), que espera la respuesta de la app. Solo se escriben
// datos: ni se cambia código del juego ni se toca la partida. Siempre es con su equipo de la primera vez. Las revanchas del
// PokéNav, que llevan otro, son cosa del juego y van antes: con una pendiente, su guion no llega a la despedida.
import { isUnavailable } from '@ss-link/core';
import type { PartyReader, Rematch, RematchAsk } from '@ss-link/family-pokemon';
import { cartridge, program } from '../game';
import { type Field, readField } from '../overworld/field';
import { type Game, inBlock, partyReader, u32, view } from '../readers';
import { ANSWER, askBlock, BATTLE, BLOCK_AT, BLOCK_SIZE, type Fight, FIGHT, HEADER, MARK, OP } from './script';

/** El intérprete de los guiones: antes de él, si está en marcha; en él, los guiones que esperan debajo y por dónde va. */
const CONTEXT = { status: -8, depth: 0, mode: 1, pointer: 8, stack: 12, stackSize: 20 };
const STOPPED = 2;
/** Espera a que acabe una rutina: un botón, por ejemplo. */
const NATIVE = 2;

const LEADERS = { first: 265, last: 272 };
/** El único líder cuyo guion no empieza por el combate: mira antes en qué punto va la historia, y en este es donde lucha. */
const NORMAN = { map: 0x0801, trainer: 269, turn: 6 };
/** En su guion: bloquear, girarse y copiar la variable. Detrás, un trozo por cada valor: comparar, y saltar si es ese. */
const SWITCH = { start: [OP.lock, OP.faceplayer, OP.copyVar], size: 7, row: 11, rows: 10, value: 3, to: 7 };
/** Delante de su combate va su frase: cargarla y llamar al guion común de los mensajes. */
const SPEECH = 8;

/** Lo que puede hacer un guion después de su última frase. */
const HOPS = 12;
/** Hacia dónde mira cada personaje, en casillas: abajo, arriba, izquierda y derecha. */
const AHEAD = [
  [0, 1],
  [0, -1],
  [-1, 0],
  [1, 0],
];

/** Una conversación: lo que se sabía de él al empezar. Tras la primera victoria se despide igual que siempre. */
interface Talk {
  map: number;
  person: number;
  fight: Fight | null;
  /** Ya se le ha preguntado, o se ha intentado. */
  asked: boolean;
}

export class GameRematch implements Rematch {
  private talk: Talk | null = null;
  /** Si ahora espera alguien. */
  private waiting = false;
  private readonly party: PartyReader;

  constructor(private readonly game: Game) {
    this.party = partyReader(game);
  }

  update(on: boolean): RematchAsk | null {
    this.waiting = false;
    const { scriptContext: context } = this.game.version;
    if (!on || this.byte(context + CONTEXT.status) === STOPPED) {
      this.talk = null;
      return null; // si alguien esperaba, su guion se cansa y sigue como en el juego
    }
    const field = readField(this.game);
    if (!field) return null; // en un combate, la conversación sigue a medias
    const pointer = this.word(context + CONTEXT.pointer);

    const block = view(this.game, BLOCK_AT, HEADER.size);
    const ours = block?.u32(BLOCK_AT + HEADER.mark) === MARK;
    if (ours && pointer >= BLOCK_AT + block.u16(BLOCK_AT + HEADER.from)! && pointer < BLOCK_AT + block.u16(BLOCK_AT + HEADER.to)!) {
      if (block.u8(BLOCK_AT + HEADER.answer) !== 0) return null; // contestado: está saliendo
      this.write(BLOCK_AT + HEADER.beat, Uint8Array.of(1));
      this.waiting = true;
      return { trainer: block.u16(BLOCK_AT + HEADER.trainer)!, leader: block.u16(BLOCK_AT + HEADER.leader) === 1 };
    }

    const talk = this.talkingTo(field);
    if (!talk?.fight || talk.asked || !this.saysGoodbye(pointer)) return null;
    talk.asked = true;
    if (talk.fight.double && !this.canFightTwo()) return null;
    if (!ours && view(this.game, BLOCK_AT, BLOCK_SIZE)?.raw.some(Boolean) !== false) return null; // hay otra cosa en su sitio
    if (this.write(BLOCK_AT, askBlock(pointer, talk.fight))) {
      this.write(context + CONTEXT.pointer, new Uint8Array(Uint32Array.of(BLOCK_AT + HEADER.size).buffer));
      this.write(context + CONTEXT.mode, Uint8Array.of(1));
    }
    return null;
  }

  answer(yes: boolean): void {
    if (!this.waiting) return;
    this.write(BLOCK_AT + HEADER.answer, Uint8Array.of(yes ? ANSWER.yes : ANSWER.no));
    this.waiting = false;
  }

  /** Con quién se habla: el que tiene delante el jugador. */
  private talkingTo({ map, player, objects }: Field): Talk | null {
    const [dx, dy] = AHEAD[player.facing];
    const person = objects.find((o) => o !== player && o.x === player.x + dx && o.y === player.y + dy)?.id;
    if (person === undefined) return null;
    if (this.talk?.person === person && this.talk.map === map) return this.talk;
    const fight = this.fightOf(map, person);
    return (this.talk = { map, person, fight: fight && this.isBeaten(fight.trainer) ? fight : null, asked: false });
  }

  /** El combate que ofrece el guion de ese personaje, o null si no es de los que se pueden repetir. */
  private fightOf(map: number, person: number): Fight | null {
    const { people } = cartridge.events;
    const events = this.word(this.game.version.mapHeader + cartridge.map.events);
    const list = this.word(events + 4 + people.list * 4);
    for (let i = this.byte(events + people.list) - 1; i >= 0; i--) {
      const row = list + i * people.row;
      if (this.byte(row) !== person) continue;
      const script = this.word(row + people.script);
      if (this.byte(script) === OP.trainerBattle) return this.readFight(script, BATTLE.ordinary);
      return map === NORMAN.map ? this.normans(script) : null;
    }
    return null;
  }

  private readFight(at: number, modes: readonly number[]): Fight | null {
    const order = view(this.game, at, FIGHT.size);
    if (order?.u8(at) !== OP.trainerBattle) return null;
    const mode = order.u8(at + FIGHT.mode)!;
    if (!modes.includes(mode)) return null;
    const [trainer, first] = [order.u16(at + FIGHT.trainer)!, order.u32(at + FIGHT.intro)!];
    return {
      trainer,
      leader: trainer >= LEADERS.first && trainer <= LEADERS.last,
      person: order.u16(at + FIGHT.person)!,
      intro: first,
      defeat: mode === BATTLE.noIntro ? first : order.u32(at + FIGHT.defeat)!,
      double: BATTLE.doubles.includes(mode),
    };
  }

  private normans(script: number): Fight | null {
    if (SWITCH.start.some((op, i) => this.byte(script + i) !== op)) return null;
    for (let i = 0; i < SWITCH.rows; i++) {
      const row = script + SWITCH.size + i * SWITCH.row;
      if (this.byte(row) !== OP.compareVar) return null;
      if (this.half(row + SWITCH.value) !== NORMAN.turn) continue;
      const fight = this.readFight(this.word(row + SWITCH.to) + SPEECH, [BATTLE.noIntro]);
      return fight?.trainer === NORMAN.trainer ? fight : null;
    }
    return null;
  }

  private isBeaten(trainer: number): boolean {
    const flag = program.story.trainerFlag + trainer;
    const marks = inBlock(this.game, this.game.version.saveBlock1, program.items.flags.at + (flag >> 3), 1);
    return marks !== null && ((marks.getUint8(0) >> (flag & 7)) & 1) === 1;
  }

  /** Lo mismo que mira el juego antes de un combate de dos contra dos. */
  private canFightTwo(): boolean {
    const team = this.party.read();
    return !isUnavailable(team) && team.mons.filter((m) => !m.egg && m.hp > 0).length >= 2;
  }

  /**
   * Si el guion espera al botón y detrás solo queda soltar a todos y acabar: es su despedida. Con otra cosa detrás, la
   * conversación sigue.
   */
  private saysGoodbye(pointer: number): boolean {
    const { scriptContext: context } = this.game.version;
    if (this.byte(context + CONTEXT.mode) !== NATIVE || this.byte(pointer - 1) !== OP.waitButton) return false;
    let depth = Math.min(this.byte(context + CONTEXT.depth), CONTEXT.stackSize);
    let at = pointer;
    for (let i = 0; i < HOPS; i++) {
      const op = this.byte(at);
      if (op === OP.end) return true;
      if (op === OP.goTo) at = this.word(at + 1);
      else if (op === OP.back && depth > 0) at = this.word(context + CONTEXT.stack + --depth * 4);
      else if (op === OP.release || op === OP.releaseAll || op === OP.closeText) at++;
      else return false;
    }
    return false;
  }

  private word = (address: number) => u32(this.game, address);
  private half = (address: number) => view(this.game, address, 2)?.u16(address) ?? 0;
  private byte = (address: number) => view(this.game, address, 1)?.u8(address) ?? 0;
  private write = (address: number, bytes: Uint8Array) => this.game.memory.write(this.game.region, address, bytes);
}
