import type { Locale } from '@ss-link/core';
import { randomUUID } from 'node:crypto';
import { parse } from 'node:path';
import { texts, type Texts } from '../texts';

interface Rom {
  path: string;
  sha1: string;
  game: string | null;
  version: string | null;
  code?: string;
  verified?: boolean;
}

export interface Entry extends Rom {
  id: string;
  save: string;
  removed: boolean;
  lastPlayed: number | null;
}

export interface LibraryStore {
  read(): Entry[] | undefined;
  write(entries: Entry[]): void;
  exists(path: string): boolean;
  inspect(path: string): Promise<Rom>;
  upgrade?(entry: Entry): Promise<Entry>;
  saves(): Map<string, number>;
  stateAndBackupNames(): string[];
  /** Índice elegido o -1 al cancelar. */
  ask(message: string, choices: string[], defaultId?: number): Promise<number>;
  /** Por qué no se puede jugar a una ROM sin motor. Sin esto, el motivo de siempre. */
  unsupported?(rom: Rom): string;
  /** El jugador ha elegido un archivo que no se puede jugar: no se ha podido leer, o no es de un juego con motor. Solo para las estadísticas. */
  rejected?(why: 'unreadable_rom' | 'unsupported_rom', path: string): void;
}

/**
 * Dos nombres de archivo, o dos rutas, son el mismo para el disco si su clave es igual. Ni Windows ni macOS distinguen las
 * mayúsculas; macOS, tampoco cómo va escrita una tilde ni «ß» o «ẞ» de «SS» (por eso pasa por las dos: en mayúsculas, la «ẞ»
 * no cambia), y para él «\» es una letra más (ADR 0081).
 */
export function key(name: string, platform: NodeJS.Platform = process.platform): string {
  if (platform === 'win32') return name.replaceAll('/', '\\').toLowerCase();
  return platform === 'darwin' ? name.toLowerCase().toUpperCase().normalize('NFC') : name;
}
const fresh = (rom: Rom, save: string): Entry => ({
  ...rom,
  save,
  id: randomUUID(),
  removed: false,
  lastPlayed: null,
});

export class RomLibrary {
  constructor(
    private readonly store: LibraryStore,
    private readonly locale: () => Locale,
  ) {}

  /** Los textos, también para `LibrarySession`: el idioma puede cambiar con la app abierta. */
  get t(): Texts['library'] {
    return texts[this.locale()].library;
  }

  async migrate(last?: string): Promise<void> {
    const previous = this.store.read();
    if (previous) {
      if (this.store.upgrade && previous.some((e) => e.code === undefined)) {
        const updated: Entry[] = [];
        for (const entry of previous) updated.push(entry.code === undefined ? await this.store.upgrade(entry) : entry);
        this.store.write(updated);
      }
      return;
    }
    const entries: Entry[] = [];
    if (last && this.store.exists(last)) {
      // La app anterior recordaba incluso archivos que luego no podía abrir.
      // Si no podemos identificarlos, la partida queda reservada en disco.
      const rom = await this.store.inspect(last).catch(() => null);
      if (rom) entries.push(fresh(rom, parse(last).name));
    }
    this.store.write(entries);
  }

  private entries(): Entry[] {
    const entries = this.store.read();
    if (!entries) throw Error(this.t.noList);
    return entries;
  }

  list() {
    const saved = new Map([...this.store.saves()].map(([name, at]) => [key(name), at]));
    return this.entries()
      .filter((e) => !e.removed)
      .map((e) => ({
        ...e,
        name: parse(e.path).base,
        missing: !this.store.exists(e.path),
        savedAt: saved.get(key(e.save)) ?? null,
      }));
  }

  async preview(path: string) {
    const rom = await this.store.inspect(path).catch((err: unknown) => {
      this.store.rejected?.('unreadable_rom', path);
      throw err;
    });
    if (!rom.game) {
      this.store.rejected?.('unsupported_rom', path);
      throw Error(this.store.unsupported?.(rom) ?? this.t.unsupported);
    }
    return rom;
  }

  remove(id: string): void {
    this.store.write(this.entries().map((e) => (e.id === id ? { ...e, removed: true } : e)));
  }

  private select(entries: Entry[], entry: Entry): Entry {
    const selected = { ...entry, removed: false, lastPlayed: Date.now() };
    this.store.write([...entries.filter((e) => e.id !== entry.id), selected]);
    return selected;
  }

  async locate(id: string, path: string, expected?: string): Promise<Entry | null> {
    const entries = this.entries();
    const old = entries.find((e) => e.id === id && !e.removed);
    if (!old || this.store.exists(old.path)) throw Error(this.t.notMissing);
    if (entries.some((e) => !e.removed && key(e.path) === key(path))) throw Error(this.t.pathTaken);
    const rom = await this.store.inspect(path);
    if (expected && rom.sha1 !== expected) throw Error(this.t.fileChanged);
    if (rom.sha1 === old.sha1) return this.select(entries, { ...old, ...rom });
    if ((await this.store.ask(this.t.differentRom, [this.t.addAsNew])) !== 0) return null;
    return this.add(path, false, rom.sha1);
  }

