import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { identifyRom, type Locale, type Plugins, systemFor } from '@ss-link/core';
import { rememberSha1 } from '../engine/rom-file';
import { gameName, texts, type Texts } from '../texts';
import { RomLibrary, type Entry, type LibraryStore } from './rom-library';

function validate(data: unknown, t: Texts['library']): Entry[] {
  const ids = new Set<string>();
  const names = new Set<string>();
  const paths = new Set<string>();
  const key = (name: string) => (process.platform === 'win32' ? name.replaceAll('/', '\\').toLowerCase() : name);
  if (!Array.isArray(data)) throw Error(t.damagedList);
  for (const e of data) {
    if (
      !e ||
      typeof e.id !== 'string' ||
      !e.id ||
      ids.has(e.id) ||
      typeof e.save !== 'string' ||
      !e.save ||
      /[\\/:]/.test(e.save) ||
      /^\.+$/.test(e.save) ||
      names.has(key(e.save)) ||
      typeof e.path !== 'string' ||
      !e.path ||
      (!e.removed && paths.has(key(e.path))) ||
      typeof e.sha1 !== 'string' ||
      !/^[a-f0-9]{40}$/.test(e.sha1) ||
      typeof e.removed !== 'boolean'
    )
      throw Error(t.damagedEntry);
    ids.add(e.id);
    names.add(key(e.save));
    if (!e.removed) paths.add(key(e.path));
  }
  return data;
}

function missing(err: unknown) {
  return (err as NodeJS.ErrnoException).code === 'ENOENT';
}

function list(dir: string): string[] {
  try {
    return readdirSync(dir);
  } catch (err) {
    if (missing(err)) return [];
    throw err;
  }
}

export function desktopLibrary(
  root: string,
  ask: LibraryStore['ask'],
  locale: () => Locale,
  plugins: Plugins,
  rejected?: LibraryStore['rejected'],
): RomLibrary {
  const t = () => texts[locale()].library;
  const file = join(root, 'rom-library.json');
  const saves = join(root, 'saves');
  // Las mismas notas que el motor: al abrir un juego lo miran los dos.
  const open = rememberSha1(join(root, 'huellas.json'));
  return new RomLibrary(
    {
      ask,
      rejected,
      exists: existsSync,
      read() {
        try {
          return validate(JSON.parse(readFileSync(file, 'utf8')), t());
        } catch (err) {
          if (missing(err)) return undefined;
          throw err;
        }
      },
      write(entries) {
        const temp = file + '.' + randomUUID() + '.tmp';
        try {
          writeFileSync(temp, JSON.stringify(validate(entries, t()), null, 2), { flag: 'wx', flush: true });
          renameSync(temp, file);
        } catch (err) {
          rmSync(temp, { force: true });
          throw Error(t().listNotSaved(String(err)), { cause: err });
        }
      },
      saves() {
        const times = new Map<string, number>();
        for (const name of list(saves)) {
          if (/\.sav$/i.test(name)) times.set(name.slice(0, -4), statSync(join(saves, name)).mtimeMs);
        }
        return times;
      },
      stateAndBackupNames() {
        const names = list(join(root, 'states'));
        for (const file of list(saves)) {
          const backup = /^(.+)\.sav(?:\.estado|\.reparada|\.antes-de-importar-[\d_-]+)?\.bak$/i.exec(file);
          if (backup) names.push(backup[1]);
        }
        return names;
      },
      async upgrade(entry) {
        // La primera biblioteca guardaba la etiqueta, incluso para ROMs ahora ausentes.
        const current = await this.inspect(entry.path).catch(() => null);
        if (current?.sha1 === entry.sha1) return { ...entry, ...current };
        const code = entry.game?.match(/\(([A-Z0-9]{4})\)$/)?.[1] ?? '';
        const match = plugins.engines
          .map((e) => e.identify({ sha1: entry.sha1, systemId: e.systemId, header: { title: '', gameCode: code } }))
          .find((m) => m !== null);
        const game = match?.gameId ?? plugins.engines.flatMap((e) => e.games).find((g) => entry.version?.startsWith(g.id + '-'))?.id;
        return { ...entry, game: game ?? null, code, verified: match?.level === 'exact' };
      },
      unsupported({ path, sha1, code = '' }) {
        const system = systemFor(path, plugins);
        const engines = plugins.engines.filter((e) => e.systemId === system?.id);
        const games = engines.flatMap((e) => e.games);
        const name = (g: (typeof games)[number]) => gameName(g, locale());
        // Un motor la reconoce por su código, pero al mirarla por dentro no la ha confirmado (ADR 0008): es un hack que cambia el programa.
        const claimed = engines.map((e) => e.identify({ sha1, systemId: e.systemId, header: { title: '', gameCode: code } })).find((m) => m !== null);
        const original = games.find((g) => g.id === claimed?.gameId);
        if (original) return t().modified(name(original));
        return system && games.length === 1 ? t().onlyGame(system.name, name(games[0])) : t().unsupported;
      },
      async inspect(path) {
        const id = await identifyRom(open(path), path, plugins, locale());
        if (!id) throw Error(texts[locale()].engine.unknownRom);
        return {
          path,
          code: id.rom.header.gameCode,
          verified: id.match?.level === 'exact',
          sha1: id.rom.sha1,
          game: id.match?.gameId ?? null,
          version: id.match?.versionId ?? null,
        };
      },
    },
    locale,
  );
}
