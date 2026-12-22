// La historia en pareja (ADR 0030 y 0031): dos jugadores se emparejan para una partida, y lo que vence uno contra un jefe
// llega a la partida del otro. Aquí se decide con quién y qué; cuándo y cómo se escribe en el juego lo decide el motor
// (`Story.catchUp`), porque de eso depende la partida.
//
// Cada uno manda a la sala su estado: su partida, su pareja y los jefes que ha vencido. La partida del otro da lo que le
// falte. Como viaja el estado y no los avisos, aguanta que el otro no esté, los estados de guardado y las partidas
// cargadas otra vez. La pareja se guarda en este PC por cada partida, con lo último que se sabe que tiene guardado: lo que
// no guardó, al salir se pierde, y no debe volver desde aquí (ADR 0043).
import { isUnavailable, type Storage } from '@ss-link/core';
import { parseWireRun, sameRun, type DuoSettings, type Story, type StoryGift, type StoryRun, type WireRun } from '@ss-link/family-pokemon';
import type { DuoPanel, DuoView } from '../../messages';
import { type DuoMsg, type DuoProgress, DUO_VERSION, parseDuoMsg, parseProgress, parseEdit, parseSettings, MAX_EDIT_TIME, type SettingsEdit } from './wire';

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

interface PeerState extends DuoProgress {
  run: WireRun | null;
  partner: WireRun | null;
  /** Lo que tiene guardado. Sin él (una app anterior, o un motor que no lo sabe), cuenta como guardado todo. */
  saved?: DuoProgress;
  settings?: SettingsEdit;
}

/** Lo que se recuerda de la pareja de una partida. */
interface DuoRecord extends DuoProgress {
  /** Con 1 (una versión anterior), `beaten` y `trainers` podían no estar guardados en su partida: no se usan. */
  v: 2;
  partner: WireRun;
  /** Su nombre en la sala cuando os emparejasteis. */
  name: string;
  /** Los jefes que se sabe que tiene guardados: es lo que te llega cuando no está. */
  beaten: string[];
  /** Igual, con los entrenadores corrientes (ADR 0033). */
  trainers: number[];
  /** Lo que tenía vencido esta partida la última vez que se miró: si ahora falta algo, es que ha vuelto atrás. */
  mine: DuoProgress;
  /** Lo que esta partida ha deshecho al volver atrás: de tu pareja solo vuelve si ella lo tiene guardado. */
  undone: DuoProgress;
  /** Unirse a sus combates sin preguntar (ADR 0038). Una pareja guardada por una versión anterior no lo tiene. */
  always?: boolean;
  settings?: SettingsEdit;
  /** «Unirme a los salvajes de mi pareja» apagada (ADR 0050): viene encendida, y solo se guarda si se apaga. */
  noWild?: boolean;
}

const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');
/** El nombre del archivo de una partida en `STORAGE`, dentro de `folder`: historia, ID y nombre en hex. */
export const runFile = (folder: string, run: StoryRun) => `${folder}/${run.story}-${run.trainerId}-${hex(run.name)}.json`;
const storageKey = (run: StoryRun) => runFile('duo', run);

const NOTHING: DuoProgress = { beaten: [], trainers: [] };
const only = ({ beaten, trainers }: DuoProgress): DuoProgress => ({ beaten, trainers });
const same = (a: DuoProgress, b: DuoProgress) => JSON.stringify(only(a)) === JSON.stringify(only(b));
const without = (a: DuoProgress, b: DuoProgress): DuoProgress => ({
  beaten: a.beaten.filter((k) => !b.beaten.includes(k)),
  trainers: a.trainers.filter((t) => !b.trainers.includes(t)),
});
const union = (a: DuoProgress, b: DuoProgress): DuoProgress => ({
  beaten: [...new Set([...a.beaten, ...b.beaten])],
  trainers: [...new Set([...a.trainers, ...b.trainers])].sort((x, y) => x - y),
});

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
    const { v, partner, name, mine, undone, always, settings, noWild } = x as { [k: string]: unknown };
    const run = parseWireRun(partner);
    if (!run || typeof name !== 'string') return null;
    // Lo de una versión anterior, o dañado, se olvida: la pareja sigue, y al coincidir con ella se vuelve a saber.
    const saved = (v === 2 && parseProgress(x)) || NOTHING;
    return { v: 2, partner: run, name, settings: parseEdit(settings) ?? undefined, ...saved, mine: parseProgress(mine) ?? NOTHING, undone: parseProgress(undone) ?? NOTHING, ...(always === true ? { always } : {}), ...(noWild === true ? { noWild } : {}) };
  } catch {
    return null;
  }
}

export class Duo {
  private readonly names = new Map<string, string>();
  private readonly theirs = new Map<string, PeerState>();
  private readonly notes = new Map<string, string>();
  private mine: DuoProgress & { run: StoryRun | null; saved?: DuoProgress } = { run: null, ...NOTHING };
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
  /** Los sitios en los que espera algo de la historia que ha llegado de la pareja (`Story.pending`). */
  private places: string[] = [];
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
        this.theirs.set(from, { run: msg.run, partner: msg.partner, beaten: msg.beaten, trainers: msg.trainers, saved: msg.saved, settings: msg.settings });
        this.acceptSettings();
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
    const saved = story ? story.saved() : null;
    this.mine =
      isUnavailable(run) || run === null
        ? { run: null, ...NOTHING }
        : {
            run,
            beaten: beaten && !isUnavailable(beaten) ? beaten.map((b) => b.key) : [],
            trainers: trainers && !isUnavailable(trainers) ? trainers : [],
            ...(saved && !isUnavailable(saved) ? { saved: { beaten: saved.beaten.map((b) => b.key), trainers: saved.trainers } } : {}),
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
    this.lookPending(story);
    this.flush();
  }

