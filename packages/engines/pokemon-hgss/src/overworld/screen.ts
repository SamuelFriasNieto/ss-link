// Dónde sale en la pantalla un punto del mapa (ADR 0048): se proyecta con la misma cámara con la que dibuja el juego,
// como hacen `G3_LookAt` y `G3_Perspective` del sistema de la DS. La forma de la cámara es la de
// github.com/pret/pokeheartgold (`Camera`, `include/camera.h`), igual en todas las versiones.

/** Un vector del juego: tres números en coma fija de 12 bits (`fx32`). */
export type Vec = readonly [number, number, number];

export interface Camera {
  /** El seno y el coseno de la mitad del ángulo vertical, la proporción de la imagen y el plano cercano (`fx32`). */
  fovySin: number;
  fovyCos: number;
  aspect: number;
  near: number;
  position: Vec;
  target: Vec;
  up: Vec;
}

/** La pantalla de arriba de la DS, donde dibuja el mapa. */
export const SCREEN = { width: 256, height: 192 };

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec | null => {
  const length = Math.hypot(...a);
  return length > 0 ? [a[0] / length, a[1] / length, a[2] / length] : null;
};

/** En píxeles de la pantalla de arriba; puede caer fuera. Null si está detrás de la cámara o la cámara no cuadra. */
export function project(camera: Camera, point: Vec): { x: number; y: number } | null {
  const { fovySin, fovyCos, aspect, near, position, target, up } = camera;
  const forward = unit(sub(target, position));
  const right = forward && unit(cross(forward, up));
  if (!forward || !right || fovySin <= 0 || aspect <= 0) return null;
  const above = cross(right, forward);
  const d = sub(point, position);
  const depth = dot(d, forward);
  if (depth <= Math.max(near, 1)) return null;
  const focal = fovyCos / fovySin;
  return {
    x: (SCREEN.width / 2) * (1 + (focal * dot(d, right) * 0x1000) / (aspect * depth)),
    y: (SCREEN.height / 2) * (1 - (focal * dot(d, above)) / depth),
  };
}
