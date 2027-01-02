// Volver a combatir contra un entrenador vencido al hablarle (ADR 0071). Aquí el guion no se desvía, como en DS: mientras el vencido
// dice su frase, se pone un evento nuestro como quien ha abierto el suyo, y el juego pasa solo a él cuando el guion acaba. El jugador
// no llega a moverse, y del guion no se repite nada: ni la marca de vencido, ni la medalla, ni la MT.
import { type Unavailable, unavailable } from '@ss-link/core';
import { decodePartyPk6, type Rematch, type RematchAsk } from '@ss-link/family-pokemon';
import { ArmFinder, controlMemory, OwnMemory } from '@ss-link/system-3ds';
import { EVENTS } from '../duo-battle/functions';
import type { Field } from '../overworld/field';
import { bytes, flagReader, follow, type Game, pokemon, readProgram, started, teamSlots } from '../readers';
import { type Leader, type Repeatable, REPEATABLE } from './leaders';
import { ANSWER, BATTLE, BOX, buildRematch, OWN, PATIENCE, PLACES } from './program';

/** Los guiones de los entrenadores corrientes: a estos números se les suma el del entrenador. El otro es del segundo de una pareja. */
const [FIRST, SECOND, AFTER] = [3000, 5000, 7000];
/** Lo hondo que puede estar el guion: un evento abre otro. */
const DEPTH = 8;
const DOUBLE = 1;

export interface RematchDeps {
  /** Dónde acaba el programa. Undefined mientras se lee la ROM, y null si no cuadra. */
  end(): number | null | undefined;
  field(): Field | null;
  /** Qué combate es el de ese entrenador: 0, individual; 1, doble. Undefined mientras se lee; null, si no se sabe. */
  rule(trainer: number): number | null | undefined;
  /** Hay un combate. */
  fighting(): boolean;
}

/** Una conversación. `beaten`: si ya estaba vencido al empezarla; tras la primera victoria no se pregunta. */
interface Talk {
  event: number;
  trainer: number;
  leader: Leader | undefined;
  beaten: boolean;
  /** Lo nuestro ya está puesto detrás. */
  placed: boolean;
}

const words = (...values: number[]) => new Uint8Array(Uint32Array.from(values, (v) => v >>> 0).buffer);
const same = (a: Uint8Array | null, b: Uint8Array): boolean => a?.length === b.length && a.every((v, i) => v === b[i]);

export class GameRematch implements Rematch {
  private talk: Talk | null = null;
  /** Alguien espera la respuesta. */
  private waiting = false;
  private own: OwnMemory | null = null;
  private readonly program: Game['version']['program'];
  private readonly repeatable: Repeatable;
  private code: ReturnType<typeof buildRematch> | null | undefined;

  constructor(
    private readonly game: Game,
    private readonly deps: RematchDeps,
  ) {
    this.program = game.version.program;
    this.repeatable = REPEATABLE[game.version.programId];
  }

  update(on: boolean): RematchAsk | null | Unavailable {
    const was = this.waiting;
    this.waiting = false;
    if (!on) {
      if (was || this.talk?.placed) this.box(BOX.answer, ANSWER.over);
      this.talk = null;
      return null;
    }
    if (this.code === null || this.deps.end() === null || started(this.game) === 'other') return unavailable(this.game.texts.cannotRead);
    const field = this.deps.field();
    if (!field) {
      if (this.deps.fighting()) this.giveUp();
      return null;
    }
    if (field.event === PLACES.event) return this.ask(field, was);
    const opener = field.event ? this.openerOf(field.event) : null;
    if (!opener) this.talk = null;
    if (!opener || opener.ours) return null;
    // Con lo nuestro quitado, es otra conversación, aunque el juego la haya puesto en el mismo sitio.
    if (this.talk?.event !== opener.event || this.talk.placed) this.talk = this.talkingTo(field.map, opener.event);
    if (this.talk?.beaten) this.talk.placed = this.place(this.talk, field.map);
    return null;
  }

  answer(yes: boolean): void {
    if (!this.waiting) return;
    this.box(BOX.answer, yes ? ANSWER.yes : ANSWER.over);
    this.waiting = false;
  }

  /** El guion ha acabado, y lo nuestro espera. `was`: ya se estaba preguntando. */
  private ask(field: Field, was: boolean): RematchAsk | null {
    const at = PLACES.box;
    const box = bytes(this.game, at, BOX.size);
    if (!box) return null;
    const view = new DataView(box.buffer, box.byteOffset);
    const word = (offset: number) => view.getUint32(offset, true);
    if (word(BOX.answer) !== ANSWER.none) return null; // contestado: está saliendo
    if (word(BOX.map) !== field.map || (!was && !this.isAble())) {
      this.box(BOX.answer, ANSWER.over); // el guion le ha llevado a otro sitio, o no puede con ese combate
      return null;
    }
    this.box(BOX.left, PATIENCE);
    this.waiting = true;
    return { trainer: word(BOX.trainer), leader: word(BOX.leader) === 1 };
  }

  /**
   * Un combate a mitad de la conversación es el que tenía pendiente el juego, el del PokéNav en Rubí Omega: detrás de él no se pregunta.
   * Se mira en la memoria, y no en `talk`, por si viene de un estado guardado. En el nuestro ya está contestado.
   */
  private giveUp(): void {
    if (this.word(PLACES.box + BOX.answer) === ANSWER.none) this.box(BOX.answer, ANSWER.over);
  }

