// La historia en pareja (ADR 0030 y 0031): dos jugadores se emparejan para una partida, y lo que vence uno contra un jefe
// llega a la partida del otro. Aquí se decide con quién y qué; cuándo y cómo se escribe en el juego lo decide el motor
// (`Story.catchUp`), porque de eso depende la partida.
//
// Cada uno manda a la sala su estado: su partida, su pareja y los jefes que ha vencido. La partida del otro da lo que le
// falte. Como viaja el estado y no los avisos, aguanta que el otro no esté, los estados de guardado y las partidas
// cargadas otra vez. La pareja se guarda en este PC por cada partida, con lo último que se sabe de lo que ha vencido.
import { isUnavailable, type Storage } from '@ss-link/core';
import { parseStoryKeys, parseTrainerNumbers, parseWireRun, sameRun, type Story, type StoryGift, type StoryRun, type WireRun } from '@ss-link/family-pokemon';
import type { DuoPanel, DuoView } from '../../messages';
import { type DuoMsg, DUO_VERSION, parseDuoMsg } from './wire';

/** Lo que dura una petición sin contestar (como en LinkCable). */
export const ASK_MS = 60_000;
/**
 * Tras emparejarse, cuánto se tarda en creer que el otro ha deshecho la pareja porque su estado no la nombra: hasta que
 * le llegue la respuesta, su estado aún no la tiene.
 */
const GRACE_MS = 10_000;
/** Tras caducar una petición, cuánto vale aún un sí que se cruzó con la cancelación. */
const LATE_MS = 10_000;

export interface DuoDeps {
  /** La historia de la partida cargada, o null si el juego no la ofrece. */
  story: () => Story | null;
  send: (to: string, msg: DuoMsg) => void;
  /** Dónde recordar la pareja de cada partida; sin él, dura lo que la sesión. */
  storage: Storage | null;
}

interface PeerState {
  run: WireRun | null;
  partner: WireRun | null;
  beaten: string[];
  trainers: number[];
}

/** Lo que se recuerda de la pareja de una partida. */
interface DuoRecord {
  v: 1;
  partner: WireRun;
  /** Su nombre en la sala cuando os emparejasteis. */
  name: string;
  /** Lo último que se sabe de lo que ha vencido. Solo crece: si carga una partida anterior, lo recupera de la tuya. */
  beaten: string[];
  /** Unirse a sus combates sin preguntar (ADR 0038). Una pareja guardada por una versión anterior no lo tiene. */
  always?: boolean;
  /** Igual, con los entrenadores corrientes (ADR 0033). Una pareja guardada por una versión anterior no los tiene. */
  trainers: number[];
}

const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');
const storageKey = (run: StoryRun) => `duo/${run.story}-${run.trainerId}-${hex(run.name)}.json`;
const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];
const numbers = (list: number[]) => list.sort((a, b) => a - b);

