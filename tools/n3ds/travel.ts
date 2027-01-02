// Llevar una copia de la partida fija a cualquier mapa por una puerta que pasa a dar a donde se quiera: la de X o de Y anda de la Ruta 2,
// donde está, a la tienda de Pueblo Acuarela; la de Rubí Omega tiene que estar guardada justo delante de una puerta, mirando a ella.
import { programInXY, scenesXY } from '../engines';
import { inputState } from '../headless/input';
import type { Game3ds } from './play';

const ROUTE_2 = 259;
const SHOP_DOOR = { x: 468, y: 531 };

/** Por el camino puede salir un salvaje: ponle el repelente (`REPEL`). */
export function traveller({ emu, position, run }: Pick<Game3ds, 'emu' | 'position' | 'run'>) {
  const at = () => position() ?? { mapId: -1, x: 0, y: 0 };
  /** Pulsa eso hasta que pase lo que se espera, o hasta esos fotogramas. */
  const held = async (buttons: string[], until: () => boolean, most: number): Promise<void> => {
    emu.setInput(inputState(buttons));
    for (let i = 0; i < most && !until(); i++) await run(1);
    emu.setInput(inputState([]));
  };
  const oras = programInXY(emu) === 'oras';
  return {
    at,
    held,
    async toShop(): Promise<void> {
      if (oras) return;
      await held(['DOWN', 'B'], () => at().mapId !== ROUTE_2, 600);
      await held(['DOWN', 'B'], () => at().y >= SHOP_DOOR.y, 400);
      await held(['RIGHT', 'B'], () => at().x >= SHOP_DOOR.x, 200);
      await run(20);
      if (at().x !== SHOP_DOOR.x || at().y !== SHOP_DOOR.y) throw new Error(`No llega a la tienda de Pueblo Acuarela: ${JSON.stringify(at())}`);
    },
    /** Desde delante de la tienda. False si no ha llegado: en las salas grandes, la posición tarda en ser la de la sala. */
    async goTo(map: number): Promise<boolean> {
      const from = at().mapId;
      if (!scenesXY(emu).doorsTo(map)) return false;
      for (let i = 0; i < 6 && at().mapId === from; i++) {
        for (const [way, most] of oras
          ? ([['UP', 40]] as const)
          : ([
              ['DOWN', 14],
              ['RIGHT', 20],
            ] as const))
          await held([way], () => at().mapId !== from, most);
        await run(60);
      }
      return at().mapId === map;
    },
  };
}
