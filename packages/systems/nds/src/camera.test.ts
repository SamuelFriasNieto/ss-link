import { describe, expect, test } from 'vitest';
import { type Camera, project } from './camera';

// La cámara y las posiciones tal como estaban en SoulSilver España, en la Ruta 29 con la partida de pruebas: el punto
// proyectado cae en los pies de cada personaje en la captura.
const camera: Camera = {
  fovySin: 0x240,
  fovyCos: 0xfd7,
  aspect: 0x1555,
  near: 0x96000,
  position: [0x20c8000, 0x2245ac, 0x12d045d],
  target: [0x20c8000, 0x30000, 0x1118000],
  up: [0, 0x1000, 0],
};

const near = (a: { x: number; y: number } | null, x: number, y: number) => {
  expect(a).not.toBeNull();
  expect(a!.x).toBeCloseTo(x, 0);
  expect(a!.y).toBeCloseTo(y, 0);
};

describe('project: dónde sale en la pantalla de arriba un punto del mapa', () => {
  test('lo que mira la cámara, en el centro', () => {
    near(project(camera, [0x20c8000, 0x30000, 0x1118000]), 128, 96);
  });

  test('una casilla más abajo, más abajo en la pantalla', () => {
    near(project(camera, [0x20c8000, 0x30000, 0x1128000]), 128, 108.4);
  });

  test('a la izquierda y arriba', () => {
    near(project(camera, [0x20b8000, 0x30000, 0x10e8000]), 112.5, 61.1);
  });

  test('lejos y más alto: fuera de la pantalla, del lado en que está', () => {
    near(project(camera, [0x2348000, 0x50000, 0x1128000]), 812.6, 86.2);
  });

  test('detrás de la cámara no sale', () => {
    expect(project(camera, [0x20c8000, 0x2245ac, 0x1400000])).toBeNull();
  });

  test('una cámara rota no sale', () => {
    expect(project({ ...camera, fovySin: 0 }, [0x20c8000, 0x30000, 0x1118000])).toBeNull();
    expect(project({ ...camera, target: camera.position }, [0x20c8000, 0x30000, 0x1118000])).toBeNull();
    expect(project({ ...camera, up: [0, 0, 0] }, [0x20c8000, 0x30000, 0x1118000])).toBeNull();
  });
});
