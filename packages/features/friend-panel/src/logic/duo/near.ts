// Si la pareja está cerca para los salvajes en pareja (ADR 0050, decisión de #53): en el mismo mapa y a 8 casillas o menos,
// la mayor de la distancia horizontal y la vertical. Con la posición que ya manda cada uno por la sala (ADR 0015).
import type { WirePosition } from '@ss-link/family-pokemon';

export const NEAR_TILES = 8;

export function isNear(a: WirePosition | null | undefined, b: WirePosition | null | undefined): boolean {
  return !!a && !!b && a.world === b.world && a.mapId === b.mapId && Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) <= NEAR_TILES;
}
