// Raíz de composición (ADR 0002): la lista fija de plugins de la app de escritorio (lógica, en el motor).
import type { Plugins } from '@ss-link/core';
import { gen3Engine } from '@ss-link/engine-pokemon-gen3';
import { gen4Engine } from '@ss-link/engine-pokemon-gen4';
import { gen5Engine } from '@ss-link/engine-pokemon-gen5';
import { gen6Engine } from '@ss-link/engine-pokemon-gen6';
import { pokemonFamily } from '@ss-link/family-pokemon';
import { statusPanelLogic } from '@ss-link/feature-status-panel/logic';
import { n3dsSystem } from '@ss-link/system-3ds';
import { gbaSystem } from '@ss-link/system-gba';
import { ndsSystem } from '@ss-link/system-nds';
import { friendPanelLogic } from '@ss-link/feature-friend-panel/logic';
import { encounterPanelLogic } from '@ss-link/feature-encounter-panel/logic';
import { friendsOnMapLogic } from '@ss-link/feature-friends-on-map/logic';
import { expShareLogic } from '@ss-link/feature-exp-share/logic';
import { itemPanelLogic } from '@ss-link/feature-item-panel/logic';
import { wildPanelLogic } from '@ss-link/feature-wild-panel/logic';
import { repelLogic } from '@ss-link/feature-repel/logic';
import { rematchLogic } from '@ss-link/feature-rematch/logic';
import { instantTextLogic } from '@ss-link/feature-instant-text/logic';

export const plugins: Plugins = {
  systems: [ndsSystem, n3dsSystem],
  families: [pokemonFamily],
  engines: [gen4Engine, gen5Engine, gen6Engine],
  features: [statusPanelLogic, friendPanelLogic, friendsOnMapLogic, encounterPanelLogic, expShareLogic, wildPanelLogic, itemPanelLogic, repelLogic, instantTextLogic, rematchLogic],
};

/** Los de esta app. A Esmeralda aún le falta mucho (#486): la GBA y su motor solo están en desarrollo, y la versión publicada no los ofrece. */
export const pluginsFor = ({ release }: { release: boolean }): Plugins =>
  release ? plugins : { ...plugins, systems: [...plugins.systems, gbaSystem], engines: [...plugins.engines, gen3Engine] };

/** Las extensiones de las ROMs de todas las consolas, sin el punto: las que deja elegir el selector de archivos. */
export const romExtensions = ({ systems }: Pick<Plugins, 'systems'>): string[] => systems.flatMap((s) => s.extensions.map((e) => e.slice(1)));
