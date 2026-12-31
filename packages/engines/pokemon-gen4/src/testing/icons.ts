import type { Emulator, EngineMatch, Memory } from '@ss-link/core';
import { MAX_SPECIES, type PartyMon } from '@ss-link/family-pokemon';
import { dataForMatch } from '../game';
import { setTeam } from './team';

/** Un Pokémon del que solo importa cómo se ve: el resto lo pone la herramienta. */
export type IconMon = Pick<PartyMon, 'species'> & Partial<PartyMon>;
const mon = (species: number, over: Partial<PartyMon> = {}): IconMon => ({ species, ...over });

/** Lo que `tools/sprites` compara con el menú de equipo del juego (ADR 0035). */
export interface IconTest {
  /** La última especie, y las que tienen formas con cuántas. */
  species: number;
  forms: [number, number][];
  /** Las que tienen otro icono para la hembra. */
  females: number[];
  /** Equipos con algo de cada: paletas, formas y huevos. */
  teams: IconMon[][];
  setTeam(emu: Emulator & Memory, team: PartyMon[]): void;
  /** Dónde se toca el menú para abrir el equipo; sin él, se llega con el cursor. */
  touch?: [number, number];
}

export const iconTest = (match: EngineMatch): IconTest => ({
  species: MAX_SPECIES,
  forms: [
    [201, 28],
    [386, 4],
    [412, 3],
    [413, 3],
    [422, 2],
    [423, 2],
    [492, 2],
    [479, 6],
    [487, 2],
  ],
  females: [],
  teams: [
    [mon(152), mon(25), mon(249), mon(130), mon(201, { form: 27 }), mon(152, { egg: true })],
    [mon(386, { form: 3 }), mon(412, { form: 2 }), mon(413, { form: 1 }), mon(422, { form: 1 }), mon(479, { form: 5 }), mon(490, { egg: true })],
    [mon(157), mon(423, { form: 1 }), mon(492, { form: 1 }), mon(6), mon(23), mon(175)],
  ],
  setTeam: (emu, team) => setTeam(emu, team, dataForMatch(match).saveLayout),
});