  async add(path: string, cli = false, expected?: string): Promise<Entry | null> {
    const entries = this.entries();
    const rom = await this.store.inspect(path);
    if (expected && rom.sha1 !== expected) throw Error(this.t.fileChanged);
    const active = entries.find((e) => !e.removed && key(e.path) === key(path));
    if (active) {
      if (active.sha1 !== rom.sha1) throw Error(this.t.romChanged);
      return this.select(entries, { ...active, ...rom });
    }

    const saves = this.store.saves();
    const occupied = new Set(entries.map((e) => key(e.save)));
    const disk = new Map([...saves.keys()].map((name) => [key(name), name]));
    const { t } = this;
    const label = (name: string) => {
      const time = saves.get(disk.get(key(name)) ?? name);
      return name + '.sav (' + (time === undefined ? t.noFile : new Date(time).toLocaleString(this.locale())) + ')';
    };
    const matches = entries.filter((e) => e.sha1 === rom.sha1);
    const copies = matches.filter((e) => !e.removed && this.store.exists(e.path));
    const missing = matches.filter((e) => !e.removed && !this.store.exists(e.path));
    const removed = matches.filter((e) => e.removed);
    const base = parse(path).name;
    const reserved = !occupied.has(key(base)) ? disk.get(key(base)) : undefined;
    if (cli && reserved) return this.select(entries, fresh(rom, reserved));

    if (!cli && (matches.length || reserved)) {
      const recover = [...missing, ...removed];
      const message = copies.length ? t.alreadyHave(copies[0].path) : reserved ? t.oldSave(label(reserved)) : t.whichSave;
      const choices = [
        ...copies.map((e) => t.use(e.path)),
        ...missing.map((e) => t.locate(label(e.save))),
        ...removed.map((e) => t.recover(label(e.save))),
        ...(reserved ? [t.use(label(reserved))] : []),
        copies.length ? t.copyWithNewSave : t.newSave,
      ];
      const i = await this.store.ask(message, choices, choices.length === 2 ? 0 : -1);
      if (i < 0) return null;
      if (copies[i]) return this.select(entries, copies[i]);
      const old = recover[i - copies.length];
      if (old) return this.select(entries, { ...old, ...rom });
      if (reserved && i === matches.length) return this.select(entries, fresh(rom, reserved));
    }
    // Sin .sav también puede haber un estado rápido o una copia de seguridad.
    for (const name of this.store.stateAndBackupNames()) occupied.add(key(name));
    let save = base;
    for (let n = 2; occupied.has(key(save)) || disk.has(key(save)); n++) save = base + ' (' + n + ')';
    return this.select(entries, fresh(rom, save));
  }
}

/** El diálogo y las órdenes IPC pueden solaparse mientras se calcula una huella. */
export class LibrarySession {
  private queue: Promise<void>;
  private pending?: Rom;

  constructor(
    private readonly library: RomLibrary,
    private readonly last?: string,
  ) {
    // Si falla al arrancar, se vuelve a intentar y se muestra el error al abrir.
    this.queue = library.migrate(last).catch(() => {});
  }

  private run<T>(action: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      await this.library.migrate(this.last);
      return action();
    });
    this.queue = result.then(
      () => {},
      () => {},
    );
    return result;
  }

  list() {
    return this.run(async () => this.library.list());
  }

  path(id: string) {
    return this.run(async () => {
      const entry = this.library.list().find((e) => e.id === id);
      if (!entry || entry.missing || !entry.game) throw Error(this.library.t.notFound);
      return entry.path;
    });
  }

  remove(id: string) {
    return this.run(async () => {
      this.library.remove(id);
    });
  }

  preview(path: string) {
    return this.run(async () => {
      this.pending = undefined;
      const rom = await this.library.preview(path);
      this.pending = rom;
      return { game: rom.game, verified: !!rom.verified, name: parse(path).base };
    });
  }

  accept(id?: string) {
    return this.run(async () => {
      const rom = this.pending;
      this.pending = undefined;
      if (!rom) throw Error(this.library.t.chooseFirst);
      return id ? this.library.locate(id, rom.path, rom.sha1) : this.library.add(rom.path, false, rom.sha1);
    });
  }

  load(path: string, cli = false) {
    return this.run(async () => {
      const active = this.library.list().find((e) => key(e.path) === key(path));
      if (!cli && !active?.game) throw Error(this.library.t.chooseAgain);
      const entry = await this.library.add(path, cli, active?.sha1);
      if (!entry) throw Error(this.library.t.loadCancelled);
      return entry;
    });
  }
}
