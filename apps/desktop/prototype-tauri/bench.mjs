// PROTOTIPO (#544). La misma ventana y el mismo motor en Electron y en Tauri, por turnos, con la misma ROM y sin partida.
// Con SS_SAV, una copia de esa partida para cada vuelta.
// SS_ELECTRON_ARGS: opciones de más para Electron (--no-sandbox en un Linux que no le deja aislar sus procesos).
// Uso: node bench.mjs <rom> <núcleos> <bun.exe> <carpeta temporal> [vueltas]
import { execFile, spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const { WebSocketServer } = createRequire(import.meta.url)('ws');
const here = fileURLToPath(new URL('.', import.meta.url));
const [rom, cores, bun, temp, rounds = '5'] = process.argv.slice(2);
const only = process.env.ONLY?.split(';');
const run = promisify(execFile);
const electron = createRequire(new URL('../package.json', import.meta.url))('electron');
const tauri = join(here, 'src-tauri/target/release/ss-link-prototype' + (process.platform === 'win32' ? '.exe' : ''));
/** Una ventana tapada por otra se duerme: aquí no, o la vuelta no mediría nada. */
const NO_OCCLUSION = 'CalculateNativeWinOcclusion';
const engine = join(here, 'dist-sidecar/engine.cjs');
const variants = {
  rust: (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores }],
  'rust aparte': (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_ENGINE: 'split' }],
  'rust sin comprimir': (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_RAW: '1' }],
  electron: (data) => [
    electron,
    [
      join(here, 'dist-electron'),
      `--rom=${rom}`,
      `--data-dir=${data}`,
      `--disable-features=${NO_OCCLUSION}`,
      ...(process.env.SS_ELECTRON_ARGS?.split(' ') ?? []),
    ],
    {},
  ],
  'tauri+bun': (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_ENGINE: `${bun}|${engine}` }],
  'tauri+bun, sin worker': (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_ENGINE: `${bun}|${engine}`, SS_WORKER: '0' }],
  'tauri+node': (data) => [tauri, [], { SS_ROM: rom, SS_DATA: data, SS_CORES: cores, SS_ENGINE: `${process.execPath}|${engine}` }],
};

/** Los procesos de Linux, de /proc. `started` distingue un PID reutilizado. */
function linuxProcesses() {
  return readdirSync('/proc')
    .filter((d) => /^\d+$/.test(d))
    .flatMap((pid) => {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
        const v = stat.slice(stat.lastIndexOf(')') + 2).split(' '); // el nombre puede llevar espacios y paréntesis
        return [
          {
            pid: Number(pid),
            parent: Number(v[1]),
            name: stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')')),
            ticks: Number(v[11]) + Number(v[12]),
            started: v[19],
          },
        ];
      } catch {
        return [];
      } // ha acabado mientras se miraba
    });
}
function linuxTree(root) {
  const all = linuxProcesses();
  const mine = new Set([root]);
  for (let before = 0; before !== mine.size;) {
    before = mine.size;
    for (const p of all) if (mine.has(p.parent)) mine.add(p.pid);
  }
  return all.filter((p) => mine.has(p.pid));
}
/** PSS (MB): lo compartido se reparte entre quienes lo usan, y así Electron y WebKit se cuentan igual. */
const pss = (pid) => Number(/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]) / 1024;

/** CPU (s) y memoria (MB; privada en Windows, PSS en Linux) de un proceso y todos sus hijos. */
async function tree(root) {
  if (process.platform === 'linux') {
    const own = linuxTree(root);
    const at = performance.now();
    const each = own.map((p) => ({ ...p, mb: pss(p.pid) }));
    return {
      at,
      cpu: own.reduce((n, p) => n + p.ticks, 0) / 100,
      mb: each.reduce((n, p) => n + p.mb, 0),
      processes: each.map((p) => `${p.name} ${Math.round(p.mb)}`),
    };
  }
  const { stdout } = await run(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,KernelModeTime,UserModeTime,PrivatePageCount | ConvertTo-Json -Compress',
    ],
    { maxBuffer: 1 << 26 },
  );
  const all = JSON.parse(stdout);
  const mine = new Set([root]);
  for (let before = 0; before !== mine.size;) {
    before = mine.size;
    for (const p of all) if (mine.has(p.ParentProcessId)) mine.add(p.ProcessId);
  }
  const own = all.filter((p) => mine.has(p.ProcessId));
  return {
    at: performance.now(),
    cpu: own.reduce((n, p) => n + p.KernelModeTime + p.UserModeTime, 0) / 1e7,
    mb: own.reduce((n, p) => n + p.PrivatePageCount, 0) / 1048576,
    processes: own.map((p) => `${p.Name} ${Math.round(p.PrivatePageCount / 1048576)}`),
  };
}

