// PROTOTIPO (#544). El motor de Electron, tal cual, con las marcas de tiempo de stamp.ts.
import { stamped } from './stamp';

const parent = process.parentPort as unknown as { on(e: string, cb: (e: { ports: never[] }) => void): void };
const on = parent.on.bind(parent);
parent.on = (event, cb) =>
  on(event, (e) => {
    e.ports?.forEach((p) => stamped(p));
    cb(e);
  });
