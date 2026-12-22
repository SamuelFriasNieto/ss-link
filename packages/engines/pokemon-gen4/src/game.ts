import type { EngineMatch } from '@ss-link/core';
import raw from './games/hgss/game.json';

const covers = 'https://images.wikidexcdn.net/mwuploads/wikidex/';
export const games = [
  { id: 'soul-silver', name: 'Pokémon SoulSilver', prefixes: ['IPG'],
    coverUrl: covers + 'd/d0/latest/20241023140611/Pokémon_Edición_Plata_SoulSilver_carátula_ES.png' },
  { id: 'heart-gold', name: 'Pokémon HeartGold', prefixes: ['IPK'],
    coverUrl: covers + '1/17/latest/20241023140413/Pokémon_Edición_Oro_HeartGold_carátula_ES.png' },
];

// El esquema es independiente de los valores del fichero, incluidos los campos obligatorios.
const structures = {
  battleLayout: 'type context player opponent ally others trainers',
  battleContext: 'selected',
  setup: 'scene type parties result trainerIds trainers profiles positions side mode levelUps',
  battleCtx: 'attacker target actions hp battleMon',
  getter: 'ctx ballData captureType state ballId counter',
  ram: 'from to',
  common: 'from to',
  footer: 'size count length crc',
  repel: 'part offset',
  saveLayout: 'party location',
  field: 'size taskman location camera matrix objects running followMon events save',
  camera: 'size fovySin fovyCos aspect near position target up',
  followMon: 'object species gender active shiny form',
  location: 'size map x z',
  manager: 'size count objects',
  object: 'size flags id map sprite facing param x z position order step task',
  task: 'size data',
  flag: 'active stepping ordered orderDone paused hidden noCollision',
  profile: 'at name nameChars id version size money language',
  varsFlags: 'at vars varBase flags',
  itemPocket: 'at slots',
  keyPocket: 'at slots',
  tmPocket: 'at slots',
  bag: 'at size balls',
};

function natural(value: unknown, key: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0 || value > 0xffffffff) throw Error('Dato de juego inválido en ' + key);
}

export function parseGame(value: unknown) {
  const data = value as Omit<typeof raw, 'hiddenMaps' | 'setup'> & {
    hiddenMaps: number[];
    partnerFlag?: number;
    setup: Omit<typeof raw.setup, 'outOfBall'> & { outOfBall?: number };
  };
  if (!data || !['johto', 'sinnoh'].includes(data.wildTable) || typeof data.rules !== 'string' || !data.rules || !data.world || !data.storyId ||
      typeof data.world !== 'string' || typeof data.storyId !== 'string' || !Array.isArray(data.hiddenMaps)) throw Error('Datos de juego inválidos');
  data.hiddenMaps.forEach(map => natural(map, 'hiddenMaps'));
  const fields = data as unknown as Record<string, Record<string, unknown>>;
  for (const [section, keys] of Object.entries(structures)) {
    for (const key of keys.split(' ')) natural(fields[section]?.[key], section + '.' + key);
  }
  for (const key of 'outdoorsMatrix maxObjects playerId followMonId trainerFlagBase ballSlots battleOverlay bagOverlay fieldOverlay setupSize setupBag setupStorage battleResult eventsEncounters freeFrom freeTo commands blockHeader cartridgeSize'.split(' ')) natural(fields[key], key);
  const editions = Object.values(data.version);
  if (!editions.length || new Set(editions).size !== editions.length) throw Error('Versiones de perfil inválidas');
  editions.forEach(n => natural(n, 'version'));
  if (data.partnerFlag !== undefined) natural(data.partnerFlag, 'partnerFlag');
  if (data.setup.outOfBall !== undefined) {
    natural(data.setup.outOfBall, 'outOfBall');
    if (data.setup.outOfBall + 4 > data.setupSize) throw Error('outOfBall fuera del combate');
  }
  if (data.repel.part > 255) throw Error('Parte del Repelente inválida');
  for (const list of [data.halves, data.saving, data.saves]) {
    if (!Array.isArray(list) || !list.length) throw Error('Lista de juego inválida');
  }
  data.halves.forEach(n => natural(n, 'halves'));
  data.saving.forEach(n => natural(n, 'saving'));
  for (const bytes of data.saves) {
    if (!Array.isArray(bytes) || !bytes.length) throw Error('Orden de guardado inválida');
    for (const byte of bytes) {
      natural(byte, 'saves');
      if (byte > 255) throw Error('Byte inválido');
    }
  }
  return data;
}

// Los dos juegos registrados comparten programa. Los datos no cambian al activar otra sesión.
export const game = parseGame(raw);
export function dataFor(id: string) {
  if (!games.some(g => g.id === id)) throw Error('Juego desconocido: ' + id);
  return game;
}

export const dataForMatch = (match: EngineMatch) => dataFor(match.gameId);
