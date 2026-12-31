// PROTOTIPO: arranca el motor sin ventana, le pide 3 s de refrescos a 60 Hz y cuenta lo que contesta.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const { WebSocket } = createRequire(import.meta.url)('ws');
const [exe, ...args] = process.argv.slice(2);
const p = spawn(exe, args, { stdio: ['pipe', 'pipe', 'inherit'] });
p.on('exit', (c) => console.log('salida del motor:', c));
p.stdout.once('data', (d) => {
  const { port, token } = JSON.parse(d);
  const bad = new WebSocket(`ws://127.0.0.1:${port}/x`);
  bad.on('error', (e) => console.log('sin clave:', e.message));
  const s = new WebSocket(`ws://127.0.0.1:${port}/${token}`);
  const n = {};
  s.on('message', (raw) => {
    const m = JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)));
    n[m.t] = (n[m.t] ?? 0) + 1;
    if (m.t === 'session' || m.t === 'error' || m.t === 'speed') console.log(JSON.stringify(m).slice(0, 160));
    if (m.t === 'frame') send({ t: 'frame-ack' });
  });
  const send = (m) => {
    const b = Buffer.from(JSON.stringify(m));
    const h = Buffer.alloc(4);
    h.writeUInt32LE(b.length);
    s.send(Buffer.concat([h, b]));
  };
  s.on('open', () => {
    const i = setInterval(() => send({ t: 'refresh', at: performance.now() }), 16);
    setTimeout(
      () => {
        clearInterval(i);
        console.log(n);
        p.stdin.end();
      },
      Number(process.env.SS_FOR ?? 4000),
    );
  });
});
