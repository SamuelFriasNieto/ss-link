import { NETWORK, ROM, UI_BRIDGE, type FeaturePlugin } from '@ss-link/core';
import { describe, expect, test } from 'vitest';
import { FrameMailbox } from '../../src/engine/frame-mailbox';
import type { FromEngine } from '../../src/engine/protocol';
import { PATH, setup } from './fakes';

describe('FrameMailbox', () => {
  test('se queda solo con el fotograma más reciente', () => {
    const mb = new FrameMailbox();
    const f1 = { rgba: new Uint8ClampedArray(4), width: 1, height: 1 };
    const f2 = { rgba: new Uint8ClampedArray(4), width: 1, height: 1 };
    mb.put(f1);
    mb.put(f2);
    expect(mb.take()).toBe(f2);
    expect(mb.take()).toBeNull();
  });

  test('una repetida no quita la que aún no ha salido, y la siguiente nueva sí la quita a ella', () => {
    const mb = new FrameMailbox();
    const [f1, f2] = [1, 2].map((width) => ({ rgba: new Uint8ClampedArray(4), width, height: 1 }));
    mb.put(f1!);
    mb.repeat();
    expect(mb.take()).toBe(f1);
    mb.repeat();
    expect(mb.take()).toBe('repeated');
    mb.repeat();
    mb.put(f2!);
    expect(mb.take()).toBe(f2);
  });
});