/** «a», «a y b», «a, b y c». */
const list = (items: string[]) => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`);

function newsOf(name: string, gifts: StoryGift[]): string {
  const bosses = list(gifts.map((g) => g.boss.name)).replace(/ y /, ' y a ');
  const got = gifts.flatMap((g) => g.got);
  const what = got.length ? `tienes ${list(got)}` : 'ya cuenta también en tu partida';
  return `${name} ha vencido a ${bosses}: ${what}. Guarda la partida para conservarlo.`;
}

function parseRecord(bytes: Uint8Array | null): DuoRecord | null {
  if (!bytes) return null;
  try {
    const x: unknown = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof x !== 'object' || x === null) return null;
    const { partner, name, beaten, trainers, always } = x as { [k: string]: unknown };
    const run = parseWireRun(partner);
    const keys = parseStoryKeys(beaten);
    const beatenTrainers = trainers === undefined ? [] : parseTrainerNumbers(trainers);
    return run && keys && beatenTrainers && typeof name === 'string' ? { v: 1, partner: run, name, beaten: keys, trainers: beatenTrainers, ...(always === true ? { always } : {}) } : null;
  } catch {
    return null;
  }
}

export class Duo {
  private readonly names = new Map<string, string>();
  private readonly theirs = new Map<string, PeerState>();
  private readonly notes = new Map<string, string>();
  private mine: { run: StoryRun | null; beaten: string[]; trainers: number[] } = { run: null, beaten: [], trainers: [] };
  /** La pareja de la partida cargada. `undefined`: aún no se sabe (no se ha mirado la partida, o se está leyendo). */
  private record: DuoRecord | null | undefined = undefined;
  /** De qué partida es `record`; null hasta que se mira por primera vez. */
  private recordOf: string | null = null;
  private pairedAt = -Infinity;
  private asking: { id: string; until: number } | null = null;
  /**
   * A quién se le ha pedido por última vez y hasta cuándo vale su sí: un poco más que la petición, por si acepta justo
   * cuando caduca. Se olvida al cancelar, al recibir un no, al emparejarse y al cambiar de partida. Un sí de cualquier
   * otro no empareja: nadie se empareja sin pedirlo o aceptarlo.
   */
  private askedOf: { id: string; until: number } | null = null;
  private incoming: { id: string; until: number } | null = null;
  private news: string | undefined;
  private sent = '';
  private readonly listeners = new Set<() => void>();

  constructor(private readonly deps: DuoDeps) {}

  /** Avisa cada vez que cambia algo que enseña la interfaz. */
  onChange(cb: () => void): { dispose(): void } {
    this.listeners.add(cb);
    return { dispose: () => this.listeners.delete(cb) };
  }

  private changed(): void {
    for (const cb of this.listeners) cb();
  }

  private name = (id: string) => this.names.get(id) ?? 'Tu amigo';

  /** Los demás jugadores de la sala con los que se puede hablar. */
  peers(list: { id: string; name: string }[]): void {
    const ids = new Set(list.map((p) => p.id));
    const fresh = list.filter((p) => !this.names.has(p.id));
    this.names.clear();
    for (const p of list) this.names.set(p.id, p.name);
    for (const id of [...this.theirs.keys()]) if (!ids.has(id)) this.theirs.delete(id);
    for (const id of [...this.notes.keys()]) if (!ids.has(id)) this.notes.delete(id);
    if (this.asking && !ids.has(this.asking.id)) this.asking = null;
    if (this.incoming && !ids.has(this.incoming.id)) this.incoming = null;
    const state = this.state();
    if (state && this.mine.run) for (const p of fresh) this.deps.send(p.id, state);
    this.changed();
  }

  receive(from: string, raw: unknown): void {
    const msg = parseDuoMsg(raw);
    if (!msg || !this.names.has(from)) return;
    switch (msg.t) {
      case 'state': {
        const first = !this.theirs.has(from);
        this.theirs.set(from, { run: msg.run, partner: msg.partner, beaten: msg.beaten, trainers: msg.trainers });
        // Lo primero que se le mandó pudo llegarle antes de que supiera qué juego tenemos, y entonces lo descartó (ADR 0031).
        const state = first ? this.state() : null;
        if (state && this.mine.run) this.deps.send(from, state);
        break;
      }
      case 'ask':
        this.asked(from);
        break;
      case 'cancel':
        if (this.incoming?.id === from) this.incoming = null;
        break;
      case 'answer':
        this.answered(from, msg.yes, msg.taken);
        break;
      case 'end':
        if (this.record && this.isPartner(from)) this.drop(from, `${this.name(from)} ha deshecho la pareja`);
        break;
    }
    this.changed();
  }

  /** Mira la partida, comparte lo que haga falta y manda el estado si ha cambiado. Se llama a menudo. */
  tick(): void {
    const story = this.deps.story();
    const run = story ? story.run() : null;
    const beaten = story ? story.beaten() : null;
    const trainers = story ? story.trainers() : null;
    this.mine =
      isUnavailable(run) || run === null
        ? { run: null, beaten: [], trainers: [] }
        : {
            run,
            beaten: beaten && !isUnavailable(beaten) ? beaten.map((b) => b.key) : [],
            trainers: trainers && !isUnavailable(trainers) ? trainers : [],
          };
    this.follow(this.mine.run);

    const now = Date.now();
    if (this.asking && now > this.asking.until) {
      const { id } = this.asking;
      this.deps.send(id, { v: DUO_VERSION, t: 'cancel' });
      this.notes.set(id, `${this.name(id)} no ha aceptado`);
      this.asking = null;
      this.changed();
    }
    if (this.incoming && now > this.incoming.until) {
      this.incoming = null;
      this.changed();
    }
    if (this.record && story) this.share(story, now);
    // Sin pareja también: el motor aprovecha para devolver a su sitio lo que una versión anterior de la app dejó mal.
    else if (this.mine.run && story) story.catchUp([]);
    this.flush();
  }

  /** Manda el estado a toda la sala, si ha cambiado. Sin partida, solo si antes la había: que sepan que ya no está. */
  private flush(): void {
    const state = this.state();
    const json = JSON.stringify(state);
    if (state && json !== this.sent && (this.mine.run !== null || this.sent !== '')) {
      this.sent = json;
      this.deps.send('*', state);
    }
  }

  /** Pide a un jugador ser su pareja en esta partida. */
  ask(id: string): void {
    if (this.view(id)?.state !== 'none' || this.asking) return;
    this.asking = { id, until: Date.now() + ASK_MS };
    this.askedOf = { id, until: this.asking.until + LATE_MS };
    this.notes.delete(id);
    this.deps.send(id, { v: DUO_VERSION, t: 'ask' });
    this.changed();
  }

  cancel(): void {
    if (!this.asking) return;
    this.deps.send(this.asking.id, { v: DUO_VERSION, t: 'cancel' });
    this.asking = null;
    this.askedOf = null; // un sí que se cruce con la cancelación ya no vale
    this.changed();
  }

  /** Contesta a quien te lo está pidiendo. */
  answer(yes: boolean): void {
    const asked = this.incoming;
    if (!asked) return;
    this.incoming = null;
    const theirs = this.theirs.get(asked.id)?.run;
    const ok = yes && this.record === null && !!theirs;
    if (ok) this.pair(asked.id, theirs);
    this.deps.send(asked.id, { v: DUO_VERSION, t: 'answer', yes: ok, taken: !ok && !!this.record });
    this.changed();
  }

  /** Deshace la pareja de esta partida, esté o no el otro en la sala. */
  end(): void {
    if (!this.record) return;
    const here = this.partnerId();
    if (here) this.deps.send(here, { v: DUO_VERSION, t: 'end' });
    this.drop(null, null);
    this.changed();
  }

  view(id: string): DuoView | null {
    const run = this.mine.run;
    const theirs = this.theirs.get(id)?.run;
    if (!run || this.record === undefined || !theirs || theirs.story !== run.story) return null;
    if (this.record && sameRun(this.record.partner, theirs)) return { state: 'partner' };
    if (this.record) return null;
    if (this.asking?.id === id) return { state: 'asking' };
    const note = this.notes.get(id);
    return note ? { state: 'none', note } : { state: 'none' };
  }

  panel(): DuoPanel {
    const asked = this.incoming ? { id: this.incoming.id, name: this.name(this.incoming.id) } : null;
    if (!this.record) return { asked, partner: null };
    const here = this.partnerId();
    const partner = { name: here ? this.name(here) : this.record.name, here: here !== null, ...(this.always ? { always: true } : {}) };
    return { asked, partner: this.news ? { ...partner, news: this.news } : partner };
  }

  /** Lo que se manda a la sala, o null mientras no se sepa si esta partida tiene pareja. */
  private state(): DuoMsg | null {
    if (this.record === undefined) return null;
    return { v: DUO_VERSION, t: 'state', run: this.mine.run, partner: this.record?.partner ?? null, beaten: this.mine.beaten, trainers: this.mine.trainers };
  }

  /** Al cambiar de partida, se lee su pareja de donde se guarda. */
  private follow(run: StoryRun | null): void {
    const key = run ? storageKey(run) : '';
    if (key === this.recordOf) return;
    this.recordOf = key;
    this.news = undefined;
    this.pairedAt = -Infinity;
    // Lo que se pidió o se preguntó con la partida de antes ya no vale con esta.
    if (this.asking) this.deps.send(this.asking.id, { v: DUO_VERSION, t: 'cancel' });
    if (this.incoming) this.deps.send(this.incoming.id, { v: DUO_VERSION, t: 'answer', yes: false, taken: false });
    this.asking = this.incoming = this.askedOf = null;
    this.record = run && this.deps.storage ? undefined : null;
    this.changed(); // se cierra la pregunta que hubiera en la ventana, y los botones son los de esta partida
    if (!run || !this.deps.storage) return;
    this.deps.storage.get(key).then(
      (bytes) => {
        if (this.recordOf !== key) return;
        this.record = parseRecord(bytes);
        this.flush();
        this.changed();
      },
      () => {
        if (this.recordOf !== key) return;
        this.record = null;
        this.flush();
        this.changed();
      },
    );
  }

  private save(): void {
    const run = this.mine.run;
    if (!run || !this.deps.storage) return;
    const data = new TextEncoder().encode(JSON.stringify(this.record ?? null));
    this.deps.storage.put(storageKey(run), data).catch(() => {
      // Sin poder guardarla, la pareja dura lo que la sesión.
    });
  }

  /** El jugador de la sala que juega ahora la partida de tu pareja, o null si no está. */
  private partnerId(): string | null {
    if (!this.record) return null;
    for (const [id, s] of this.theirs) if (s.run && sameRun(s.run, this.record.partner)) return id;
    return null;
  }

  /** Tu pareja, si está en la sala y tú eres la suya: solo entonces se pelea con ella. */
  partner(): { id: string; name: string } | null {
    const id = this.partnerId();
    const theirs = id === null ? null : this.theirs.get(id)?.partner;
    return id !== null && theirs && this.mine.run && sameRun(theirs, this.mine.run) ? { id, name: this.name(id) } : null;
  }

  /** Unirse a sus combates sin preguntar. Se recuerda con la pareja. */
  get always(): boolean {
    return this.record?.always === true;
  }
  set always(on: boolean) {
    if (!this.record || this.always === on) return;
    if (on) this.record.always = true;
    else delete this.record.always;
    this.save();
    this.changed();
  }

  /** Algo que contar debajo de la pareja. */
  tell(news: string): void {
    this.news = news;
    this.changed();
  }

  private isPartner = (id: string) => this.partnerId() === id;

  private pair(id: string, run: WireRun): void {
    const theirs = this.theirs.get(id);
    this.record = { v: 1, partner: run, name: this.name(id), beaten: theirs?.beaten ?? [], trainers: theirs?.trainers ?? [] };
    this.pairedAt = Date.now();
    this.notes.delete(id);
    // La petición que estuviera esperando a otro se retira: ya no puede ser su pareja.
    if (this.asking && this.asking.id !== id) this.deps.send(this.asking.id, { v: DUO_VERSION, t: 'cancel' });
    this.asking = null;
    this.askedOf = null;
    // Ya no se puede aceptar otra: la pregunta que hubiera abierta se cierra y su autor lo sabe.
    if (this.incoming && this.incoming.id !== id) this.deps.send(this.incoming.id, { v: DUO_VERSION, t: 'answer', yes: false, taken: true });
    this.incoming = null;
    this.save();
  }

  private drop(id: string | null, note: string | null): void {
    this.record = null;
    this.news = undefined;
    if (id && note) this.notes.set(id, note);
    this.save();
  }

  private asked(from: string): void {
    const theirs = this.theirs.get(from)?.run;
    const run = this.mine.run;
    if (this.record && theirs && sameRun(this.record.partner, theirs)) {
      this.deps.send(from, { v: DUO_VERSION, t: 'answer', yes: true, taken: false });
      return;
    }
    if (this.record) {
      this.deps.send(from, { v: DUO_VERSION, t: 'answer', yes: false, taken: true });
      return;
    }
    const busy = this.incoming !== null && this.incoming.id !== from;
    if (!run || this.record === undefined || !theirs || theirs.story !== run.story || busy) {
      this.deps.send(from, { v: DUO_VERSION, t: 'answer', yes: false, taken: false });
      return;
    }
    this.incoming = { id: from, until: Date.now() + ASK_MS };
  }

  private answered(from: string, yes: boolean, taken: boolean): void {
    const wasAsking = this.asking?.id === from;
    const askedThem = this.askedOf?.id === from && Date.now() <= this.askedOf.until;
    if (wasAsking) this.asking = null;
    if (askedThem && !yes) this.askedOf = null;
    const theirs = this.theirs.get(from)?.run;
    if (yes) {
      if (this.record && theirs && sameRun(this.record.partner, theirs)) return; // ya lo sois
      // Solo si se le pidió y no se canceló, aunque conteste tarde. Si no, se le dice que no hay pareja y no se toca nada.
      if (askedThem && this.record === null && theirs) this.pair(from, theirs);
      else this.deps.send(from, { v: DUO_VERSION, t: 'end' });
      return;
    }
    if (wasAsking) this.notes.set(from, taken ? `${this.name(from)} ya tiene pareja en su partida` : `${this.name(from)} no ha aceptado`);
  }

  /** Recoge lo que ha vencido la pareja y se lo pide a la partida. */
  private share(story: Story, now: number): void {
    const record = this.record!;
    const here = this.partnerId();
    const theirs = here ? this.theirs.get(here) : undefined;
    const run = this.mine.run;
    if (here && theirs && run) {
      if (!theirs.partner || !sameRun(theirs.partner, run)) {
        // Su estado no te nombra: ha deshecho la pareja sin que estuvieras.
        if (now - this.pairedAt > GRACE_MS) {
          this.drop(here, `${this.name(here)} ha deshecho la pareja`);
          this.changed();
        }
        return;
      }
      const beaten = union(record.beaten, theirs.beaten);
      const trainers = numbers(union(record.trainers, theirs.trainers));
      if (beaten.length !== record.beaten.length || trainers.length !== record.trainers.length) {
        record.beaten = beaten;
        record.trainers = trainers;
        this.save();
      }
    }
    const gifts = story.catchUp(record.beaten, record.trainers);
    if (gifts.length) {
      this.news = newsOf(here ? this.name(here) : record.name, gifts);
      this.changed();
    }
  }
}
