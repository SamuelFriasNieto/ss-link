import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { encodePartyPk5, MAX_SPECIES_GEN5, type PartyMon, PK5_PARTY_SIZE } from '@ss-link/family-pokemon';
import { program } from './game';
import { saveAt } from './readers';
import { loadVersions } from './versions';

// Ayudas de las herramientas de `tools/` (ADR 0003), con los mismos nombres que en los demás motores. Lo que falta se
// declara aquí con su motivo, y la herramienta que lo usa lo dice en vez de fallar. Al hacer cada capacidad, se cambia su
// motivo por la ayuda.
const absent = (what: string) => ({ ausente: `todavía no están hechos ${what} de Blanco y Negro` });

const battles = absent('los combates');
const map = absent('los cambios en el mapa');
const story = absent('la historia ni los guardados');

export const allowTestTeam = battles;
export const arriveAt = battles;
export const battleTeam = battles;
export const commandProgram = battles;
export const monField = battles;
export const sharingTeam = battles;
export const testCommands = battles;

export const createOverworld = map;
export const freeProbe = map;
export const installInteraction = map;
export const mapChecks = map;
export const mapProgram = map;
export const setRepel = map;
export const travel = map;
export const watchField = map;

export const bossesNamed = story;
export const compareSaves = story;
export const halfIsValid = story;
export const lastHalf = story;
export const lastSaved = story;
export const openBag = story;
export const POCKET = story;
export const sceneChecks = story;
export const storyProgram = story;

/** Las demás herramientas lo usan para combatir, con lo que falta. */
export const setTeam = battles;

const mon = (species: number, over: Partial<PartyMon> = {}) => ({ generation: 5 as const, species, ...over });
const FEMALE = 0x12000010;

/** Lo que `tools/sprites` compara con el menú de equipo. */
export const iconTest = (match: EngineMatch) => ({
  species: MAX_SPECIES_GEN5,
  forms: [
    [201, 28], [351, 4], [386, 4], [412, 3], [413, 3], [421, 2], [422, 2], [423, 2], [479, 6], [487, 2], [492, 2], [493, 2],
    [550, 2], [555, 2], [585, 4], [586, 4], [648, 2], [649, 5],
  ] as [number, number][],
  females: [521, 592, 593],
  teams: [
    [mon(495), mon(498), mon(501), mon(592), mon(592, { pid: FEMALE }), mon(521, { pid: FEMALE })],
    [mon(585, { form: 1 }), mon(586, { form: 3 }), mon(550, { form: 1 }), mon(555, { form: 1 }), mon(649, { form: 4 }), mon(643)],
    [mon(495, { egg: true }), mon(490, { egg: true }), mon(201, { form: 27 }), mon(386, { form: 3 }), mon(479, { form: 5 }), mon(493, { form: 9 })],
    [mon(494), mon(422, { form: 1 }), mon(593, { pid: FEMALE }), mon(521), mon(648, { form: 1 }), mon(25)],
  ],
  setTeam(emu: Emulator & Memory, team: PartyMon[]) {
    const version = loadVersions().find((v) => v.id === match.versionId);
    const view = emu.read('main');
    const save = version && view ? saveAt(view, version) : null;
    if (save === null) throw new Error('No se encuentra el equipo: la partida no ha llegado al mapa');
    const party = new Uint8Array(8 + 6 * PK5_PARTY_SIZE);
    new DataView(party.buffer).setUint32(0, 6, true);
    new DataView(party.buffer).setUint32(4, team.length, true);
    team.forEach((m, i) => party.set(encodePartyPk5(m), 8 + i * PK5_PARTY_SIZE));
    emu.write('main', save + program.save.party, party);
  },
  touch: [45, 45] as [number, number],
});

/** Pueblo Arcilla, la Ruta 1, un interior, la Ciudad Negra, el Bosque Blanco y una sala de conexión, que no tiene sitio. */
export const mapSamples = () => ({ maps: program.maps, samples: [389, 317, 390, 0, 424, 150] });

/** Los papeles de cada prueba: entrenadores, casillas, escenas y mapas de muestra. */
export const testData = absent('los datos de prueba');
/** Los números del programa que escriben o buscan las demás. */
export const dataForMatch = testData;
export const isComplete = testData;
