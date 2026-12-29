// Dónde sale en la pantalla un punto del mapa (ADR 0048), con la misma matriz con la que dibuja el juego.

export type Vec3 = readonly [number, number, number];

const TOP = { width: 400, height: 240 };

/**
 * En píxeles de la pantalla de arriba; puede caer fuera. `matrix` es la de vista y proyección juntas, 4×4 y por filas.
 * Null si está detrás de la cámara o la matriz no cuadra.
 */
export function project(matrix: ArrayLike<number>, [x, y, z]: Vec3): { x: number; y: number } | null {
  const row = (r: number) => matrix[r * 4] * x + matrix[r * 4 + 1] * y + matrix[r * 4 + 2] * z + matrix[r * 4 + 3];
  const [across, up, depth] = [row(0), row(1), row(3)];
  if (!(depth > 0) || !Number.isFinite(across / depth) || !Number.isFinite(up / depth)) return null;
  return { x: (TOP.width / 2) * (1 + across / depth), y: (TOP.height / 2) * (1 - up / depth) };
}
