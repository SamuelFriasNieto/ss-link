// Cómo se lanza cada prueba de `choose.ts`.
import { join } from 'node:path';
import { isCase } from '../duo-battle/cases';

export interface Launch {
  cli: string;
  args: string[];
}

/** Las herramientas que valen tal cual para probar un cambio: acaban solas y dicen si algo ha ido mal. */
const TOOLS: Record<string, (rom: string, sav: string, out: string) => [cli: string, ...args: string[]]> = {
  'aids-xy': (rom, sav, out) => ['n3ds/aids.ts', rom, sav, out],
  'battle-xy': (rom, sav, out) => ['battle/cli.ts', rom, sav, '--capturas', out],
  // Hasta Villa Raíz desde una partida nueva. Falla si no llega.
  gba: (rom, _sav, out) => ['headless/cli.ts', rom, '-', out, join(__dirname, '..', 'headless', 'plan-esmeralda.json'), '--leer=[0x03005D8C]:6'],
  // Guarda, cierra y vuelve a abrir, con el motor de la app y desde una partida nueva.
  'partida-gba': (rom, _sav, out) => ['gba-save/cli.ts', rom, out],
  // Hasta la Ruta 102 desde una partida nueva, con lo que lee el motor comprobado en cada fotograma.
  'equipo-gba': (rom, _sav, out) => ['emerald/cli.ts', rom, out, 'equipo'],
  // El mismo camino, y después la historia y la revancha. Aparte, para que corra a la vez: juntas no caben en el tiempo de una prueba.
  'historia-gba': (rom, _sav, out) => ['emerald/cli.ts', rom, out, 'historia'],
  // Los combates en pareja, con el mismo juego en los dos lados y desde una partida nueva. En partes, para que corran a la vez.
  'pareja-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=ganar,perder,uno-prestado,se-va-b,tope'],
  'pareja-mas-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=relevo,doble,solo,se-va-a,aprende-lleno,evoluciona'],
  'acompanante-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=acompanante,acompanante-perder,acompanante-solo,acompanante-se-va-b'],
  'dificultad-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=jefe-hard,lider-harder,niveles,solo-hard,solo-niveles'],
  'liga-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=liga,liga-veterano,liga-perder,liga-corte'],
  'sala-liga-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=sala-liga,sala-liga-desde-aqui'],
  'salvaje-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=salvaje,salvaje-huir-b,salvaje-perder,salvaje-corte,salvaje-anular'],
  'salvaje-mas-gba': (rom, _sav, out) => [
    'duo-battle/gba.ts',
    rom,
    rom,
    out,
    '--casos=salvaje-huir,salvaje-capturar,salvaje-capturar-b,salvaje-capturar-segundo,salvaje-capturar-lleno',
  ],
  'sala-salvaje-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=sala-salvaje,sala-salvaje-lejos,sala-salvaje-repelente'],
  'reto-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=individual,individual-exp,huir,empate'],
  'reto-mas-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=doble,doble-exp,huir-a,corte1,corte1-exp'],
  'sala-reto-gba': (rom, _sav, out) => ['duo-battle/gba.ts', rom, rom, out, '--casos=sala-reto,sala-reto-exp,sala-reto-hablando'],
  'estados-gba': (rom, _sav, out) => ['gba-save/states.ts', rom, out, 'estados'],
  'hora-gba': (rom, _sav, out) => ['gba-save/states.ts', rom, out, 'hora'],
  // La música del título, acelerada: tiene que parecerse a la de siempre.
  'sonido-gba': (rom, _sav, out) => ['sound/cli.ts', rom, '-', out, join(__dirname, '..', 'sound', 'plan-titulo-esmeralda.json'), '2,4', '--minimo=0.75'],
  // Lo mismo con la 3DS, donde lo hace el núcleo.
  'sonido-xy': (rom, sav, out) => ['sound/cli.ts', rom, sav, out, join(__dirname, '..', 'sound', 'plan-titulo-xy.json'), '3,5', '--minimo=0.75'],
  battle: (rom, sav) => ['battle/cli.ts', rom, sav],
  n3ds: (rom, sav, out) => ['n3ds/cli.ts', rom, sav, out],
  // En dos partes, para que corran a la vez.
  'reparto-xy': (rom, sav, out) => ['n3ds/exp.ts', rom, sav, out, '--casos=reparto'],
  'tope-xy': (rom, sav, out) => ['n3ds/exp.ts', rom, sav, out, '--casos=tope'],
  // Los combates en pareja, con el mismo juego en los dos lados. En partes, para que corran a la vez.
  'pareja-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=ganar,perder,uno-prestado,se-va-b'],
  'pareja-mas-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=relevo,uno,mega,aprende-lleno,evoluciona'],
  'pareja-unidos-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=unidos,uno-unidos'],
  'pareja-historia-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=solo,aereo,se-va-a,acompanante,escena'],
  'salvaje-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=salvaje,salvaje-huir-b,salvaje-perder,salvaje-corte,salvaje-anular'],
  'salvaje-mas-xy': (rom, sav, out) => [
    'duo-battle/xy.ts',
    rom,
    sav,
    out,
    '--casos=salvaje-huir,salvaje-capturar,salvaje-capturar-b,salvaje-capturar-ultra,salvaje-capturar-lleno',
  ],
  'sala-salvaje-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=sala-salvaje,sala-salvaje-lejos,sala-salvaje-repelente'],
  'dificultad-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=jefe-hard,lider-harder,niveles,solo-hard,solo-niveles'],
  'liga-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=liga,liga-veterano,liga-corte'],
  'sala-liga-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=sala-liga,sala-liga-desde-aqui'],
  // Un jugador contra otro (ADR 0058).
  'reto-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=individual,doble-exp,corte1-exp'],
  'reto-mas-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=individual-exp,doble,corte1,huir'],
  'sala-reto-xy': (rom, sav, out) => ['duo-battle/xy.ts', rom, sav, out, '--casos=sala-reto-exp,sala-reto-hablando'],
  names: (rom) => ['names/cli.ts', rom],
  overworld: (rom, sav) => ['overworld/cli.ts', rom, sav, '--dialogo', '--interaccion'],
  'overworld-xy': (rom, sav, out) => ['overworld/cli.ts', rom, sav, out],
  // Los amigos con su ropa, en dos partes, para que corran a la vez.
  'ropa-xy': (rom, sav, out) => ['overworld/outfits.ts', rom, sav, out, '--casos=aparecen,cambian,nadan,hablan,zonas,luminalia'],
  'ropa-mas-xy': (rom, sav, out) => ['overworld/outfits.ts', rom, sav, out, '--casos=puerta,boutique,combate,pantalla,estados,estados-llenos,guardar'],
  // En dos partes, para que corran a la vez.
  revancha: (rom, sav) => ['rematch/cli.ts', rom, sav, '--casos', 'ganar,no,sin-app'],
  'revancha-mas': (rom, sav) => ['rematch/cli.ts', rom, sav, '--casos', 'perder,estado,pareja,hermanos'],
  'revancha-xy': (rom, sav, out) => ['rematch/cli.ts', rom, sav, '--casos', 'primera,ganar,no,sin-app,guardar', '--capturas', out],
  'revancha-mas-xy': (rom, sav, out) => ['rematch/cli.ts', rom, sav, '--casos', 'perder,estado,pareja,hermanos', '--capturas', out],
  // En dos partes, para que corran a la vez.
  intercambio: (rom, sav, out) => ['trade/cli.ts', rom, sav, '--casos', 'evoluciona,cierre,cancelar', '--capturas', out],
  'intercambio-mas': (rom, sav, out) => ['trade/cli.ts', rom, sav, '--casos', 'objeto,piedra,huevo,seguidos', '--capturas', out],
  // Solo en Blanco y Negro.
  'intercambio-mutuo': (rom, sav, out) => ['trade/cli.ts', rom, sav, '--casos', 'mutuo', '--capturas', out],
  'intercambio-xy': (rom, sav, out) => ['trade/xy.ts', rom, sav, out, '--casos=evoluciona,cierre,cancelar'],
  'intercambio-mas-xy': (rom, sav, out) => ['trade/xy.ts', rom, sav, out, '--casos=objeto,piedra,huevo,seguidos,mutuo'],
  saves: (rom, sav) => ['story/saves.ts', rom, sav],
  'story-xy': (rom, sav, out) => ['story/cli.ts', rom, sav, '--capturas', out],
  sprites: (rom, sav, out) => ['sprites/cli.ts', rom, sav, out],
  states: (rom, sav) => ['states/cli.ts', rom, sav],
  story: (rom, sav) => ['story/cli.ts', rom, sav],
  wild: (rom) => ['wild/cli.ts', rom],
  // `ganar`, con el texto instantáneo.
  texto: (rom, sav) => ['duo-battle/cli.ts', rom, sav, '--casos', 'ganar', '--texto', 'A'],
};

export const codeOf = (id: string) => id.slice(0, id.indexOf(':'));
const nameOf = (id: string) => id.slice(id.indexOf(':') + 1);

const isGba = (id: string) => /^gba$|-gba$/.test(nameOf(id));

/** La consola de esa prueba, como la llama su sistema. */
export const systemOf = (id: string) => (isGba(id) ? 'gba' : nameOf(id) === 'n3ds' || nameOf(id).endsWith('-xy') ? '3ds' : 'nds');

/** Si esa prueba empieza una partida nueva: no necesita la fija. */
export const fromScratch = isGba;

/** Si esa prueba existe: una de estas herramientas o un caso de `duo-battle`. */
export const exists = (id: string): boolean => Object.hasOwn(TOOLS, nameOf(id)) || isCase(nameOf(id));

/** `out`: una carpeta temporal, para lo que esa prueba deje. */
export function launch(id: string, rom: string, sav: string, out: string): Launch {
  const name = nameOf(id);
  const [cli, ...args] = Object.hasOwn(TOOLS, name) ? TOOLS[name](rom, sav, out) : ['duo-battle/cli.ts', rom, sav, '--casos', name];
  return { cli: join(__dirname, '..', cli), args };
}
