// Hace de Electron para src/main/main.ts, que no cambia: solo lo que usa. La ventana está al otro lado de un WebSocket (shim.ts),
// y lo que es del sistema lo hace Rust (src-tauri/src/shell.rs).
import { decode, encode } from '../wire';
import { native, Response } from './globals';

/** Lo que pone quien lo arranca. */
const config = JSON.parse(native.config) as {
  args: string[];
  userData: string;
  resources: string;
  user: string;
  platform: string;
  workArea: { x: number; y: number; width: number; height: number };
};
const root = globalThis as unknown as Record<string, unknown> & { process: Record<string, unknown> };
Object.assign(root.process, { argv: config.args, execPath: config.args[0], resourcesPath: config.resources, platform: config.platform });

type Cb = (...a: never[]) => unknown;
class Emitter {
  private readonly all = new Map<string, Cb[]>();
  on(event: string, cb: Cb): this {
    this.all.set(event, [...(this.all.get(event) ?? []), cb]);
    return this;
  }
  once(event: string, cb: Cb): this {
    const one = ((...a: never[]) => {
      this.all.set(
        event,
        this.all.get(event)!.filter((x) => x !== one),
      );
      return cb(...a);
    }) as Cb;
    return this.on(event, one);
  }
  emit(event: string, ...a: unknown[]): void {
    for (const cb of this.all.get(event) ?? []) cb(...(a as never[]));
  }
}

const rust = (what: string, more: object = {}) => native.host(JSON.stringify({ do: what, ...more }));
/** Lo preguntado a Rust o a la ventana, hasta que contesten. */
const pending = new Map<number, (value: unknown, bytes: Uint8Array) => void>();
let last = 0;
const answer = (id: number, value: unknown, bytes: Uint8Array = new Uint8Array()) => {
  pending.get(id)?.(value, bytes);
  pending.delete(id);
};
const ask = <T>(send: (id: number) => void) =>
  new Promise<T>((ok) => {
    pending.set(++last, (value) => ok(value as T));
    send(last);
  });

const toWindow = (m: object) => native.post(encode(m));

/** Un motor en su proceso. */
class Child extends Emitter {
  readonly id = ++last;
  arrived!: (hello: object) => void; // antes que `hello`, que lo pone
  /** Cómo le habla la ventana. */
  readonly hello = new Promise<object>((ok) => (this.arrived = ok));
  constructor() {
    super();
    children.set(this.id, this);
    rust('fork', { id: this.id });
  }
  postMessage(m: unknown, [port]: Port[] = []): void {
    if (port) port.other.child = this;
    rust('tell', { id: this.id, m });
  }
  kill(): void {
    rust('kill', { id: this.id });
  }
}
const children = new Map<number, Child>();
export const utilityProcess = { fork: () => new Child() };

/** Los dos extremos de un canal: uno se le da al motor, y el otro, a la ventana. */
class Port {
  other!: Port;
  child?: Child;
}
export class MessageChannelMain {
  readonly port1 = new Port();
  readonly port2 = new Port();
  constructor() {
    this.port1.other = this.port2;
    this.port2.other = this.port1;
  }
}

type Handler = (event: { returnValue?: unknown }, ...args: unknown[]) => unknown;
const handlers = new Map<string, Handler>();
const listeners = new Map<string, Handler>();
export const ipcMain = {
  handle: (channel: string, cb: Handler) => void handlers.set(channel, cb),
  on: (channel: string, cb: Handler) => void listeners.set(channel, cb),
};

class WebContents extends Emitter {
  send(event: string, ...args: unknown[]): void {
    toWindow({ event, args });
  }
  postMessage(event: string, _m: unknown, [port]: Port[]): void {
    void port.child!.hello.then((hello) => this.send(event, hello));
  }
  setAudioMuted(): void {
    muted = true;
  }
  setWindowOpenHandler(): void {} // la página no puede abrir ventanas en ningún sitio: no hay quien lo pida
  async executeJavaScript(js: string): Promise<unknown> {
    rust('eval', { js });
    return undefined;
  }
  async capturePage(): Promise<never> {
    throw new Error('Aquí no se puede capturar la ventana');
  }
}
let muted = false;
/** La de la app: solo abre una. */
const windows: BrowserWindow[] = [];

export class BrowserWindow extends Emitter {
  readonly webContents = new WebContents();
  private open = true;
  constructor(private readonly options: { width: number; height: number; x?: number; y?: number; title: string }) {
    super();
    windows.push(this);
  }
  removeMenu(): void {}
  loadFile(): void {
    const { width, height, x, y, title } = this.options;
    rust('window', { width, height, x, y, title, muted });
  }
  isDestroyed = () => !this.open;
  isMinimized = () => false; // `focus` ya la saca de la barra de tareas
  restore(): void {}
  show(): void {}
  focus(): void {
    rust('focus');
  }
  /** Como al pulsar la X: la app puede pedir un rato. */
  close(): void {
    let wait = false;
    this.emit('close', { preventDefault: () => (wait = true) });
    if (!wait) this.destroy();
  }
  destroy(): void {
    if (!this.open) return;
    this.open = false;
    rust('destroy');
    app.emit('window-all-closed');
  }
}

