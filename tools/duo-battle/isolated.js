// Desde la raíz, node -r ./tools/duo-battle/isolated.js tools/duo-battle/cli.ts <rom> <copia> ...
// Si Windows deniega las tuberías de esbuild y fork, Node quita los tipos en el proceso
// actual y cada jugador usa un directorio temporal. El compilador no sirve: su API abre otro
// proceso con tuberías. El motor y el CLI son los mismos.
const fs = require('node:fs');
const { join, resolve } = require('node:path');
const { tmpdir } = require('node:os');
const { serialize, deserialize } = require('node:v8');
const childProcess = require('node:child_process');
const { registerHooks, stripTypeScriptTypes } = require('node:module');
const { fileURLToPath } = require('node:url');

// Los .ts se cargan como módulos ES, que no tienen lo que las herramientas usan de CommonJS.
// En una sola línea, para no mover las del mapa que dice a qué línea del .ts corresponde cada una.
const COMMONJS =
  "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url), __filename = import.meta.filename, __dirname = import.meta.dirname; ";
const ENDINGS = ['.ts', '/index.ts'];

process.setSourceMapsEnabled(true);
registerHooks({
  resolve(name, context, next) {
    if (name.endsWith('.json')) return { ...next(name, context), importAttributes: { type: 'json' } };
    try {
      return next(name, context);
    } catch (err) {
      if (!/^\.{1,2}(\/|$)/.test(name)) throw err;
      for (const ending of ENDINGS) {
        try {
          return next(name + ending, context);
        } catch {
          // la siguiente terminación
        }
      }
      throw err;
    }
  },
  load(url, context, next) {
    if (!url.startsWith('file:') || !url.endsWith('.ts')) return next(url, context);
    const source = fs.readFileSync(fileURLToPath(url), 'utf8');
    const code = stripTypeScriptTypes(source, { mode: 'transform', sourceMap: true, sourceUrl: url });
    return { format: 'module', shortCircuit: true, source: COMMONJS + code };
  },
});

// Cada sentido tiene un único escritor. El lector solo ve mensajes completos y en orden.
// El sondeo cubre avisos perdidos o agrupados por fs.watch.
function channel(dir, incoming, outgoing, receive) {
  let seq = 0;
  let next = 0;
  let closed = false;
  function drain() {
    while (!closed) {
      const file = join(dir, incoming + next);
      if (!fs.existsSync(file)) break;
      const data = fs.readFileSync(file);
      fs.unlinkSync(file);
      next++;
      receive(deserialize(data));
    }
  }
  const watcher = fs.watch(dir, drain);
  const poll = setInterval(drain, 100);
  return {
    send(data) {
      const file = join(dir, outgoing + seq++);
      fs.writeFileSync(file + '.tmp', serialize(data));
      fs.renameSync(file + '.tmp', file);
    },
    close() {
      closed = true;
      watcher.close();
      clearInterval(poll);
    },
  };
}

const player = resolve('tools/duo-battle/player.ts');
// Aquí el juego no corre en el motor de Rust: el lanzador necesita las tuberías que este entorno no deja abrir.
const launcher = resolve('tools/rust/launch.ts');
const key = 'SS_LINK_DUO_CHANNEL';
if (process.env[key] && resolve(process.argv[1]) === player) {
  const dir = process.env[key];
  const box = channel(dir, 'order', 'answer', (message) => {
    if (message === null) process.exit(0);
    process.emit('message', message);
  });
  process.send = box.send;
  setInterval(() => {
    if (!fs.existsSync(dir)) process.exit(1);
  }, 1000);
} else {
  const fork = childProcess.fork;
  childProcess.fork = (file, args, options) => {
    if (resolve(file) !== launcher || resolve(args[0]) !== player) return fork(file, args, options);
    const dir = fs.mkdtempSync(join(tmpdir(), 'ss-duo-ipc-'));
    const child = childProcess.spawn(process.execPath, ['-r', __filename, ...args], {
      env: { ...process.env, [key]: dir },
      stdio: ['ignore', 'ignore', process.env.DUO_DEBUG ? 'inherit' : 'ignore'],
      windowsHide: true,
    });
    const box = channel(dir, 'answer', 'order', (message) => child.emit('message', message));
    child.send = box.send;
    child.kill = () => {
      if (child.exitCode === null) box.send(null);
    };
    function cleanup() {
      process.off('exit', cleanup);
      box.close();
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
    process.on('exit', cleanup);
    child.once('close', cleanup);
    return child;
  };
}