/** Una compilación de otro proyecto a la vez estropea la medida: se espera a que acabe, y la vuelta en la que aparece se repite. */
const building = async () =>
  process.platform === 'linux'
    ? linuxProcesses().some((p) => p.name === 'rustc')
    : /rustc\.exe/i.test((await run('tasklist', ['/FI', 'IMAGENAME eq rustc.exe', '/NH'])).stdout);
async function quiet() {
  for (let calm = 0, i = 0; calm < 3; i++) {
    if (i > 240) throw new Error('El PC no para de compilar');
    calm = (await building()) ? 0 : calm + 1;
    await new Promise((r) => setTimeout(r, 1000));
  }
}
const chosen = Object.keys(variants).filter((v) => !only || only.includes(v));
const server = new WebSocketServer({ host: '127.0.0.1', port: 47831 });
let busy = false;
async function once(name, round) {
  const data = join(temp, `${name}-${round}`);
  mkdirSync(data, { recursive: true });
  if (process.env.SS_SAV) {
    mkdirSync(join(data, 'saves'), { recursive: true });
    copyFileSync(process.env.SS_SAV, join(data, 'saves', `${basename(rom).replace(/\.\w+$/, '')}.sav`));
  }
  const [exe, args, env] = variants[name](data);
  const started = performance.now();
  const child = spawn(exe, args, { env: { ...process.env, SS_BENCH: NO_OCCLUSION, ...env }, stdio: 'ignore' });
  const result = await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error(`${name}: no contesta`)), 75000);
    child.once('exit', (c) => fail(new Error(`${name}: se ha cerrado (${c})`)));
    server.once('connection', (socket) => {
      const openMs = performance.now() - started;
      const usage = {};
      busy = false;
      const samples = [];
      socket.on('message', (raw) => {
        const m = JSON.parse(raw);
        if (m.start) samples.push(tree(child.pid).then((s) => (usage[m.start] = [s])));
        else if (m.end) samples.push(tree(child.pid).then((s) => usage[m.end].push(s)));
        if (m.start || m.end)
          samples.push(
            building().then((y) => {
              if (y) busy = true;
            }),
          );
        if (m.done)
          void Promise.all(samples).then(() => {
            clearTimeout(timer);
            ok({ openMs, usage, ...m });
          }, fail);
      });
    });
  }).finally(async () => {
    child.removeAllListeners('exit');
    const gone = new Promise((r) => child.once('exit', r));
    if (process.platform === 'linux') {
      const own = linuxTree(child.pid);
      child.kill('SIGTERM');
      await Promise.race([gone, new Promise((r) => setTimeout(r, 6000))]);
      const left = linuxProcesses().filter((p) => own.some((o) => o.pid === p.pid && o.started === p.started));
      for (const p of left)
        try {
          process.kill(p.pid, 'SIGKILL');
        } catch {
          /* ya ha acabado */
        }
    } else if (child.exitCode === null) {
      await run('taskkill', ['/PID', String(child.pid)]).catch(() => {});
      await Promise.race([gone, new Promise((r) => setTimeout(r, 6000))]);
      if (child.exitCode === null) await run('taskkill', ['/PID', String(child.pid), '/T', '/F']).catch(() => {});
    }
  });
  writeFileSync(join(temp, `${name}-${round}.png`), Buffer.from((result.picture ?? ',').split(',')[1], 'base64'));
  delete result.picture;
  for (const p of result.phases) {
    const [a, b] = result.usage[p.speed];
    p.cores = (b.cpu - a.cpu) / ((b.at - a.at) / 1000);
    p.mb = b.mb;
    p.processes = b.processes.length;
    p.detail = b.processes;
  }
  return result;
}

