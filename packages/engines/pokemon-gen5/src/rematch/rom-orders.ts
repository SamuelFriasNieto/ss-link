// Qué número llevan en esta ROM las órdenes de los guiones, leído una vez.
import type { RomReader } from '@ss-link/core';
import { program } from '../game';
import { romStore } from '../rom-files';
import type { VersionData } from '../versions';
import { type Orders, ordersIn } from './script';

/** `undefined` mientras se lee, y si falla la lectura, que se reintenta; null si no se reconocen, o si no se sabe dónde está nada en esta versión. */
export function romOrders(rom: RomReader, version: Pick<VersionData, 'ready'>): () => Orders | null | undefined {
  const store = romStore(rom);
  let orders: Orders | null | undefined;
  let reading = false;
  const find = async () => {
    const [known, file] = await Promise.all([version.ready ?? true, store.file(program.archives.scripts, program.trainerScripts)]);
    return known && file ? ordersIn(file) : null;
  };
  const read = () => {
    reading = true;
    find()
      .then(
        (found) => (orders = found),
        () => {},
      )
      .finally(() => (reading = false));
  };
  read();
  return () => {
    if (orders === undefined && !reading) read();
    return orders;
  };
}
