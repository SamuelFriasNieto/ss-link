import { isRoomId, ROOM_LIMITS } from '@ss-link/core';
import { loadVersions } from '@ss-link/engine-pokemon-hgss';
import { expect, test } from 'vitest';
import { plugins } from '../src/plugins';

// Los ids van en el anuncio de juego (ADR 0013): si alguno no cupiera, ese jugador desaparecería de la sala sin aviso.
test('los ids de sistemas, familias, motores, versiones y funcionalidades caben en la sala', () => {
  const ids = [
    ...plugins.systems.map((p) => p.id),
    ...plugins.families.map((p) => p.id),
    ...plugins.engines.map((p) => p.id),
    ...plugins.features.map((p) => p.id),
    ...loadVersions().map((v) => v.id),
  ];
  for (const id of ids) expect(isRoomId(id), id).toBe(true);
  expect(plugins.features.length).toBeLessThanOrEqual(ROOM_LIMITS.features);
});