describe('EngineHost', () => {
  test('al cargar, identifica la ROM y anuncia el vídeo/sonido y la sesión', async () => {
    const { host, posted } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    const av = posted.find((m) => m.t === 'av');
    const session = posted.find((m) => m.t === 'session');
    expect(av).toEqual({ t: 'av', av: { fps: 60, sampleRate: 32768, width: 256, height: 384 } });
    expect(session).toMatchObject({ t: 'session', level: 'code', gameCode: 'IPGS' });
    expect(session && session.t === 'session' && session.label).toMatch(/no verificada/);
  });

  test('la sesión lleva el anuncio de juego para la sala, con las funcionalidades activas', async () => {
    const quiet: FeaturePlugin = { kind: 'feature', id: 'quieta', name: 'Quieta', requires: [], activate: () => ({ dispose: () => {} }) };
    const { host, posted } = setup({ features: [quiet] });
    await host.handle({ t: 'load', romPath: PATH });
    const session = posted.find((m) => m.t === 'session');
    expect(session).toMatchObject({
      hello: { systemId: 'nds', familyId: 'pokemon', engineId: 'pokemon-gen4', versionId: 'soul-silver-es', familyWire: 1, features: ['quieta'] },
    });
  });

  test('los plugins saben en qué idioma escribir sus textos (ADR 0075)', async () => {
    let locale = '';
    const reader: FeaturePlugin = { kind: 'feature', id: 'f', name: 'F', requires: [], activate: (ctx) => ((locale = ctx.locale), { dispose: () => {} }) };
    const { host } = setup({ features: [reader], locale: 'en' });
    await host.handle({ t: 'load', romPath: PATH });
    expect(locale).toBe('en');
  });

  // Los plugins leen de la ROM lo que el juego no tiene en memoria, como los sprites (ADR 0035).
  test('los plugins pueden leer la ROM cargada, a trozos', async () => {
    let read: number[] = [];
    const reader: FeaturePlugin = {
      kind: 'feature',
      id: 'lectora',
      name: 'Lectora',
      requires: [],
      requiresPorts: [ROM],
      activate: (ctx) => {
        void ctx.ports
          .get(ROM)!
          .read(0x0c, 4)
          .then((b) => (read = [...b]));
        return { dispose: () => {} };
      },
    };
    const { host, posted } = setup({ features: [reader] });
    await host.handle({ t: 'load', romPath: PATH });
    await new Promise((r) => setTimeout(r, 0));
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ features: [{ id: 'lectora', available: true }] });
    expect(String.fromCharCode(...read)).toBe('IPGS');
  });

  test('restaura la partida guardada antes de empezar', async () => {
    const { host, emulator, storage } = setup();
    storage.data.set('saves/juego.sav', Uint8Array.of(7, 7, 7));
    await host.handle({ t: 'load', romPath: PATH });
    expect(emulator.written[0]).toEqual(Uint8Array.of(7, 7, 7));
  });

  test('sin partida, se trae la que el emulador dejó en otro sitio: la escribe antes de arrancar, para que no se pierda si algo falla', async () => {
    const s = setup({
      misplacedSave: (path) => {
        expect(path).toBe(PATH);
        expect(s.emulator.path).toBeNull(); // arrancado el juego, ya no se sabría si es suya
        return Uint8Array.of(7, 7, 7);
      },
    });
    const load = s.emulator.load.bind(s.emulator);
    s.emulator.load = (...args) => (expect(s.storage.puts).toEqual(['saves/juego.sav']), load(...args));
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(s.posted.some((m) => m.t === 'session')).toBe(true);
    expect(s.storage.data.get('saves/juego.sav')).toEqual(Uint8Array.of(7, 7, 7));
    expect(s.emulator.written[0]).toEqual(Uint8Array.of(7, 7, 7));
  });

  test('con partida, no busca otra', async () => {
    let looked = 0;
    const s = setup({ misplacedSave: () => (looked++, Uint8Array.of(7)) });
    s.storage.data.set('saves/juego.sav', Uint8Array.of(1));
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(looked).toBe(0);
    expect(s.emulator.written[0]).toEqual(Uint8Array.of(1));
    expect(s.storage.puts).toEqual([]);
  });

  test('si la partida encontrada no se puede escribir, el juego no arranca sin ella', async () => {
    const s = setup({ misplacedSave: () => Uint8Array.of(7) });
    s.storage.put = async () => {
      throw new Error('disco lleno');
    };
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(s.emulator.path).toBeNull();
    expect(s.posted).toEqual([{ t: 'error', message: expect.stringContaining('disco lleno') }]);
  });

  test('si la consola no cambia nada en la ROM, no se lee entera: el emulador abre el archivo', async () => {
    const s = setup({ system: { soundPacing: undefined } });
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(s.wholeReads()).toBe(0);
    expect(s.emulator).toMatchObject({ rom: null, path: PATH });
    expect(s.posted.find((m) => m.t === 'session')).toMatchObject({ gameCode: 'IPGS', keepsSound: false });
  });

  test('si llega stop mientras se lee la ROM entera, no se carga', async () => {
    const s = setup();
    const { deps } = s.host as unknown as { deps: { readRom: () => Promise<Uint8Array> } };
    const readRom = deps.readRom;
    deps.readRom = async () => {
      await s.host.stop();
      return readRom();
    };
    await s.host.handle({ t: 'load', romPath: PATH });
    expect(s.wholeReads()).toBe(1);
    expect(s.emulator.path).toBeNull();
    expect(s.posted.some((m) => m.t === 'session')).toBe(false);
  });

  test('si el archivo no es el que se eligió, no arranca', async () => {
    const s = setup();
    await s.host.handle({ t: 'load', romPath: PATH, binding: { save: 'juego', sha1: '0'.repeat(40) } });
    expect(s.emulator.path).toBeNull();
    expect(s.posted).toEqual([{ t: 'error', message: 'La ROM ha cambiado desde que se eligió' }]);
  });

  test('una ROM que no reconoce ningún sistema da un error y no arranca', async () => {
    const { host, posted } = setup({ rom: new Uint8Array(16) });
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.map((m) => m.t)).toEqual(['error']);
  });

  test('la entrada llega al emulador', async () => {
    const { host, emulator } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    const state = { buttons: 1, pointer: { x: 0, y: 0, pressed: false } };
    await host.handle({ t: 'input', state });
    expect(emulator.inputs).toEqual([state]);
  });

  test('ejecuta los fotogramas al ritmo del juego (como mucho 3 de recuperación) y envía solo el último', async () => {
    const { host, emulator, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    advance(1000 / 60);
    expect(emulator.frames).toBe(1);
    await host.handle({ t: 'frame-ack' });
    advance(1000); // la máquina se ha quedado atrás: no intenta recuperar 60 fotogramas
    expect(emulator.frames).toBe(4);
    const frames = posted.filter((m) => m.t === 'frame');
    expect(frames).toHaveLength(2);
    const last = frames.at(-1);
    expect(last && last.t === 'frame' && new Uint8Array(last.rgba)[0]).toBe(4);
  });

  test('envía la imagen tal cual se la da el emulador: el canal ya hace su copia, y otra a triple resolución cuesta casi 1 ms', async () => {
    const { host, emulator, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    advance(1000 / 60);
    const sent = posted.find((m) => m.t === 'frame');
    expect(sent?.t === 'frame' && sent.rgba).toBe(emulator.image);
  });

  /** Lo que recibe la ventana: el número de cada imagen, o `repetida`. */
  const shown = (posted: FromEngine[]) =>
    posted.flatMap<number | string | undefined>((m) => {
      if (m.t === 'frame') return [new Uint8Array(m.rgba)[0]];
      return m.t === 'frame-repeated' ? ['repetida'] : [];
    });

  test('si el emulador repite la imagen, a la ventana le llega el aviso sin la imagen: guarda su turno y no cuesta nada', async () => {
    const { host, emulator, posted, advance } = setup();
    emulator.repeats = (frame) => frame % 2 === 0; // un juego a 30 por segundo
    await host.handle({ t: 'load', romPath: PATH });
    for (let i = 0; i < 6; i++) {
      advance(1000 / 60);
      await host.handle({ t: 'frame-ack' });
    }
    expect(shown(posted)).toEqual([1, 'repetida', 3, 'repetida', 5, 'repetida']);
  });

  test('guarda la partida cada 5 segundos si ha cambiado, y no si no ha cambiado', async () => {
    const { host, emulator, storage, advance } = setup();
    const runUntil = async (frames: number) => {
      while (emulator.frames < frames) advance(17);
      await new Promise((r) => setTimeout(r, 0)); // los guardados van en cola
    };
    await host.handle({ t: 'load', romPath: PATH });
    emulator.save[0] = 1;
    await runUntil(300);
    expect(storage.puts).toEqual(['saves/juego.sav']);
    await runUntil(600);
    expect(storage.puts).toEqual(['saves/juego.sav']); // sin cambios desde el último guardado
    emulator.save[0] = 2;
    await runUntil(900);
    expect(storage.puts).toEqual(['saves/juego.sav', 'saves/juego.sav']);
  });

  test('la sesión dice cuándo se guardó la partida por última vez', async () => {
    const { host, storage, posted } = setup();
    storage.data.set('saves/juego.sav', Uint8Array.of(7));
    storage.dates.set('saves/juego.sav', 1234);
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ savedAt: 1234 });
  });

  test('sin partida, o si no se puede saber la fecha, no dice ninguna y el juego arranca igual', async () => {
    const nothing = setup();
    await nothing.host.handle({ t: 'load', romPath: PATH });
    expect(nothing.posted.find((m) => m.t === 'session')).toMatchObject({ savedAt: null });
    const broken = setup();
    broken.storage.savedAt = async () => {
      throw new Error('disco raro');
    };
    await broken.host.handle({ t: 'load', romPath: PATH });
    expect(broken.posted.find((m) => m.t === 'session')).toMatchObject({ savedAt: null });
  });

  test('cada vez que la partida se escribe, avisa con la hora; si no ha cambiado o falla, no', async () => {
    const { host, emulator, storage, posted, advance } = setup();
    const after5s = async () => {
      for (let i = 0; i < 300; i++) advance(17);
      await new Promise((r) => setTimeout(r, 0));
    };
    const saved = () => posted.filter((m) => m.t === 'saved').map((m) => m.at);
    await host.handle({ t: 'load', romPath: PATH });
    await after5s();
    expect(saved()).toEqual([]);
    emulator.save[0] = 1;
    const before = Date.now();
    await after5s();
    expect(saved()).toHaveLength(1);
    expect(saved()[0]).toBeGreaterThanOrEqual(before);
    expect(saved()[0]).toBeLessThanOrEqual(Date.now());
    storage.put = async () => {
      throw new Error('disco lleno');
    };
    emulator.save[0] = 2;
    await after5s();
    expect(saved()).toHaveLength(1);
  });

  test('la sesión lleva las pantallas de la consola', async () => {
    const { host, posted } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.find((m) => m.t === 'session')).toMatchObject({
      screens: [
        { y: 0, touch: false },
        { y: 192, touch: true },
      ],
      stick: false,
      withoutXY: false,
      clockSetInGame: false,
    });
  });

  test('la sesión dice si los juegos de la consola pueden contar desde su propia hora', async () => {
    const { host, posted } = setup({ system: { clockSetInGame: true } });
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ clockSetInGame: true });
  });

  test('la sesión dice qué resolución se ha pedido y cuál hay, vista con el juego ya cargado (ADR 0070)', async () => {
    const t: ReturnType<typeof setup> = setup({ resolution: () => ({ wanted: 2, shown: t.emulator.rom ? 2 : 1 }) });
    await t.host.handle({ t: 'load', romPath: PATH });
    expect(t.posted.find((m) => m.t === 'session')).toMatchObject({ resolution: { wanted: 2, shown: 2 } });
  });

  test('y si esa consola no la puede subir', async () => {
    const { host, posted } = setup({ resolution: () => null });
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ resolution: null });
  });

  test('si falla un guardado periódico, avisa del error sin tumbar el motor', async () => {
    const { host, emulator, storage, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    storage.put = async () => {
      throw new Error('disco lleno');
    };
    emulator.save[0] = 1;
    while (emulator.frames < 300) advance(17);
    await new Promise((r) => setTimeout(r, 0));
    expect(posted.some((m) => m.t === 'error' && m.saving && /disco lleno/.test(m.message))).toBe(true);
  });

  test('al parar escribe la partida si ha cambiado, descarga el emulador y avisa al final', async () => {
    const { host, emulator, storage, posted } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    emulator.save[0] = 1;
    await host.stop();
    expect(storage.puts.at(-1)).toBe('saves/juego.sav');
    expect(storage.data.get('saves/juego.sav')?.[0]).toBe(1);
    expect(emulator.unloaded).toBe(true);
    expect(posted.at(-1)).toEqual({ t: 'stopped' });
  });

  test('al parar no reescribe la partida si no ha cambiado', async () => {
    const { host, emulator, storage, posted } = setup();
    storage.data.set('saves/juego.sav', Uint8Array.of(7, 7, 7, 0, 0, 0, 0, 0));
    await host.handle({ t: 'load', romPath: PATH });
    await host.stop();
    expect(storage.puts).toEqual([]);
    expect(emulator.unloaded).toBe(true);
    expect(posted.at(-1)).toEqual({ t: 'stopped' });
  });

  test('si escribir la partida falla al parar, igualmente descarga y avisa', async () => {
    const { host, emulator, storage, posted } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    storage.put = async () => {
      throw new Error('disco lleno');
    };
    emulator.save[0] = 1;
    await host.stop();
    expect(emulator.unloaded).toBe(true);
    // Este motor ya no lo reintenta: no puede decir que el siguiente guardado lo arregla.
    expect(posted.filter((m) => m.t === 'error')).toEqual([{ t: 'error', message: 'No se pudo guardar la partida: disco lleno' }]);
    expect(posted.at(-1)).toEqual({ t: 'stopped' });
  });

  test('los plugins hablan con su interfaz por el canal', async () => {
    const received: unknown[] = [];
    const echo: FeaturePlugin = {
      kind: 'feature',
      id: 'eco',
      name: 'Eco',
      requires: [],
      activate(ctx) {
        const ch = ctx.ports.get(UI_BRIDGE)!.channel<string>('eco');
        return ch.on((m) => {
          received.push(m);
          ch.post(`eco: ${m}`);
        });
      },
    };
    const { host, posted } = setup({ features: [echo] });
    await host.handle({ t: 'load', romPath: PATH });
    await host.handle({ t: 'plugin', id: 'eco', msg: 'hola' });
    expect(received).toEqual(['hola']);
    expect(posted).toContainEqual({ t: 'plugin', id: 'eco', msg: 'eco: hola' });
  });
});