  /** Mira a dónde hay que ir para que siga la historia. También sin pareja: puede quedar algo de una que ya no está. */
  private lookPending(story: Story | null): void {
    const pending = (this.mine.run && story?.pending?.()) || [];
    const places = isUnavailable(pending) ? [] : pending.map((p) => p.place);
    if (places.join('\n') === this.places.join('\n')) return;
    this.places = places;
    this.changed();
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
    const pending = this.places.length ? { pending: this.places } : {};
    if (!this.record) return { asked, partner: null, ...pending };
    const here = this.partnerId();
    const partner = { name: here ? this.name(here) : this.record.name, here: here !== null, ...(this.always ? { always: true } : {}), ...(this.joinWild ? {} : { joinWild: false }) };
    return { asked, partner: this.news ? { ...partner, news: this.news } : partner, ...pending };
  }

  /** Lo que se manda a la sala, o null mientras no se sepa si esta partida tiene pareja. */
  private state(): DuoMsg | null {
    if (this.record === undefined) return null;
    const { run, beaten, trainers, saved } = this.mine;
    return { v: DUO_VERSION, t: 'state', run, partner: this.record?.partner ?? null, ...(this.record?.settings ? { settings: this.record.settings } : {}), beaten, trainers, ...(saved ? { saved } : {}) };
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

  /** La partida cargada, o null si no hay (otro juego, la pantalla de título). */
  get run(): StoryRun | null {
    return this.mine.run;
  }

  /** Si esta partida tiene pareja, esté o no en la sala, o null mientras no se sabe (se está leyendo). */
  get paired(): boolean | null {
    return this.record === undefined ? null : !!this.record;
  }

  get settings(): DuoSettings {
    const { difficulty, bosses, trainers } = this.record?.settings ?? { difficulty: 'Normal', bosses: -2, trainers: -2 };
    return { difficulty, bosses, trainers };
  }

  configure(value: unknown): void {
    const settings = parseSettings(value);
    if (!this.record || !settings) return;
    const at = Math.min(MAX_EDIT_TIME, Math.max(Date.now(), (this.record.settings?.at ?? 0) + 1));
    this.record.settings = { ...settings, at };
    this.save();
    this.flush();
    this.changed();
  }

  private acceptSettings(): void {
    const partner = this.partner();
    const next = partner && this.theirs.get(partner.id)?.settings;
    if (!this.record || !next) return;
    const old = this.record.settings;
    // Si ambos editan en el mismo milisegundo, los campos validados están siempre en el mismo orden.
    if (old && (old.at > next.at || (old.at === next.at && JSON.stringify(old) >= JSON.stringify(next)))) return;
    this.record.settings = next;
    this.save();
    this.tell(partner.name + ' ha cambiado los ajustes del próximo combate en pareja.');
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

  /** «Unirme a los salvajes de mi pareja» (ADR 0050): encendida si no se ha apagado. Se recuerda con la pareja. */
  get joinWild(): boolean {
    return this.record?.noWild !== true;
  }
  set joinWild(on: boolean) {
    if (!this.record || this.joinWild === on) return;
    if (on) delete this.record.noWild;
    else this.record.noWild = true;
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
    this.record = { v: 2, partner: run, name: this.name(id), ...only(theirs?.saved ?? theirs ?? NOTHING), mine: only(this.mine), undone: NOTHING };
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

  /** Apunta lo que esta partida ha deshecho al volver atrás: se salió sin guardar, o se cargó un estado (ADR 0043). */
  private noteUndone(record: DuoRecord): void {
    if (same(record.mine, this.mine)) return;
    record.undone = without(union(record.undone, without(record.mine, this.mine)), this.mine);
    record.mine = only(this.mine);
    this.save();
  }

  /**
   * Lo que la pareja quiere que tenga esta partida. Si no está, lo que se sabe que tiene guardado. Si está, todo lo que
   * ha vencido, menos lo que esta partida ha deshecho y ella aún no ha guardado: puede que también lo vaya a deshacer.
   */
  private wanted(record: DuoRecord, theirs: PeerState | undefined): DuoProgress {
    if (!theirs) return record;
    const saved = theirs.saved ?? theirs;
    // Lo que ella tampoco tiene ya lo habéis deshecho los dos: si alguien lo vence otra vez, es nuevo.
    const gone = without(record.undone, theirs);
    const undone = without(record.undone, union(gone, saved));
    if (!same(record, saved) || !same(record.undone, undone)) {
      Object.assign(record, only(saved), { undone });
      this.save();
    }
    return without(theirs, undone);
  }

  /** Recoge lo que ha vencido la pareja y se lo pide a la partida. */
  private share(story: Story, now: number): void {
    const record = this.record!;
    this.noteUndone(record);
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
    }
    this.acceptSettings();
    const { beaten, trainers } = this.wanted(record, theirs);
    const gifts = story.catchUp(beaten, trainers);
    if (gifts.length) {
      this.news = newsOf(here ? this.name(here) : record.name, gifts);
      this.changed();
    }
  }
}
