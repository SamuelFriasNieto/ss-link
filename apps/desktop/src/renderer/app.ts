import { ipcRenderer } from 'electron';
import { join } from 'node:path';
import { AddressTable, gameCodeFromRom, loadAddressTable } from '../game/addresses';
import { DATA_DIR } from '../game/data-dir';
import { Ram } from '../game/ram';
import { GameStateReader } from '../game/state';
import { Explorer } from './explorer';
import { Input } from './input';
import { Emulator } from './loop';
import { renderPanel } from './panel';

const REFRESH_EVERY_FRAMES = 6;

async function main(): Promise<void> {
  const { userData, appRoot } = await ipcRenderer.invoke('paths');
  const canvas = document.querySelector<HTMLCanvasElement>('#screen')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const panel = document.querySelector<HTMLElement>('#panel')!;
  const input = new Input(window as unknown as HTMLElement, canvas);
  const emulator = new Emulator(canvas, input, {
    dll: join(appRoot, '..', '..', 'cores', 'melondsds_libretro.dll'), // cores/ está en la raíz del repositorio
    system: join(userData, 'system'),
    saves: join(userData, 'saves'),
  });

  const currentRam = (): Ram | null => {
    const bytes = emulator.ram();
    return bytes ? new Ram(bytes) : null;
  };
  const explorer = new Explorer(document.querySelector<HTMLElement>('#explorer')!, currentRam);

  let game = { code: '', table: null as AddressTable | null, reader: new GameStateReader(null) };
  let frames = 0;
  emulator.onFrame(() => {
    if (++frames % REFRESH_EVERY_FRAMES !== 0) return;
    const ram = currentRam();
    if (!ram) return;
    renderPanel(panel, game.reader.read(ram), game.code, game.table !== null);
    explorer.refresh();
  });

  const load = async (romPath: string | null) => {
    if (!romPath) return;
    try {
      status.textContent = 'Cargando…';
      await emulator.start(romPath);
      const code = gameCodeFromRom(emulator.romHeader()!);
      let table: AddressTable | null = null;
      try {
        table = loadAddressTable(DATA_DIR, code);
      } catch (err) {
        status.textContent = `Tabla de direcciones inválida: ${(err as Error).message}`;
      }
      game = { code, table, reader: new GameStateReader(table) };
      if (!status.textContent?.startsWith('Tabla')) status.textContent = romPath;
      canvas.focus();
    } catch (err) {
      status.textContent = `Error: ${(err as Error).message}`;
      console.error(err);
    }
  };

  document.querySelector('#load-rom')!.addEventListener('click', async () => load(await ipcRenderer.invoke('pick-rom')));
  const last = await ipcRenderer.invoke('last-rom');
  const reload = document.querySelector<HTMLButtonElement>('#load-last')!;
  if (last) {
    reload.hidden = false;
    reload.title = last;
    reload.addEventListener('click', () => load(last));
  }

  // Guardar la partida antes de cerrar la ventana.
  window.addEventListener('beforeunload', () => emulator.stop());
}

void main();
