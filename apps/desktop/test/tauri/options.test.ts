import { expect, test } from 'vitest';
import { windowOptions } from '../../prototype-tauri/options';

test('sin nada, ni sala ni velocidad ni resolución', () => {
  expect(windowOptions([])).toEqual({ roomsUrl: null, joinRoom: null, speed: null, resolution: null });
});

test('entran las mismas opciones de desarrollo que en Electron', () => {
  const args = ['--rooms-url=ws://127.0.0.1:8787', '--room=AB12:Jugador A', '--speed=5', '--resolution=2', '--side=left', '--muted'];
  expect(windowOptions(args)).toEqual({ roomsUrl: 'ws://127.0.0.1:8787', joinRoom: { code: 'AB12', name: 'Jugador A' }, speed: 5, resolution: 2 });
});

test('un servidor de salas que no es de este equipo no vale', () => {
  expect(windowOptions(['--rooms-url=ws://otro.example:8787']).roomsUrl).toBeNull();
});
