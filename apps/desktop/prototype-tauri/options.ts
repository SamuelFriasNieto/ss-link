// PROTOTIPO (#544). Al medir no hay proceso principal que lea las opciones de desarrollo: aquí, las que usa la ventana.
import { devOptions } from '../src/main/dev-options';
import { option } from '../src/main/option';
import { pickRoomsUrl } from '../src/main/rooms-url';

export function windowOptions(args: readonly string[]) {
  const { room, speed, resolution } = devOptions(args, { release: false });
  return { roomsUrl: pickRoomsUrl(option(args, 'rooms-url'), '').url, joinRoom: room, speed, resolution };
}
