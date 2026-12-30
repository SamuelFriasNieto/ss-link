import { describe, expect, test } from 'vitest';
import { devOptions, half, pressMs } from '../../src/main/dev-options';

const parse = (argv: string[], release = false) => devOptions(['electron', '.', ...argv], { release });

describe('devOptions', () => {
  test('sin opciones, la app se abre como siempre', () => {
    expect(parse([])).toEqual({ room: null, side: null, muted: false, speed: null, resolution: null });
  });

  test('--room lleva el código y el nombre; el nombre puede tener espacios y dos puntos', () => {
    expect(parse(['--room=PRUEBA:Jugador A']).room).toEqual({ code: 'PRUEBA', name: 'Jugador A' });
    expect(parse(['--room=PRUEBA:a:b']).room).toEqual({ code: 'PRUEBA', name: 'a:b' });
  });

  test('--room sin nombre llega vacío: la sala dirá que no es válido', () => {
    expect(parse(['--room=PRUEBA']).room).toEqual({ code: 'PRUEBA', name: '' });
  });

  test('--side solo entiende left y right', () => {
    expect(parse(['--side=left']).side).toBe('left');
    expect(parse(['--side=right']).side).toBe('right');
    expect(parse(['--side=arriba']).side).toBeNull();
  });

  test('--muted quita el sonido', () => {
    expect(parse(['--muted']).muted).toBe(true);
  });

  test('--speed solo entiende las velocidades de la barra', () => {
    expect(parse(['--speed=5']).speed).toBe(5);
    expect(parse(['--speed=2.5']).speed).toBe(2.5);
    for (const bad of ['8', '0', 'rápido', '']) expect(parse([`--speed=${bad}`]).speed).toBeNull();
  });

  test('--resolution solo entiende las que se pueden elegir', () => {
    expect(parse(['--resolution=2']).resolution).toBe(2);
    for (const bad of ['8', '0', '1.5', '']) expect(parse([`--resolution=${bad}`]).resolution).toBeNull();
  });

  test('la versión publicada las ignora todas', () => {
    expect(parse(['--room=PRUEBA:A', '--side=left', '--muted', '--speed=5', '--resolution=2'], true)).toEqual({
      room: null,
      side: null,
      muted: false,
      speed: null,
      resolution: null,
    });
  });
});

test('pressMs: a más velocidad se suelta antes, para que un toque no sean varios pasos, pero dura dos refrescos', () => {
  expect(pressMs(null)).toBe(120);
  expect(pressMs(1)).toBe(120);
  expect(pressMs(2)).toBe(60);
  expect(pressMs(5)).toBe(34);
});

test('half: las dos mitades del área de trabajo no se pisan, aunque no empiece en 0 ni sea par', () => {
  const area = { x: 10, y: 40, width: 1921, height: 1000 };
  expect(half(area, 'left')).toEqual({ x: 10, y: 40, width: 960, height: 1000 });
  expect(half(area, 'right')).toEqual({ x: 970, y: 40, width: 960, height: 1000 });
});
