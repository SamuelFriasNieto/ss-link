// La foto de la arquitectura: `snapshot.txt`, un dato por línea y en orden. Es lo único del mapa que se guarda en git, y la
// escribe `pnpm architecture`. Un test la compara con el código, así que nadie cambia la arquitectura sin darse cuenta: el
// push y la CI fallan hasta que la foto nueva va en el commit, y quien revisa el PR ve en ella qué cambia. Solo lleva
// relaciones: ni líneas, ni archivos, ni textos, que cambian a diario sin que cambie la arquitectura.
import { fileURLToPath } from 'node:url';

export const SNAPSHOT = fileURLToPath(new URL('./snapshot.txt', import.meta.url));

const HEADER = `# La arquitectura, sacada del código. La escribe \`pnpm architecture\`: no la edites a mano.
# Si git da un conflicto aquí, quédate con cualquiera de las dos versiones y vuelve a lanzarlo.`;

export function snapshot({ layers, packages, dependencies, keys, plugins, contracts }) {
  const needed = (pkg) => new Set(plugins.filter((p) => p.package === pkg).flatMap((p) => [...p.requires, ...p.requiresPorts]));
  const blocks = [
    layers.map(({ kind, may }) => `capa ${kind}: ${may.length ? `puede importar ${[...may].sort().join(', ')}` : 'no importa nada'}`),
    packages.map((p) => `paquete ${p.name}: ${p.kind}`),
    dependencies.filter((d) => d.files).map((d) => `${d.from} importa ${d.to}`),
    keys.map((k) => `${k.type === 'port' ? 'puerto' : 'capacidad'} ${k.id}: ${k.package}`),
    packages.flatMap((p) => [
      ...p.implements.map((id) => `${p.name} pone en práctica ${id}`),
      ...p.gives.map((id) => `${p.name} da ${id}`),
      ...[...needed(p.name)].map((id) => `${p.name} necesita ${id}`),
      ...p.reads.filter((id) => !needed(p.name).has(id)).map((id) => `${p.name} usa si está ${id}`),
    ]),
    contracts.map((c) => `formato de red ${c.file}`),
  ];
  return `${[HEADER, ...blocks.map((lines) => lines.sort().join('\n'))].join('\n\n')}\n`;
}

const facts = (text) => text.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));

/** Lo que entra y lo que sale de una foto a otra. */
export function differences(before, after) {
  const [old, now] = [facts(before), facts(after)];
  return { added: now.filter((l) => !old.includes(l)), removed: old.filter((l) => !now.includes(l)) };
}
