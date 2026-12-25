// Reparte experiencia a los que no combaten (ADR 0044): decide cuándo cambiar el código de combate del juego y le deja
// los datos. Ese código se carga con cada combate, así que se mira en cada fotograma y se vuelve a cambiar cuando toca.
import { type Memory, type Unavailable, unavailable } from '@ss-link/core';
import { decodePartyPk4, type ExpShare, isSharePercent, shareFactor } from '@ss-link/family-pokemon';
import { CALLER_SIZE, CodeHooks, freeMemory, type Hooks, type Overlay } from '@ss-link/system-nds';
import { BLOCK_SIZE as DUO_BLOCK_SIZE, PARTY } from '../duo-battle/program';
import type { ExpProgram } from '../game';
import { BLOCK_SIZE, buildHooks, DATA_AT, DATA_SIZE, findSites, MARK, type Site } from './code';

/** Cada cuántas llamadas se vuelve a mirar el equipo: descifrarlo cuesta, y en un combate no cambia. */
const PARTY_EVERY = 30;
const NOT_HERE = 'Esta versión del juego no permite repartir la experiencia';
const NO_ROOM = 'No queda sitio en la memoria del juego para repartir la experiencia';

export interface ExpShareDeps {
  /** Dónde está la memoria libre en su programa. */
  program: Pick<ExpProgram, 'freeFrom' | 'freeTo' | 'ram'>;
  memory: Memory;
  region: string;
  /** El código de combate de esta ROM, o null si no lo tiene donde debe. */
  battleCode(): Promise<Overlay | null>;
  /** Dónde está el equipo en la partida, o null si no hay partida. */
  party(): number | null;
}

export class GameExpShare implements ExpShare {
  /** La parte que se reparte de verdad: 0 si está apagado o si en este juego no se puede. */
  percent = 0;
  private found: { from: number; sites: Site[] } | 'reading' | null = 'reading';
  private hooks: Hooks | null = null;
  private readonly code: CodeHooks;
  private bench = 0;
  private partyIn = 0;

  constructor(private readonly deps: ExpShareDeps) {
    this.code = new CodeHooks(deps.memory, deps.region, { mark: MARK, at: DATA_AT, size: DATA_SIZE });
    deps.battleCode().then(
      (code) => {
        const sites = code && findSites(code);
        this.found = sites && { from: code.base, sites };
      },
      () => (this.found = null),
    );
  }

  share(percent: number): true | Unavailable {
    this.percent = 0;
    const { found } = this;
    if (found === 'reading') return true; // es leer un archivo: aún no hay ni mapa
    if (!found) return unavailable(NOT_HERE);
    const base = this.place();
    const now = base === null ? null : this.code.look(base, BLOCK_SIZE);
    if (base === null || !now) return true; // el juego aún está arrancando
    if (now === 'taken') return unavailable(NO_ROOM);

    if (!isSharePercent(percent)) {
      this.code.off(base, new Uint8Array(DATA_SIZE));
      return true;
    }
    this.percent = percent;
    if (this.hooks?.block.address !== base) this.hooks = buildHooks(found.sites, base);
    this.lookAtParty();
    this.code.keep(found, this.hooks, new Uint8Array(Uint32Array.of(this.bench, shareFactor(percent)).buffer));
    return true;
  }

  /** Qué huecos pueden cobrar: los que no son un huevo. De los debilitados y los de nivel 100 se encarga el juego. */
  private lookAtParty(): void {
    if (this.partyIn-- > 0) return;
    this.partyIn = PARTY_EVERY;
    const at = this.deps.party();
    const party = at === null ? null : this.read(at, PARTY.mons + PARTY.max * PARTY.mon);
    if (!party) return void (this.bench = 0);
    const count = Math.min(PARTY.max, new DataView(party.buffer, party.byteOffset).getUint32(PARTY.count, true));
    let bench = 0;
    for (let i = 0; i < count; i++) {
      const start = PARTY.mons + i * PARTY.mon;
      const mon = decodePartyPk4(party.slice(start, start + PARTY.mon));
      // Null: el juego lo tiene descifrado a medias. Sigue como estaba.
      if (mon ? !mon.egg : this.bench & (1 << i)) bench |= 1 << i;
    }
    this.bench = bench;
  }

  /** Al final de la memoria libre, delante del código de los combates en pareja. */
  private place(): number | null {
    const free = freeMemory((address) => {
      const b = this.read(address, 4);
      return b && new DataView(b.buffer, b.byteOffset).getUint32(0, true);
    }, this.deps.program);
    const base = ((free?.to ?? 0) - CALLER_SIZE - DUO_BLOCK_SIZE - BLOCK_SIZE) & ~0xf;
    return free && base >= free.from ? base : null;
  }

  private read = (address: number, length: number): Uint8Array | null => this.deps.memory.read(this.deps.region, { address, length })?.raw ?? null;
}
