import { ipcRenderer } from 'electron';
import { join } from 'node:path';
import { Input } from './input';
import { Emulator } from './loop';

async function main(): Promise<void> {
  const { userData, appRoot } = await ipcRenderer.invoke('paths');
  const canvas = document.querySelector<HTMLCanvasElement>('#screen')!;
  const status = document.querySelector<HTMLElement>('#status')!;
  const input = new Input(window as unknown as HTMLElement, canvas);
  const emulator = new Emulator(canvas, input, {
    dll: join(appRoot, 'cores', 'melondsds_libretro.dll'),
    system: join(userData, 'system'),
    saves: join(userData, 'saves'),
  });

  const load = async (romPath: string | null) => {
    if (!romPath) return;
    try {
      status.textContent = 'Cargando…';
      await emulator.start(romPath);
      status.textContent = romPath;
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

  (window as any).sslink = { emulator };
}

void main();
