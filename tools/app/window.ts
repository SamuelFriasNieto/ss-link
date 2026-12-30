// Una ventana de la app, manejada desde fuera por el protocolo de Chromium (el de las herramientas de desarrollo).
import type { InputState } from '@ss-link/core';
import type { GameReading } from '../../apps/desktop/src/engine/reading';
import type { Driven } from '../../apps/desktop/src/renderer/drive';

type Reply = {
  result?: { result?: { value?: unknown }; data?: string; exceptionDetails?: { text: string; exception?: { description?: string } } };
  error?: { message: string };
};
export type Answer = Extract<Driven, { frame: number }> & { game: GameReading };

/** Lo que puede tardar una orden. La más larga juega unos segundos, y con el PC cargado va mucho más lento. */
const TIMEOUT_MS = 120_000;

/** Corre en la ventana: pulsa el botón que lleva ese texto, o dice cuáles hay. */
function clickIn(wanted: string): string | null {
  const name = (e: Element) =>
    [(e as HTMLElement).innerText, e.getAttribute('aria-label'), e.getAttribute('title')].map((t) => t?.replace(/\s+/g, ' ').trim() ?? '');
  const seen = Array.from(document.querySelectorAll('button, [role=button], a, label, summary')).filter((e) => e.getClientRects().length > 0);
  const same = (a: string, b: string) => a.localeCompare(b, 'es', { sensitivity: 'accent' }) === 0;
  const target =
    seen.find((e) => name(e).some((t) => same(t, wanted))) ?? seen.find((e) => name(e).some((t) => t.toLowerCase().includes(wanted.toLowerCase())));
  if (!target)
    return `no hay ningún botón «${wanted}». Hay: ${seen
      .map((e) => name(e).find(Boolean))
      .filter(Boolean)
      .join(' · ')}`;
  if ((target as HTMLButtonElement).disabled) return `el botón «${wanted}» está desactivado`;
  (target as HTMLElement).click();
  return null;
}

export class AppWindow {
  private next = 0;
  private readonly waiting = new Map<number, (r: Reply) => void>();

  private constructor(private readonly socket: WebSocket) {
    socket.onmessage = (e) => {
      const reply = JSON.parse(String(e.data)) as Reply & { id: number };
      this.waiting.get(reply.id)?.(reply);
      this.waiting.delete(reply.id);
    };
    socket.onclose = () => this.waiting.forEach((done) => done({ error: { message: 'la ventana se ha cerrado' } }));
  }

  static async connect(port: number): Promise<AppWindow> {
    const pages = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const page = pages.find((p) => p.type === 'page');
    if (!page) throw new Error('la app no tiene ninguna ventana');
    const socket = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise<void>((ok, no) => {
      socket.onopen = () => ok();
      socket.onerror = () => no(new Error('no se puede hablar con la ventana'));
    });
    return new AppWindow(socket);
  }

  close(): void {
    this.socket.close();
  }

  private async send(method: string, params: object = {}): Promise<NonNullable<Reply['result']>> {
    const id = ++this.next;
    let timer: NodeJS.Timeout | undefined;
    const reply = await Promise.race([
      new Promise<Reply>((done) => {
        this.waiting.set(id, done);
        this.socket.send(JSON.stringify({ id, method, params }));
      }),
      new Promise<Reply>((done) => (timer = setTimeout(done, TIMEOUT_MS, { error: { message: `la ventana no contesta en ${TIMEOUT_MS / 1000} s` } }))),
    ]);
    clearTimeout(timer);
    if (reply.error) throw new Error(reply.error.message);
    const thrown = reply.result?.exceptionDetails;
    if (thrown) throw new Error(thrown.exception?.description?.split('\n')[0] ?? thrown.text);
    return reply.result ?? {};
  }

  async evaluate(expression: string): Promise<unknown> {
    return (await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
  }

  /** Juega esos fotogramas del juego y dice lo que lee el motor. Con 0, solo lee. */
  async play(frames: number, state: InputState): Promise<Answer> {
    const answer = (await this.evaluate(`window.sslinkDrive?.(${frames}, ${JSON.stringify(state)})`)) as Driven | undefined;
    if (!answer) throw new Error('la app no tiene ningún juego en marcha');
    if ('error' in answer) throw new Error(answer.error);
    return answer as Answer;
  }

  /** Cierra la app entera, como con la X: antes guarda la partida. */
  async quit(): Promise<void> {
    await this.evaluate('window.close()');
  }

  async click(text: string): Promise<void> {
    // `__name` lo mete tsx en las funciones, y en la ventana no existe.
    const problem = await this.evaluate(`(() => { const __name = (f) => f; return (${clickIn.toString()})(${JSON.stringify(text)}); })()`);
    if (typeof problem === 'string') throw new Error(problem);
  }

  async text(): Promise<string> {
    return String(await this.evaluate('document.body.innerText')).replace(/\s*\n\s*/g, ' · ');
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send('Page.captureScreenshot', { format: 'png' })).data ?? '', 'base64');
  }
}
