// Hablar con un amigo (ADR 0058). Al pulsar A ante un personaje, el juego abre el evento de su guion. El de los nuestros está
// vacío y acaba en seguida: se le cambia la función del evento por una espera nuestra (`Room.hold`), y al soltarla sigue con la
// suya. Así el jugador queda parado con lo que ya hace el juego, sin cambiar su código.
//
// Hay tres casos en los que se abre el evento que toca con la función del propio juego:
// - Se queda con el primer personaje que haya en la casilla. Si es un amigo encima de otro del juego, taparía al suyo.
// - Donde no hay casillas solo encuentra a los que van por raíles, y los nuestros no van.
// - Con el juego acelerado, la app solo mira un fotograma de cada `velocidad`, y el evento vacío (cinco) puede empezar y
//   acabar sin que lo vea. Por eso se miran los botones mantenidos y no los recién pulsados.
import type { Memory } from '@ss-link/core';
import type { GameCaller } from '@ss-link/system-nds';
import { type Field, idAddress, type MapCharacter, MARK, TILE } from './field';
import type { Room } from './room';
import type { VersionData } from '../versions';

/** Un evento del juego y, en sus datos, el guion que ejecuta. `parent`: el que lo ha abierto, que espera a que acabe. `mark`: lo que lleva todo guion. */
const EVENT = { parent: 0x00, func: 0x04, work: 0x0c };
const SCRIPT = { mark: 0x3643f, talker: 0x08 };
/** Los guiones que se abren al hablar: el juego deja fuera uno y los que van a partir de otro. */
const SILENT = 2000;
const TALKABLE_BELOW = 0x291c;

/** Los botones que se están pulsando, en lo primero que señala lo que lleva los botones. */
const HELD = 0x0c;
const BUTTON_A = 1;
/** Lo que tarda como mucho el juego en abrir un evento al pulsar A, en avisos: sin acelerar, un fotograma cada uno. */
const LATE = 6;
/** Delante, donde no hay casillas: entre qué distancias, cuánto a un lado y cuánto más arriba o más abajo. */
const AHEAD = { from: TILE / 4, to: 1.75 * TILE, side: 0.75 * TILE, height: TILE };
/** Hacia dónde se mira, según la cámara: a la derecha y hacia el fondo. */
const WAYS = [
  [0, 1],
  [0, -1],
  [-1, 0],
  [1, 0],
];
/** Y por casillas, en el mapa. */
const TILES = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

type Ours = (c: MapCharacter) => boolean;

export interface Talker {
  character: MapCharacter;
  /** El evento de su guion: no siempre es el que está en marcha, porque un guion abre otros. */
  event: number;
  /** El juego está parado en nuestra espera. Si no, el guion vacío está acabando. */
  held: boolean;
}

/** ¿Lo tiene delante? En raíles, el juego guarda hacia dónde miras según la cámara, no según el mapa. */
function isAhead({ offGrid, camera, player }: Field, c: MapCharacter): boolean {
  const [x, y, z] = c.position;
  const [px, py, pz] = player.position;
  if (Math.abs(y - py) >= AHEAD.height) return false;
  if (!offGrid) {
    const [dx, dz] = TILES[player.facing];
    const still = px === (player.x + 0.5) * TILE && pz === (player.z + 0.5) * TILE;
    return still && c.x === player.x + dx && c.z === player.z + dz;
  }
  if (!camera) return false;
  const [fx, fz] = [camera.target[0] - camera.position[0], camera.target[2] - camera.position[2]];
  const length = Math.hypot(fx, fz);
  if (length === 0) return false;
  const [dx, dz] = [x - px, z - pz];
  const right = (dz * fx - dx * fz) / length;
  const deep = (dx * fx + dz * fz) / length;
  const [wayRight, wayDeep] = WAYS[player.facing];
  const along = right * wayRight + deep * wayDeep;
  const side = Math.abs(right * wayDeep - deep * wayRight);
  return along >= AHEAD.from && along <= AHEAD.to && side <= AHEAD.side;
}

export class Talk {
  /** Los avisos que van. */
  private count = 0;
  /** El evento de ahora ya se ha soltado: que no se vuelva a parar. */
  private over = false;
  /** Con quién abrir un evento cuando el juego esté libre: su personaje. */
  private next: number | null = null;
  /** El personaje del evento que se ha pedido al juego. */
  private asked: number | null = null;
  /** Cuándo se pulsó la A, mientras el juego no haya hecho nada con ella; y si en el aviso anterior seguía pulsada o había un evento. */
  private pressedAt: number | null = null;
  private taken = false;

