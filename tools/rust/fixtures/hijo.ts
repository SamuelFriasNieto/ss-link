// Acaba de la manera que le digan.
import { execFile, fork, spawn } from 'node:child_process';
import { LAUNCHER } from '../inside';

const how = process.argv[2];
if (how === 'uno') {
  console.log('soy uno');
  process.exit(7);
  console.log('esto no sale');
}
if (how === 'lanza') throw new Error('lanza al cargar');
if (how === 'promesa') void Promise.reject(new Error('nadie la mira'));
if (how === 'temporizador') setTimeout(() => {
  throw new Error('lanza después');
}, 5);
if (how === 'mirada') Promise.reject(new Error('sí la miran')).catch(() => console.log('mirada'));
if (how === 'turnos')
  void (async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    console.log('todos los turnos');
  })();
if (how === 'mucho') {
  for (let i = 0; i < 2000; i++) console.log(`línea ${i} ${'x'.repeat(200)}`);
  process.exit(0);
}
if (how === 'mensajes') {
  process.on('disconnect', () => process.exit(0));
  process.on('message', (m: { n: number }) => {
    process.send!({ n: m.n * 2 });
    if (m.n === 3) process.exit(5);
  });
  process.send!('listo');
}
if (how === 'sala') {
  const ws = new WebSocket(process.argv[3]);
  ws.onopen = () => ws.send('hola');
  ws.onmessage = ({ data }) => {
    console.log(`llega ${data}`);
    ws.close();
  };
  ws.onclose = () => console.log('cerrado');
}
if (how === 'procesos') {
  const again = (...args: string[]) => [...process.execArgv, __filename, ...args];
  const child = spawn(process.execPath, again('uno'), { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SS_UNA: 'otra' } });
  const said: Buffer[] = [];
  child.stdout.on('data', (d: Buffer) => said.push(d));
  child.on('close', (code) => {
    console.log(`spawn: ${code} ${Buffer.concat(said).toString().trim()}`);
    execFile(process.execPath, again('lanza'), { encoding: 'utf8' }, (err, stdout, stderr) => {
      console.log(`execFile: ${!!err} «${stdout}» ${stderr.includes('lanza al cargar')}`);
      const other = fork(__filename, ['mensajes'], { execArgv: process.execArgv });
      other.on('message', (m) => {
        console.log(`fork: ${JSON.stringify(m)}`);
        if (m === 'listo') other.send({ n: 3 });
      });
      other.on('exit', (end) => {
        console.log(`fork acaba: ${end}`);
        const inRust = fork(LAUNCHER, [__filename, 'mensajes'], { execArgv: process.execArgv });
        inRust.on('message', (m) => m === 'listo' && inRust.send({ n: 3 }));
        inRust.on('exit', (last) => console.log(`y en Rust: ${last}`));
      });
    });
  });
}
