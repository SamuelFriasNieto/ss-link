// Ejecuta SoulSilver sin ventana con una COPIA de la partida, pulsa botones y vuelca RAM/capturas.
// Uso: npm run build && node tools/headless.js <proyecto> <rom> <copia.sav> <carpeta-salida> <plan.json>
// Nunca le pases tu .sav original: usa una copia.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const [proj, romPath, savPath, outDir, planPath] = process.argv.slice(2);
const { LibretroCore } = require(path.join(proj, 'apps/desktop/dist/core/libretro.js'));
const { JOYPAD, DEVICE_JOYPAD } = require(path.join(proj, 'apps/desktop/dist/core/libretro-types.js'));

fs.mkdirSync(outDir, { recursive: true });
const work = fs.mkdtempSync(path.join(outDir, 'core-'));
let frame = null;
const held = new Set();
const core = new LibretroCore(path.join(proj, 'cores/melondsds_libretro.dll'), { system: work, save: work }, {
  video: (rgba, w, h) => (frame = { rgba: rgba.slice(), w, h }),
  audio: () => {},
  input: (port, dev, _i, id) => (port === 0 && dev === DEVICE_JOYPAD && held.has(id) ? 1 : 0),
});
core.loadGame(romPath);
const sav = core.memory(0);
const data = fs.readFileSync(savPath);
sav.set(data.subarray(0, sav.length));
core.writeMemory(0, sav);

function png(file) {
  const { rgba, w, h } = frame;
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, body) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const tb = Buffer.concat([Buffer.from(type), body]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(tb));
    return Buffer.concat([len, tb, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  fs.writeFileSync(file, Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]));
}

// plan: lista de pasos { wait: n } | { press: "A"|"START"|..., frames: n } | { shot: "nombre" } | { dump: "nombre" }
const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));
let f = 0;
const run = (n) => { for (let i = 0; i < n; i++, f++) core.runFrame(); };
for (const step of plan) {
  if (step.wait) run(step.wait);
  if (step.press) {
    for (const b of step.press.split('+')) held.add(JOYPAD[b]);
    run(step.frames ?? 6);
    held.clear();
    run(step.after ?? 0);
  }
  if (step.shot && frame) png(path.join(outDir, step.shot + '.png'));
  if (step.dump) fs.writeFileSync(path.join(outDir, step.dump + '.ram'), core.memory(2));
}
console.log('frames', f, 'ram', core.memory(2).length, 'sav', sav.length);
core.unload();
fs.rmSync(work, { recursive: true, force: true });