  constructor(
    private readonly memory: Memory,
    private readonly region: string,
    private readonly room: Room,
    private readonly caller: GameCaller,
    private readonly version: Pick<VersionData, 'buttonsPointer'>,
  ) {}

  private u32 = (address: number) => this.memory.read(this.region, { address, length: 4 })?.u32(address) ?? 0;
  private write = (address: number, value: number) => void this.memory.write(this.region, address, new Uint8Array(Uint32Array.of(value).buffer));

  /** Sin mapa en marcha. */
  forget(): void {
    this.over = false;
    this.next = this.asked = this.pressedAt = null;
  }

  /** Se ha pedido un evento al juego y falta recogerlo. */
  waiting = (): boolean => this.asked !== null;

  /** Con quién es ese evento, o 0 si no es de hablar. */
  private talkerOf(event: number): number {
    const script = this.u32(this.u32(event + EVENT.work));
    return script && this.u32(script) === SCRIPT.mark ? this.u32(script + SCRIPT.talker) : 0;
  }

  /** El amigo con el que el juego tiene abierto su evento de hablar, si lo hay. */
  talker(f: Field, isOurs: Ours): Talker | null {
    if (!f.event) this.over = false;
    let event = f.event;
    if (event && !this.talkerOf(event)) event = this.u32(event + EVENT.parent);
    const at = event && this.talkerOf(event);
    if (!at) return null;
    const character = f.characters.find((c) => c.at === at && isOurs(c));
    return character ? { character, event, held: this.u32(event + EVENT.func) === this.room.waitAt() && this.room.waiting() } : null;
  }

  /** Para el juego en ese evento, o lo mantiene parado. False si no se puede: ya se soltó, o hay alguien del juego debajo. */
  hold(f: Field, { character: c, event, held }: Talker, isOurs: Ours): boolean {
    if (held) return (this.room.wait(), true);
    if (this.over || this.under(f, c, isOurs)) return false;
    return this.stop(event);
  }

  /** Cambia la función de un evento por la espera. */
  private stop(event: number): boolean {
    const func = this.u32(event + EVENT.func);
    if (func === this.room.waitAt()) return false;
    const wait = this.room.hold(func);
    if (wait !== null) this.write(event + EVENT.func, wait);
    return wait !== null;
  }

  release(): void {
    this.over = true;
    this.room.letGo();
  }

  /** El del juego que hay en la misma casilla. */
  private under({ offGrid, characters, player }: Field, c: MapCharacter, isOurs: Ours): MapCharacter | undefined {
    if (offGrid) return undefined;
    return characters.find((o) => o.x === c.x && o.z === c.z && o.height === c.height && o.at !== player.at && !(o.marks & MARK.hidden) && !isOurs(o));
  }

  /** Abre los eventos que el juego no abre. `listening`: si hay quien atienda a un amigo. */
  open(f: Field, talker: Talker | null, isOurs: Ours, listening: boolean, create: number): void {
    this.count++;
    const held = (this.u32(this.u32(this.u32(this.version.buttonsPointer)) + HELD) & BUTTON_A) !== 0;
    const pressed = held && !this.taken && !f.event;
    this.taken = held || f.event !== 0;
    if (this.asked !== null && !this.caller.running()) {
      const [asked, event] = [this.asked, this.caller.result()];
      this.asked = null;
      // La respuesta puede ser de otra llamada, si se ha cargado un estado.
      if (!event || f.event || this.talkerOf(event) !== asked) return;
      // Con un amigo, ya parado: para el aviso siguiente podría haber acabado.
      if (f.characters.some((c) => c.at === asked && isOurs(c))) this.stop(event);
      this.write(f.eventAt, event);
      return;
    }
    if (talker && !talker.held && !this.over) this.next = this.under(f, talker.character, isOurs)?.at ?? this.next;

    if (f.event) this.pressedAt = null;
    else if (pressed) this.pressedAt = this.count;
    else if (this.pressedAt !== null && this.count - this.pressedAt > LATE) {
      this.pressedAt = null;
      const friend = f.characters.find((c) => isOurs(c) && isAhead(f, c));
      this.next = (friend && (this.under(f, friend, isOurs) ?? (listening ? friend : null)))?.at ?? null;
    }

    if (this.next === null || f.event || this.caller.running()) return;
    const c = f.characters.find((o) => o.at === this.next);
    this.next = null;
    if (!c || (!isOurs(c) && (c.script === SILENT || c.script >= TALKABLE_BELOW))) return;
    const args = [f.game, c.script, c.at, f.heap];
    if (this.caller.start(f.playerTask, { func: create, args, onlyIf: { address: idAddress(c), value: this.u32(idAddress(c)) } })) this.asked = c.at;
  }
}
