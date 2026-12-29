// Saca un vídeo. `draft`: a media resolución y con una hoja de fotogramas, para revisarlo. `final`: el de publicar.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const [mode, name] = process.argv.slice(2);
if (!name || !['draft', 'final'].includes(mode)) {
  console.error('Uso: pnpm draft <nombre> · pnpm final <nombre>');
  process.exit(1);
}
const run = (command, args) => {
  const { status, stdout, error } = spawnSync(command, args, { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' });
  if (error) console.error(`No se ha podido abrir ${command}: ${error.message}`);
  if (status !== 0) process.exit(status ?? 1);
  return stdout;
};
if (mode === 'draft') run('ffprobe', ['-version']); // si falta, mejor saberlo antes de sacar el vídeo
mkdirSync('out', { recursive: true });
const file = mode === 'draft' ? `out/${name}-borrador.mp4` : `out/${name}.mp4`;
run(process.execPath, ['node_modules/@remotion/cli/remotion-cli.js', 'render', 'src/index.ts', name, file, '--muted', '--crf=18', '--color-space=bt709', '--log=error', ...(mode === 'draft' ? ['--scale=0.5'] : [])]);
if (mode === 'draft') {
  const seconds = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));
  const rows = Math.ceil((seconds * 2 + 1) / 10);
  run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=2,scale=230:-1,tile=10x${rows}:padding=5`, '-frames:v', '1', `out/${name}-hoja.png`]);
}
console.log(file);
