// Las dos vistas del mapa: quién usa a quién, y quién da y pide cada capacidad y cada puerto. Aquí se decide qué pieza va en
// qué piso y dónde; la página (`page/app.js`) solo las proyecta y las pinta.

/** Los nombres de las capas para quien mira el mapa. Una capa nueva sale con el suyo hasta que se añada aquí. */
const NAMES = { app: 'Apps', feature: 'Funcionalidades', engine: 'Motores', adapter: 'Adaptadores', system: 'Consolas', family: 'Familias', core: 'Núcleo' };
export const layerName = (kind) => NAMES[kind] ?? kind;

export const shortName = (name) => name.replace(/^@[^/]+\//, '');
export const pieceId = (name) => `pieza-${shortName(name)}`;
export const keyId = (id) => `clave-${id}`;
/** Un plugin se llama como lo ve el jugador; lo demás, como su carpeta. */
export const labelOf = (graph, p) => graph.plugins.find((x) => x.package === p.name)?.name ?? p.dir.split('/').at(-1);

// ---- Dónde va cada cosa. Unidades del mapa: x hacia la derecha, z hacia quien mira, y hacia arriba.

const TILE = { w: 2.3, d: 1.3 };
const GAP = 0.3;
/** El borde de delante de una placa, donde va su nombre. */
const STRIP = 0.8;
const BETWEEN = 0.9;
/** Lo que sube un piso sobre el de abajo: lo justo para no taparlo, mirando desde donde se abre el mapa (`START`, en `page/app.js`). */
const rise = (below, above) => 1.4 + ((depth(below) + depth(above)) / 2) * 0.95;
const depth = (plates) => Math.max(...plates.map((p) => p.d));

function plate(kind, name, nodes) {
  const cols = Math.ceil(nodes.length / Math.max(1, Math.round(Math.sqrt(nodes.length / 1.7))));
  const rows = Math.ceil(nodes.length / cols);
  const w = cols * (TILE.w + GAP) + GAP;
  const d = rows * (TILE.d + GAP) + GAP + STRIP;
  const at = (i) => ({ x: -w / 2 + GAP + TILE.w / 2 + (i % cols) * (TILE.w + GAP), z: -d / 2 + GAP + TILE.d / 2 + Math.floor(i / cols) * (TILE.d + GAP) });
  return { kind, name, w, d, strip: STRIP, nodes: nodes.map((n, i) => ({ ...n, ...TILE, ...at(i) })) };
}

/** Coloca los pisos, del de abajo al de arriba, con las placas de cada uno en fila y centradas. */
function stack(floors) {
  let y = 0;
  return floors.flatMap((plates, level) => {
    if (level) y += rise(floors[level - 1], plates);
    const height = y;
    let left = -(plates.reduce((n, p) => n + p.w, 0) + BETWEEN * (plates.length - 1)) / 2;
    return plates.map((p) => {
      const x = left + p.w / 2;
      left += p.w + BETWEEN;
      return { ...p, x, y: height, z: 0, nodes: p.nodes.map((n) => ({ ...n, x: n.x + x })) };
    });
  });
}

const packagePlate = (graph, kind, packages) =>
  plate(
    kind,
    layerName(kind),
    packages.map((p) => ({ id: pieceId(p.name), kind, label: labelOf(graph, p) })),
  );

// ---- Las vistas

/** Si se llega de una pieza a otra pasando por alguna más: entonces el cable directo no añade nada al dibujo. */
function impliedBy(edges) {
  const next = Map.groupBy(edges, (e) => e.from);
  const reaches = (from, to, seen = new Set()) =>
    (next.get(from) ?? []).some((e) => e.to === to || (!seen.has(e.to) && (seen.add(e.to), reaches(e.to, to, seen))));
  return ({ from, to }) => next.get(from).some((e) => e.to !== to && reaches(e.to, to));
}

export function packagesView(graph) {
  const floors = [];
  for (const { kind, level } of graph.layers) {
    const packages = graph.packages.filter((p) => p.kind === kind);
    if (packages.length) (floors[level] ??= []).push(packagePlate(graph, kind, packages));
  }
  const edges = graph.dependencies.filter((d) => d.files).map((d) => ({ from: pieceId(d.from), to: pieceId(d.to), type: 'uses' }));
  const implied = impliedBy(edges);
  return {
    id: 'paquetes',
    tab: 'Quién usa a quién',
    hint: 'Cada piso es una distancia al núcleo, y cada cable, un import de verdad. Los cables solo bajan. Los que se deducen de otros se ven al elegir una pieza.',
    legend: [['uses', 'Usa a']],
    plates: stack(floors.filter(Boolean)),
    edges: edges.map((e) => ({ ...e, implied: implied(e) })),
  };
}

/** Lo que un paquete necesita para funcionar, según su plugin. Lo demás que lee, lo usa si está. */
export function needsOf(graph, name) {
  return new Set(graph.plugins.filter((p) => p.package === name).flatMap((p) => [...p.requires, ...p.requiresPorts]));
}

export function keysView(graph) {
  const packages = graph.packages.filter((p) => p.gives.length || p.reads.length || p.implements.length);
  const isPort = new Set(graph.keys.filter((k) => k.type === 'port').map((k) => k.id));
  /** Abajo, las capas que dan alguna capacidad o ponen en práctica algún puerto. Las apps, siempre arriba: lo que más hacen es usarlas. */
  const below = new Set(packages.filter((p) => p.kind !== 'app' && (p.implements.length || p.gives.some((id) => !isPort.has(id)))).map((p) => p.kind));
  const row = (inside) =>
    graph.layers
      .map((l) => l.kind)
      .filter((k) => below.has(k) === inside && packages.some((p) => p.kind === k))
      .map((k) =>
        packagePlate(
          graph,
          k,
          packages.filter((p) => p.kind === k),
        ),
      );
  const keys = [
    ['capability', 'Capacidades: lo que se sabe del juego'],
    ['port', 'Puertos: lo que viene de fuera'],
  ]
    .map(([type, name]) => [type, name, graph.keys.filter((k) => k.type === type)])
    .filter(([, , list]) => list.length)
    .map(([type, name, list]) =>
      plate(
        type,
        name,
        list.map((k) => ({ id: keyId(k.id), kind: type, label: k.constant.replaceAll('_', ' ') })),
      ),
    );

  const edges = packages.flatMap((p) => {
    const needs = needsOf(graph, p.name);
    const to = (ids, type) => ids.map((id) => ({ from: pieceId(p.name), to: keyId(id), type }));
    return [
      ...to(
        p.reads.filter((id) => needs.has(id)),
        'needs',
      ),
      ...to(
        p.reads.filter((id) => !needs.has(id)),
        'reads',
      ),
      ...to(p.gives, 'gives'),
      ...to(p.implements, 'implements'),
    ];
  });
  return {
    id: 'claves',
    tab: 'Quién da qué',
    hint: 'En medio, las capacidades y los puertos. Arriba, quien los usa; abajo, quien los da. Una función nunca llama a un motor: los dos se encuentran aquí.',
    legend: [
      ['needs', 'Lo necesita'],
      ['reads', 'Lo usa si está'],
      ['gives', 'Lo da o lo conecta'],
      ['implements', 'Lo pone en práctica'],
    ],
    plates: stack([row(true), keys, row(false)].filter((f) => f.length)),
    edges,
  };
}

export const views = (graph) => [packagesView(graph), keysView(graph)];
