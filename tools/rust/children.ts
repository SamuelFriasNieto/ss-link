// `spawn`, `fork` y `execFile` para una herramienta que corre dentro del motor: el proceso lo abre el lanzador, que está en Node.
import { asBuffer } from '../../apps/desktop/prototype-tauri/quickjs/buffer';
import type { ChildOptions, FromProgram, ToProgram } from './messages';

// Cada evento lleva lo suyo, como en Node.
// oxlint-disable-next-line typescript/no-explicit-any
type Listener = (...a: any[]) => void;
class Emitter {
  private readonly all = new Map<string, Listener[]>();
  on(event: string, cb: Listener) {
    this.all.set(event, [...(this.all.get(event) ?? []), cb]);
    return this;
  }
  once(event: string, cb: Listener) {
    const one: Listener = (...a) => {
      this.all.set(
        event,
        this.all.get(event)!.filter((x) => x !== one),
      );
      cb(...a);
    };
    return this.on(event, one);
  }
  emit(event: string, ...a: unknown[]) {
    this.all.get(event)?.forEach((cb) => cb(...a));
  }
}

export function childProcesses(post: (m: FromProgram) => void) {
  const running = new Map<number, Child>();
  let next = 0;
  class Child extends Emitter {
    readonly stdout = new Emitter();
    readonly stderr = new Emitter();
    exitCode: number | null = null;
    private readonly id = ++next;
    constructor(kind: 'spawn' | 'fork', file: string, args: readonly string[], { stdio, env, cwd, execArgv }: ChildOptions = {}) {
      super();
      running.set(this.id, this);
      post({ t: 'child', id: this.id, kind, file, args: [...args], options: { stdio, env, cwd, execArgv } });
    }
    send(m: unknown) {
      post({ t: 'child-send', id: this.id, m });
      return true;
    }
    kill() {
      post({ t: 'child-kill', id: this.id });
      return true;
    }
    heard(m: Extract<ToProgram, { t: 'child' }>) {
      if (m.e === 'stdout' || m.e === 'stderr') return this[m.e].emit('data', asBuffer(m.data as Uint8Array));
      if (m.e === 'error') return this.emit('error', new Error(String(m.data)));
      if (m.e === 'exit') this.exitCode = m.data as number | null;
      // Sin quien lo espere, Node acaba al cerrarse el último: aquí igual.
      if (m.e === 'close') running.delete(this.id);
      this.emit(m.e, m.data);
    }
  }
  return {
    heard: (m: Extract<ToProgram, { t: 'child' }>) => running.get(m.id)?.heard(m),
    /** Si queda alguno en marcha. */
    any: () => running.size > 0,
    spawn: (program: string, args: readonly string[], options?: ChildOptions) => new Child('spawn', program, args, options),
    fork: (file: string, args: readonly string[], options?: ChildOptions) => new Child('fork', file, args, options),
    execFile(program: string, args: readonly string[], _options: unknown, done: (err: Error | null, stdout: string, stderr: string) => void) {
      const child = new Child('spawn', program, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const said = { stdout: [] as Uint8Array[], stderr: [] as Uint8Array[] };
      for (const from of ['stdout', 'stderr'] as const) child[from].on('data', (d: Uint8Array) => said[from].push(d));
      const text = (from: 'stdout' | 'stderr') => Buffer.concat(said[from]).toString();
      child.on('error', (err: Error) => done(err, '', ''));
      child.on('close', (code: number | null) => done(code ? new Error(`Ha acabado con ${code}`) : null, text('stdout'), text('stderr')));
      return child;
    },
  };
}
