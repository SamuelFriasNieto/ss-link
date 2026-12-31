// Llevar una copia de la partida fija de X o de Y a cualquier mapa: anda de la Ruta 2, donde está, a la tienda de Pueblo Acuarela, y la
// puerta de la tienda pasa a dar a donde se quiera.
import { scenesXY } from '../engines';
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
  return {
    at,
    held,
    async toShop(): Promise<void> {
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
        await held(['DOWN'], () => at().mapId !== from, 14);
        await held(['RIGHT'], () => at().mapId !== from, 20);
        await run(60);
      }
      return at().mapId === map;
    },
  };
}
