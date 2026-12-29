// Saca de una grabación del juego el trozo que usa un vídeo. De DS (256×384), solo la pantalla de arriba, a cuatro aumentos y sin
// emborronar los píxeles; de 3DS se graba ya solo la de arriba, a 3× (1200×720), y se queda como está.
// Si la toma parpadea en negro, repite el fotograma de antes: son centésimas de segundo, y en una hoja de fotogramas no siempre salen.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { flashes } from './src/flashes.ts';

const [source, name, from, seconds] = process.argv.slice(2);
if (!seconds || !/^[a-z0-9-]+-(Leo|Ana)$/.test(name)) {
  console.error('Uso: node take.mjs <grabación.mkv> <toma>-<Leo|Ana> <desde> <segundos>');
  process.exit(1);
}
const folder = fileURLToPath(new URL('public/takes/', import.meta.url));
mkdirSync(folder, { recursive: true });
const input = ['-v', 'error', '-y', '-ss', from, '-t', seconds, '-i', source];
const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width', '-of', 'csv=p=0', source], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error(`No se ha podido leer ${source}: ${probe.error?.message ?? probe.stderr}`);
  process.exit(1);
}
const ds = Number.parseInt(probe.stdout, 10) === 256;
const top = ds ? 'crop=256:192:0:0' : 'null';
const ffmpeg = (args) => {
  const { status, stdout, error } = spawnSync('ffmpeg', [...input, ...args], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 2 ** 28 });
  if (error) console.error(`No se ha podido abrir ffmpeg: ${error.message}`);
  if (status !== 0) process.exit(status ?? 1);
  return stdout;
};

const measured = ffmpeg(['-vf', `${top},signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-`, '-an', '-f', 'null', '-']);
const black = flashes([...measured.matchAll(/YAVG=([\d.]+)/g)].map((m) => Number(m[1])));
const clean = black.length ? `select='not(${black.map((n) => `eq(n,${n})`).join('+')})',fps=60,` : '';
const color = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
const filter = `${clean}${top},scale=${ds ? 1024 : 1200}:-1:flags=neighbor:out_color_matrix=bt709:out_range=tv,setsar=1`;
ffmpeg(['-vf', filter, '-an', '-c:v', 'libx264', '-crf', '12', '-pix_fmt', 'yuv420p', ...color, '-g', '30', `${folder}${name}.mp4`]);
console.log(`${name}: ${black.length ? `quitados ${black.length} fotogramas negros (${black.join(', ')})` : 'sin parpadeos'}`);