let languages: readonly string[] = [];
let done = false;
class App extends Emitter {
  readonly isPackaged = true; // los núcleos están en los recursos, los ponga quien los ponga
  private data = config.userData;
  getVersion = () => 'prototipo-tauri';
  getName = () => 'ss-link';
  getAppPath = () => '';
  getPath = (name: string) => (name === 'userData' ? this.data : '');
  setPath = (_name: string, path: string) => void (this.data = path);
  /** Los dice la ventana al conectarse, que es antes de que nadie los necesite. */
  getPreferredSystemLanguages = () => languages;
  requestSingleInstanceLock = () => {
    native.mkdir(this.data);
    return native.lock(`${this.data}/abierta`);
  };
  setAppUserModelId(): void {}
  whenReady = async () => {};
  quit(): void {
    done = true;
    rust('quit');
  }
}
export const app = new App();
export const autoUpdater = new Emitter();
export const screen = { getPrimaryDisplay: () => ({ workArea: config.workArea }) };
export const shell = { openExternal: async (url: string) => rust('open', { url }) };
export const nativeImage = { createFromBuffer: () => ({ isEmpty: () => false }) };

interface Box {
  message: string;
  detail?: string;
  buttons: string[];
  cancelId: number;
  defaultId: number;
}
interface FileBox {
  title: string;
  defaultPath?: string;
  filters: { name: string; extensions: string[] }[];
}
export const dialog = {
  /** Lo pinta la ventana: los del sistema no dejan poner tantos botones. */
  showMessageBox: async (_win: BrowserWindow, { message, detail, buttons, cancelId, defaultId }: Box) => ({
    response: await ask<number>((id) => toWindow({ event: 'ask', args: [{ id, message, detail, buttons, cancelId, defaultId }] })),
  }),
  async showOpenDialog(_win: BrowserWindow, { title, defaultPath, filters }: FileBox) {
    const path = await ask<string | null>((id) => rust('pick', { id, title, dir: defaultPath, filters }));
    return { canceled: path === null, filePaths: path === null ? [] : [path] };
  },
  /** `defaultPath`: el nombre que se propone. */
  async showSaveDialog(_win: BrowserWindow, { title, defaultPath, filters }: FileBox) {
    const path = await ask<string | null>((id) => rust('pick', { id, title, save: defaultPath ?? '', filters }));
    return { canceled: path === null, filePath: path ?? '' };
  },
};

interface Request {
  method?: string;
  body?: string;
}
root.fetch = (url: string, { body }: Request = {}) =>
  new Promise((ok, fail) => {
    pending.set(++last, (status, bytes) => {
      if (status === 0) return fail(new Error(`No se pudo descargar ${url}`));
      ok(new Response(bytes, { status: status as number }));
    });
    rust('fetch', { id: last, url, body });
  });

interface FromWindow {
  id?: number;
  channel: string;
  args: unknown[];
}
const heard = (m: { t: string; id: number; value: unknown; hello: object; m: unknown; code: number }, bytes: Uint8Array) => {
  const child = children.get(m.id);
  if (m.t === 'answer') answer(m.id, m.value, bytes);
  else if (m.t === 'hello') child?.arrived(m.hello);
  else if (m.t === 'child') child?.emit('message', m.m);
  else if (m.t === 'exit') {
    children.delete(m.id);
    child?.emit('exit', m.code);
  } else if (m.t === 'second-instance') app.emit('second-instance');
};
Object.assign(root, {
  __open() {},
  __closed() {},
  __host: (json: string, bytes: Uint8Array) => heard(JSON.parse(json), bytes),
  __message(data: ArrayBuffer) {
    const { id, channel, args } = decode(data) as FromWindow;
    if (channel === 'hello') {
      languages = args[0] as string[];
      return windows[0]?.webContents.emit('did-finish-load');
    }
    if (channel === 'answer') return answer(args[0] as number, args[1]);
    const event: { returnValue?: unknown } = {};
    listeners.get(channel)?.(event, ...args);
    if (id === undefined) return;
    if ('returnValue' in event) return toWindow({ id, value: event.returnValue });
    Promise.resolve()
      .then(() => {
        const handler = handlers.get(channel);
        if (!handler) throw new Error(`Aquí no hay «${channel}»`);
        return handler(event, ...args);
      })
      .then(
        (value) => toWindow({ id, value }),
        (err: unknown) => toWindow({ id, error: err instanceof Error ? err.message : String(err) }),
      );
  },
  /** Quien lo ha arrancado se va: como cerrar la ventana. */
  __stop: () => (windows[0] ? windows[0].close() : app.quit()),
  __done: () => done,
});
