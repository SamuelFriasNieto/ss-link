// Raíz de composición (ADR 0002): la lista fija de plugins de la app de escritorio.
import type { Plugins } from '@ss-link/core';
import { hgssEngine } from '@ss-link/engine-pokemon-hgss';
import { pokemonFamily } from '@ss-link/family-pokemon';
import { ndsSystem } from '@ss-link/system-nds';

export const plugins: Plugins = {
  systems: [ndsSystem],
  families: [pokemonFamily],
  engines: [hgssEngine],
  features: [],
};