  /** El evento del guion en marcha, que es el primero que se abrió, y si detrás está ya el nuestro. Null si no hay un guion. */
  private openerOf(event: number): { event: number; ours: boolean } | null {
    for (let i = 0; i < DEPTH; i++) {
      const parent = this.word(event + this.program.event.parent);
      if (parent === null) return null;
      if (parent === 0 || parent === PLACES.event) return { event, ours: parent !== 0 };
      event = parent;
    }
    return null;
  }

  /** Con quién se habla, o null si no es un entrenador que se pueda repetir. */
  private talkingTo(map: number, event: number): Talk | null {
    const { kind, id } = this.script() ?? { kind: 0, id: 0 };
    const leader = kind === this.program.scripts.ofMap ? this.repeatable.leaders.find((l) => l.map === map && l.script === id) : undefined;
    if (!leader && (kind !== this.program.scripts.common || id < FIRST || id >= AFTER)) return null;
    const trainer = leader?.trainer ?? id - (id < SECOND ? FIRST : SECOND);
    if (this.repeatable.story.includes(trainer)) return null;
    return { event, trainer, leader, beaten: leader ? this.hasBadge(leader) : this.isBeaten(trainer), placed: false };
  }

  /** El guion en marcha: de cuáles es y su número. */
  private script(): { kind: number; id: number } | null {
    const { at, running, data, kind, number } = this.program.scripts;
    let where = follow(this.game, this.game.version.gamePointer);
    for (const next of [at, running, data]) where = where && follow(this.game, where + next);
    const about = where && bytes(this.game, where + kind, number + 4 - kind);
    return about ? { kind: about[0], id: new DataView(about.buffer, about.byteOffset).getUint32(number - kind, true) } : null;
  }

  private isBeaten = (trainer: number): boolean => flagReader(this.game)?.(this.program.story.trainerFlag + trainer) ?? false;

  private hasBadge({ badge }: Leader): boolean {
    const at = started(this.game);
    const data = typeof at === 'number' ? follow(this.game, at + this.program.gameData) : null;
    const badges = data && bytes(this.game, data + this.program.story.blocks.misc.memory + this.program.story.badges, 1)?.[0];
    return (((badges || 0) >> badge) & 1) === 1;
  }

  /** Para un combate doble hacen falta dos que puedan luchar: lo mira el guion del juego, y aquí no hay guion. */
  private isAble(): boolean {
    if (bytes(this.game, PLACES.battle + BATTLE.rule, 1)?.[0] !== DOUBLE) return true;
    const at = started(this.game);
    const party = typeof at === 'number' ? follow(this.game, at + this.program.party) : null;
    const mons = ((party && teamSlots(this.game, party)) || []).map((slot) => pokemon(this.game, slot)).map((raw) => raw && decodePartyPk6(raw));
    return mons.filter((mon) => mon && !mon.egg && mon.hp > 0).length >= 2;
  }

  /** Pone lo nuestro detrás del guion. False si aún no se puede. */
  private place({ event, trainer, leader }: Talk, map: number): boolean {
    const rule = this.deps.rule(trainer);
    if (typeof rule !== 'number' || rule > DOUBLE || !this.ready()) return false;
    const battle = new Uint8Array(BATTLE.size);
    const view = new DataView(battle.buffer);
    view.setUint8(BATTLE.rule, rule);
    view.setUint16(BATTLE.trainer, trainer, true);
    for (const at of [BATTLE.scene, BATTLE.music]) view.setUint8(at, leader ? this.repeatable.scene + leader.badge : 0);
    const ours = new Uint8Array(this.program.event.size);
    ours.set(words(PLACES.functions));
    const box = words(ANSWER.none, PATIENCE, trainer, leader ? 1 : 0, map);
    return (
      this.write(PLACES.box, box) &&
      this.write(PLACES.battle, battle) &&
      this.write(PLACES.event, ours) &&
      this.write(event + this.program.event.parent, words(PLACES.event))
    );
  }

  /** Lo nuestro está en el juego. La memoria se le pide a la consola la primera vez, y tarda unos fotogramas. */
  private ready(): boolean {
    if (this.code === undefined) this.find();
    if (!this.code || !this.own?.ready()) return false;
    const pieces = [
      { address: PLACES.code, bytes: this.code.code },
      { address: PLACES.functions, bytes: this.code.functions },
    ];
    const { memory, region } = this.game;
    return pieces.every((p) => same(bytes(this.game, p.address, p.bytes.length), p.bytes)) || memory.writeCode(region, pieces);
  }

  private find(): void {
    const { memory, region, version } = this.game;
    const end = this.deps.end();
    if (typeof end !== 'number' || !this.word(this.program.start)) return; // la consola aún no lo ha cargado
    const view = readProgram(this.game, end);
    if (!view) return;
    const finder = new ArmFinder(view);
    const [trainerEvent, reserve] = [finder.only(EVENTS[this.game.version.programId].make), controlMemory(finder)];
    this.code = trainerEvent !== null && reserve !== null ? buildRematch(trainerEvent) : null;
    if (reserve !== null) this.own = new OwnMemory(memory, region, { site: version.loopSite, to: version.loopStep, block: end }, { ...OWN, func: reserve });
  }

  private box = (field: number, value: number): boolean => this.write(PLACES.box + field, words(value));
  private word = (address: number): number | null => this.game.memory.read(this.game.region, { address, length: 4 })?.u32(address) ?? null;
  private write = (address: number, value: Uint8Array): boolean => this.game.memory.write(this.game.region, address, value);
}
