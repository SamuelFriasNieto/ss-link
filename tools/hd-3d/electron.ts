// Prototipo (issue #373): lo mismo que run.ts dentro del proceso del motor de Electron (utilityProcess), como en la app, y
// cuánto tarda cada fotograma en llegar a una ventana y pintarse.
// Uso, desde la raíz (en node_modules para que encuentre koffi; opciones de run.ts, y HD_ROOT con la ruta del repositorio):
//   node apps/desktop/node_modules/esbuild/bin/esbuild tools/hd-3d/electron.ts --bundle --platform=node --external:koffi --external:electron --outfile=tools/node_modules/.hd-3d/electron.cjs
//   HD_ROOT=<raíz> apps/desktop/node_modules/electron/dist/electron.exe tools/node_modules/.hd-3d/electron.cjs --user-data-dir=<temporal> --rom=… --state=… --plan=… --out=… --bench
import { app, BrowserWindow, MessageChannelMain, utilityProcess } from 'electron';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { VideoFrame } from '@ss-link/core';
import { run } from './run';

const args = process.argv.filter((a) => (a.startsWith('--') && a.includes('=')) || ['--late', '--bench', '--wide'].includes(a));
const parent = (process as unknown as { parentPort?: { once(e: 'message', cb: (m: { ports: { postMessage(m: unknown): void; start(): void; on(e: 'message', cb: (m: { data: number }) => void): void }[] }) => void): void } }).parentPort;

if (parent)
  parent.once('message', ({ ports: [port] }) => {
    let last: VideoFrame | null = null;
    run(args, process.env.HD_ROOT!, (f) => (last = f))
      .then(async () => {
        // El envío, de uno en uno: copia como la app, manda, la ventana pinta y contesta.
        const times: number[] = [];
        const copies: number[] = [];
        let done: () => void = () => {};
        port.on('message', () => done());
        port.start();
        for (let i = 0; i < 120; i++) {
          const t = performance.now();
          const { rgba, width, height } = last!;
          const copy = rgba.slice();
          port.postMessage({ rgba: copy.buffer, width, height });
          copies.push(performance.now() - t);
          await new Promise<void>((ok) => (done = ok));
          times.push(performance.now() - t);
        }
        const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1].toFixed(2);
        console.log(`envío ${last!.width}x${last!.height}: en el motor ${mid(copies)} ms, hasta pintarse ${mid(times)} ms`);
        process.exit(0);
      })
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  });
else
  void app.whenReady().then(async () => {
    const page = join(app.getPath('userData'), 'hd.html');
    writeFileSync(page, `<canvas id=c></canvas><script>onmessage=null;const{ipcRenderer}=require('electron');ipcRenderer.on('port',(e)=>{const p=e.ports[0];const x=c.getContext('2d');p.onmessage=({data:d})=>{if(c.width!==d.width){c.width=d.width;c.height=d.height}x.putImageData(new ImageData(new Uint8ClampedArray(d.rgba),d.width,d.height),0,0);p.postMessage(1)}})</script>`);
    const win = new BrowserWindow({ width: 600, height: 800, show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
    await win.loadFile(page);
    const child = utilityProcess.fork(__filename, args, { stdio: 'pipe' });
    child.stdout?.pipe(process.stdout);
    child.stderr?.pipe(process.stderr);
    const { port1, port2 } = new MessageChannelMain();
    win.webContents.postMessage('port', null, [port1]);
    child.postMessage(null, [port2]);
    child.on('exit', (code) => {
      console.log(`motor cerrado: ${code}`);
      app.exit(code);
    });
  });