describe('EngineHost: la sala', () => {
  test('las funcionalidades ven quién hay en la sala y hablan por su canal de red', async () => {
    const names: string[][] = [];
    const echo: FeaturePlugin = {
      kind: 'feature',
      id: 'eco',
      name: 'Eco',
      requires: [],
      requiresPorts: [NETWORK],
      activate(ctx) {
        const net = ctx.ports.get(NETWORK)!;
        const ch = net.channel('eco');
        net.onPeers((p) => names.push(p.map((x) => x.name)));
        return ch.on((from, m) => ch.send(from, `eco: ${String(m)}`));
      },
    };
    const { host, posted } = setup({ features: [echo] });
    await host.handle({ t: 'load', romPath: PATH });
    expect(posted.find((m) => m.t === 'session')).toMatchObject({ features: [{ id: 'eco', available: true }] });
    await host.handle({ t: 'room', peers: [{ id: 'p1', name: 'Pablo', appVersion: '0.2.0', game: null }] });
    await host.handle({ t: 'net', from: 'p1', ch: 'eco', msg: 'hola' });
    expect(names).toEqual([['Pablo']]);
    expect(posted).toContainEqual({ t: 'net-send', to: 'p1', ch: 'eco', msg: 'eco: hola' });
  });
});

describe('EngineHost: la partida guardada nunca se pisa', () => {
  test('si leer la partida falla, no arranca ni guarda nada al parar', async () => {
    const { host, storage, posted } = setup();
    storage.data.set('saves/juego.sav', Uint8Array.of(7, 7, 7));
    storage.get = async () => {
      throw new Error('archivo bloqueado');
    };
    await host.handle({ t: 'load', romPath: PATH });
    await host.stop();
    expect(posted.some((m) => m.t === 'error' && /archivo bloqueado/.test(m.message))).toBe(true);
    expect(posted.some((m) => m.t === 'session')).toBe(false);
    expect(storage.puts).toEqual([]);
    expect(storage.data.get('saves/juego.sav')).toEqual(Uint8Array.of(7, 7, 7));
  });

  test('si el núcleo rechaza la partida restaurada, no arranca ni guarda nada', async () => {
    const { host, emulator, storage, posted } = setup();
    storage.data.set('saves/juego.sav', Uint8Array.of(7, 7, 7));
    emulator.writeSaveRam = () => false;
    await host.handle({ t: 'load', romPath: PATH });
    await host.stop();
    expect(posted.some((m) => m.t === 'error')).toBe(true);
    expect(storage.puts).toEqual([]);
  });

  test('si llega stop mientras se lee la partida, la carga se abandona y no se guarda nada', async () => {
    const { host, storage, posted, scheduled } = setup();
    let release: (v: Uint8Array | null) => void = () => {};
    storage.get = () => new Promise((r) => (release = r));
    const loading = host.handle({ t: 'load', romPath: PATH });
    await new Promise((r) => setTimeout(r, 0));
    await host.stop();
    release(Uint8Array.of(7, 7, 7));
    await loading;
    expect(posted.at(-1)).toEqual({ t: 'stopped' });
    expect(posted.some((m) => m.t === 'session')).toBe(false);
    expect(scheduled()).toBe(0);
    expect(storage.puts).toEqual([]);
  });

  test('si llega stop mientras se mira la fecha del guardado, tampoco arranca', async () => {
    const { host, storage, posted, scheduled } = setup();
    let release: (v: number | null) => void = () => {};
    storage.savedAt = () => new Promise((r) => (release = r));
    const loading = host.handle({ t: 'load', romPath: PATH });
    await new Promise((r) => setTimeout(r, 0));
    await host.stop();
    release(1234);
    await loading;
    expect(posted.at(-1)).toEqual({ t: 'stopped' });
    expect(scheduled()).toBe(0);
  });

  test('los guardados van en orden: el final no empieza hasta que termina el anterior', async () => {
    const { host, emulator, storage, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    const started: number[] = [];
    const order: number[] = [];
    let releaseSlow: () => void = () => {};
    let first = true;
    storage.put = async (key, d) => {
      started.push(d[0]);
      if (first) {
        first = false;
        await new Promise<void>((r) => (releaseSlow = r));
      }
      order.push(d[0]);
      storage.data.set(key, d.slice());
    };
    const yieldTurn = () => new Promise((r) => setTimeout(r, 0));
    emulator.save[0] = 1;
    while (emulator.frames < 300) advance(17); // guardado periódico con 1 (lento)
    await yieldTurn();
    emulator.save[0] = 2;
    const stopping = host.stop(); // guardado final con 2
    await yieldTurn();
    expect(started).toEqual([1]); // el final espera al lento
    releaseSlow();
    await stopping;
    expect(order).toEqual([1, 2]);
    expect(storage.data.get('saves/juego.sav')?.[0]).toBe(2);
  });

  test('un guardado que falla no bloquea los siguientes (tampoco el de cerrar)', async () => {
    const { host, emulator, storage, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    const realPut = storage.put.bind(storage);
    let fail = true;
    storage.put = async (key, d) => {
      if (fail) {
        fail = false;
        throw new Error('archivo bloqueado un momento');
      }
      return realPut(key, d);
    };
    emulator.save[0] = 1;
    while (emulator.frames < 300) advance(17); // este guardado falla
    await new Promise((r) => setTimeout(r, 0));
    emulator.save[0] = 3;
    await host.stop();
    expect(storage.data.get('saves/juego.sav')?.[0]).toBe(3);
  });

  test('una segunda carga en el mismo proceso se rechaza (un proceso por ROM)', async () => {
    const { host, posted } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    await host.handle({ t: 'load', romPath: 'F:/otro.nds' });
    const errors = posted.filter((m) => m.t === 'error');
    expect(errors).toHaveLength(1);
    expect(errors[0].t === 'error' && errors[0].message).toMatch(/proceso/);
    expect(posted.filter((m) => m.t === 'session')).toHaveLength(1);
  });
});

describe('EngineHost: copia de seguridad de la partida (.sav.bak)', () => {
  const BAK = 'saves/juego.sav.bak';
  const ORIGINAL = Uint8Array.of(7, 7, 7, 0, 0, 0, 0, 0);
  const runUntil = async (s: ReturnType<typeof setup>, frames: number) => {
    while (s.emulator.frames < frames) s.advance(17);
    await new Promise((r) => setTimeout(r, 0)); // los guardados van en cola
  };

  test('antes de la primera escritura de la sesión, copia en .sav.bak la partida que había al cargar', async () => {
    const { host, emulator, storage } = setup();
    storage.data.set('saves/juego.sav', ORIGINAL);
    await host.handle({ t: 'load', romPath: PATH });
    emulator.save[0] = 1;
    await host.stop();
    expect(storage.puts).toEqual([BAK, 'saves/juego.sav']);
    expect(storage.data.get(BAK)).toEqual(ORIGINAL);
    expect(storage.data.get('saves/juego.sav')?.[0]).toBe(1);
  });

  test('la copia se hace una sola vez por sesión', async () => {
    const s = setup();
    s.storage.data.set('saves/juego.sav', ORIGINAL);
    await s.host.handle({ t: 'load', romPath: PATH });
    s.emulator.save[0] = 1;
    await runUntil(s, 300);
    s.emulator.save[0] = 2;
    await s.host.stop();
    expect(s.storage.puts).toEqual([BAK, 'saves/juego.sav', 'saves/juego.sav']);
    expect(s.storage.data.get(BAK)).toEqual(ORIGINAL);
  });

  test('si no había partida, no hay nada que copiar', async () => {
    const { host, emulator, storage } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    emulator.save[0] = 1;
    await host.stop();
    expect(storage.puts).toEqual(['saves/juego.sav']);
  });

  test('si la sesión no llega a escribir, la copia anterior no se toca', async () => {
    const { host, storage } = setup();
    storage.data.set('saves/juego.sav', ORIGINAL);
    storage.data.set(BAK, Uint8Array.of(5));
    await host.handle({ t: 'load', romPath: PATH });
    await host.stop();
    expect(storage.data.get(BAK)).toEqual(Uint8Array.of(5));
  });

  test('si la copia falla, no toca el .sav, avisa y la reintenta en el siguiente guardado', async () => {
    const s = setup();
    s.storage.data.set('saves/juego.sav', ORIGINAL);
    await s.host.handle({ t: 'load', romPath: PATH });
    const realPut = s.storage.put.bind(s.storage);
    let failBak = true;
    s.storage.put = async (key, d) => {
      if (key === BAK && failBak) {
        failBak = false;
        throw new Error('disco lleno');
      }
      return realPut(key, d);
    };
    s.emulator.save[0] = 1;
    await runUntil(s, 300);
    expect(s.storage.data.get('saves/juego.sav')).toEqual(ORIGINAL);
    expect(s.storage.data.has(BAK)).toBe(false);
    expect(s.posted.some((m) => m.t === 'error' && /copia de seguridad/.test(m.message) && /disco lleno/.test(m.message))).toBe(true);
    await s.host.stop();
    expect(s.storage.data.get(BAK)).toEqual(ORIGINAL);
    expect(s.storage.data.get('saves/juego.sav')?.[0]).toBe(1);
  });
});

describe('EngineHost: control de flujo de los fotogramas', () => {
  const sent = (posted: { t: string }[]) => posted.filter((m) => m.t === 'frame').length;

  test('con tres imágenes sin confirmar (dos en espera y una de camino) no manda más; al confirmarse una, manda la siguiente', async () => {
    const { host, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    for (let i = 0; i < 50; i++) advance(1000 / 60);
    expect(sent(posted)).toBe(3);
    await host.handle({ t: 'frame-ack' });
    advance(1000 / 60);
    advance(1000 / 60);
    expect(sent(posted)).toBe(4);
  });

  test('si la ventana no confirma nada en 1 s, el motor vuelve a enviar (la imagen no se congela)', async () => {
    const { host, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    for (let i = 0; i < 3; i++) advance(1000 / 60);
    advance(500);
    expect(sent(posted)).toBe(3);
    advance(600);
    expect(sent(posted)).toBe(4);
  });

  test('confirmaciones de más no dejan enviar de más', async () => {
    const { host, posted, advance } = setup();
    await host.handle({ t: 'load', romPath: PATH });
    for (let i = 0; i < 5; i++) await host.handle({ t: 'frame-ack' });
    for (let i = 0; i < 50; i++) advance(1000 / 60);
    expect(sent(posted)).toBe(3);
  });
});
