// ROMs y partidas de referencia del agente (ADR 0045): <recursos>\recursos.json, con rutas relativas a esa carpeta.
// El agente las usa siempre sobre copias. No se marcan de solo lectura: el atributo viajaría con las copias.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Lee y valida `<dir>/recursos.json`. Nunca lanza: devuelve los errores para que el orquestador los anote y no empiece.
 * @returns {{ roms: { id: string, path: string }[], partidas: { id: string, rom: string, path: string, describe?: string }[], errors: string[] }}
 */
export function loadResources(dir) {
  const file = join(dir, 'recursos.json');
  const empty = (error) => ({ roms: [], partidas: [], errors: [error] });
  if (!existsSync(file)) return empty(`No existe ${file}`);
  let data;
  try {
    data = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    return empty(`recursos.json no es un JSON válido (${file}): ${err instanceof Error ? err.message : err}`);
  }

  const errors = [];
  const entries = (kind) => {
    if (!Array.isArray(data?.[kind])) {
      errors.push(`recursos.json: falta la lista «${kind}»`);
      return [];
    }
    const seen = new Set();
    return data[kind].flatMap((e, i) => {
      const name = e?.id ?? `${kind}[${i}]`;
      if (typeof e?.id !== 'string' || !e.id) errors.push(`recursos.json: ${kind}[${i}] no tiene id`);
      else if (seen.has(e.id)) errors.push(`recursos.json: el id «${e.id}» está repetido en ${kind}`);
      seen.add(e?.id);
      if (typeof e?.ruta !== 'string' || !e.ruta) {
        errors.push(`recursos.json: ${name} no tiene ruta`);
        return [];
      }
      const path = join(dir, e.ruta);
      if (!existsSync(path)) errors.push(`recursos.json: ${name} apunta a ${e.ruta}, que no existe`);
      return [{ ...e, path }];
    });
  };

  const roms = entries('roms');
  const partidas = entries('partidas');
  const romIds = new Set(roms.map((r) => r.id));
  for (const p of partidas) {
    if (!romIds.has(p.rom)) errors.push(`recursos.json: la partida ${p.id} es de la ROM «${p.rom}», que no está en roms`);
  }
  return { roms, partidas, errors };
}
