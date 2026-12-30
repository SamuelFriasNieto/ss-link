// PROTOTIPO (#544). Las opciones de desarrollo con las que se abre la app, las mismas que en Electron: aquí, las que usa la
// ventana. Las del proceso (--rom, --data-dir, --side, --muted…) las lee main.rs.
import { devOptions } from '../src/main/dev-options';
import { option } from '../src/main/option';
import { pickRoomsUrl } from '../src/main/rooms-url';

export function windowOptions(args: readonly string[]) {
  const { room, speed, resolution } = devOptions(args, { release: false });
  return { roomsUrl: pickRoomsUrl(option(args, 'rooms-url'), '').url, joinRoom: room, speed, resolution };
}
