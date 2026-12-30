// PROTOTIPO (#548). Mide en un móvil de verdad si pedir velocidad al procesador (src-tauri/src/pace.rs) hace llegar antes las
// imágenes. Con la APK instalada y el juego abierto en el móvil, por adb: quita y pone la ayuda por turnos, sin cerrar el juego.
// Uso: node ritmo.mjs [turnos=3] [segundos por turno=20]. El adb, en ADB si no está en el PATH.
import { execFileSync, spawn } from 'node:child_process';

const [turns = 3, seconds = 20] = process.argv.slice(2).map(Number);
const ADB = process.env.ADB ?? 'adb';
const adb = (...a) => execFileSync(ADB, a, { encoding: 'utf8' }).trim();
const prop = (n) => adb('shell', 'getprop', n);
const pace = (value) => adb('shell', 'setprop', 'debug.sslink.pace', `'${value}'`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

console.log(`${prop('ro.product.manufacturer')} ${prop('ro.product.model')} · Android ${prop('ro.build.version.release')} · ${prop('ro.soc.model')}`);
if (!adb('shell', 'ps -A -o NAME').split(/\s+/).includes('dev.sslink.prototype')) throw new Error('Abre antes un juego en el móvil');
const lines = [];
adb('logcat', '-c');
const log = spawn(ADB, ['logcat', '-v', 'raw'], { stdio: ['ignore', 'pipe', 'ignore'] });
let rest = '';
log.stdout.on('data', (d) => {
  const all = (rest + d).split('\n');
  rest = all.pop();
  for (const l of all) if (l.includes('RITMO {')) lines.push(JSON.parse(l.slice(l.indexOf('{'))));
});
try {
  for (let turn = 0; turn < turns; turn++)
    for (const value of ['off,log', 'log']) {
      pace(value);
      await wait(seconds * 1000);
    }
} finally {
  pace('');
  log.kill();
}
// Lo primero de cada turno mezcla los dos modos: aquel en el que cambia no cuenta.
const clean = lines.filter((l, i) => i > 0 && lines[i - 1].off === l.off);
const middle = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
for (const off of [true, false]) {
  const these = clean.filter((l) => l.off === off);
  if (!these.length) throw new Error('El móvil no ha dicho nada: ¿está el juego a la vista y en marcha?');
  const { adpf, hilos } = these.at(-1);
  console.log(
    `${off ? 'sin ayuda' : 'con ayuda'}: mediana ${middle(these.map((l) => l.mediana)).toFixed(1)} ms, una de cada cien ${middle(these.map((l) => l.p99)).toFixed(1)} ms o más (${these.length} medidas, ${hilos} hilos${off ? '' : adpf ? '' : '; este móvil no tiene ADPF: no puede cambiar nada'})`,
  );
}