const f = (n, d = 1) => (n === null || n === undefined ? '-' : n.toFixed(d));
const results = [];
for (let round = 1; round <= Number(rounds); round++)
  for (const name of chosen) {
    if (!existsSync(variants[name]('')[0])) throw new Error(`Falta ${name}`);
    try {
      let r;
      for (let left = 4; ; left--) {
        await quiet();
        r = await once(name, round);
        if (!busy) break;
        if (!left) throw new Error('otra compilación a la vez, cuatro veces');
        console.log(`${round} ${name}: se repite, había otra compilación`);
      }
      results.push({ name, round, ...r });
      for (const p of r.phases)
        console.log(
          `${round} ${name.padEnd(22)} ${p.speed}x real ${f(Math.min(...p.real), 2)}-${f(Math.max(...p.real), 2)} | img/s ${f(p.images)} dist ${p.distinct} | ${f(p.bytes / 1000, 0)} KB | transporte p50 ${f(p.transportMs.p50, 2)} p95 ${f(p.transportMs.p95, 2)} p99 ${f(p.transportMs.p99, 2)} max ${f(p.transportMs.max)} | ida p99 ${f(p.upMs.p99)} vuelta p99 ${f(p.downMs.p99)} (socket ${f(p.socketMs.p99)}) | motor p50 ${f(p.engineMs.p50, 2)} p99 ${f(p.engineMs.p99, 1)} max ${f(p.engineMs.max, 1)} | ms/s núcleo ${f(p.share.core)} lecturas ${f(p.share.read)} (${f(p.share.reads, 0)}) TS ${f(p.share.ts)} | refresco p50 ${f(p.refreshMs.p50, 2)} p99 ${f(p.refreshMs.p99)} | hueco img p99 ${f(p.imageGapMs.p99)} max ${f(p.imageGapMs.max)} | sonido max ${f(p.audioGapMs.max)} >70: ${p.audioLate} | CPU ${f(p.cores, 2)} mem ${f(p.mb, 0)} (${p.processes}) | ${r.visible} foco=${r.focused} ${r.sound} libre=${r.free} err=${r.errors.length}${Math.min(...p.real) < p.speed * 0.9 ? ` ${r.orders}` : ''}`,
        );
    } catch (err) {
      console.log(`${round} ${name} FALLO ${err.message}`);
      results.push({ name, round, failed: err.message });
    }
  }
writeFileSync(join(temp, 'results.json'), JSON.stringify(results, null, 1));
const mid = (v) => {
  const s = v.filter((x) => typeof x === 'number').sort((a, b) => a - b);
  return s.length ? `${f(s[s.length >> 1], 2)} (${f(s[0], 2)}-${f(s.at(-1), 2)})` : '-';
};
console.log('\nmediana (mínimo-máximo) entre vueltas');
for (const speed of [1, 5])
  for (const name of chosen) {
    const p = results.filter((r) => r.name === name && !r.failed).map((r) => r.phases.find((x) => x.speed === speed));
    const v = (get) => mid(p.map(get));
    console.log(
      `${speed}x ${name}: n=${p.length} real ${v((x) => x.real.reduce((a, b) => a + b, 0) / x.real.length)} | img/s ${v((x) => x.images)} | transporte p50 ${v((x) => x.transportMs.p50)} p99 ${v((x) => x.transportMs.p99)} | motor p50 ${v((x) => x.engineMs.p50)} p99 ${v((x) => x.engineMs.p99)} | ms por s: núcleo ${v((x) => x.share.core)} lecturas ${v((x) => x.share.read)} TS ${v((x) => x.share.ts)} | hueco img p99 ${v((x) => x.imageGapMs.p99)} | sonido max ${v((x) => x.audioGapMs.max)} | núcleos ${v((x) => x.cores)} | MB ${v((x) => x.mb)}`,
    );
  }
console.log('abrir hasta tener motor (ms):', chosen.map((n) => `${n} ${mid(results.filter((r) => r.name === n).map((r) => r.openMs))}`).join(' | '));
server.close();
process.exit(0);
