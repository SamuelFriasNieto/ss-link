// La página del mapa: un solo archivo HTML que se abre con doble clic y no pide nada a internet. Las tablas y las fichas se
// escriben aquí, con los mismos datos que el mapa, así que dicen lo mismo y se leen aunque el dibujo no funcione.
import { readFileSync } from 'node:fs';
import { keyId, labelOf, layerName, needsOf, pieceId, shortName, views } from './views.mjs';

const asset = (name) => readFileSync(new URL(`./page/${name}`, import.meta.url), 'utf8');

const esc = (text) => String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
/** Un texto del código: lo que va entre comillas invertidas, como código. */
const rich = (text) => esc(text).replace(/`([^`]+)`/g, '<code>$1</code>');
const plural = (n, one, many) => `${n.toLocaleString('es')} ${n === 1 ? one : many}`;
const day = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const list = (items) => (items.length ? `<ul class="links">${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : '<span class="none">Nadie</span>');
const table = (id, head, rows) =>
  `<table${id ? ` id="${id}"` : ''}><thead><tr>${head.map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows
    .map(({ id: row, cells }) => `<tr${row ? ` id="${row}"` : ''}>${cells.map((c, i) => `<td data-l="${head[i]}">${c}</td>`).join('')}</tr>`)
    .join('')}</tbody></table>`;

export function buildPage({ made, graph, notes }) {
  const byName = new Map(graph.packages.map((p) => [p.name, p]));
  const name = (p) => esc(labelOf(graph, p));
  const small = (text) => ` <small>${text}</small>`;
  const link = (p, extra = '') => `<a href="#${pieceId(p.name)}">${name(p)}</a>${extra}`;
  /** Con su capa al lado: una familia y un motor pueden llamarse casi igual. */
  const linkKind = (p) => link(p, small(esc(layerName(p.kind))));
  const linkKey = (id) => `<a href="#${keyId(id)}"><code>${esc(graph.keys.find((k) => k.id === id)?.constant ?? id)}</code></a>`;
  const sources = (n) => `${day(n.date)}. ${n.sources.map((s) => `<code>${esc(s)}</code>`).join(', ')}`;

  /** Cuánto se usa: en cuántos archivos, o si solo se declara o solo lo usan los tests. */
  const weight = (d) => small(d.files ? plural(d.files, 'archivo', 'archivos') : d.testFiles ? 'solo en los tests' : 'declarado y sin usar');
  const uses = (p) => graph.dependencies.filter((d) => d.from === p.name).map((d) => link(byName.get(d.to), weight(d)));
  const usedBy = (p) => graph.dependencies.filter((d) => d.to === p.name).map((d) => link(byName.get(d.from), weight(d)));

  const having = (id, what) => graph.packages.filter((p) => p[what].includes(id));
  const needing = (id, needed) => having(id, 'reads').filter((p) => needsOf(graph, p.name).has(id) === needed);

  const block = (title, items) => (items.length ? `<h4>${title}</h4>${list(items)}` : '');
  const notesOf = (p, kind) =>
    notes[kind].filter((n) => n.packages.includes(p.name)).map((n) => `<b>${esc(n.what)}</b>${small(`${rich(n.detail)} ${day(n.date)}.`)}`);

  const packageCard = (p) => {
    const plugins = graph.plugins.filter((x) => x.package === p.name);
    const needs = needsOf(graph, p.name);
    const ports = new Set(graph.keys.filter((k) => k.type === 'port').map((k) => k.id));
    return `<article class="card" id="${pieceId(p.name)}" style="--c:var(--k-${p.kind},var(--k-core))"><h3>${name(p)}</h3>
<p class="where">${esc(layerName(p.kind))} · <code>${esc(p.dir)}</code></p><p>${rich(p.description)}</p>
<p class="where">${plural(p.files, 'archivo', 'archivos')} y ${plural(p.lines, 'línea', 'líneas')} en <code>src</code>${p.testFiles ? `, sin contar ${plural(p.testFiles, 'archivo', 'archivos')} de pruebas` : ''}.</p>
${block('Juegos', plugins.flatMap((x) => x.games ?? []).map(esc))}${block(
      'Archivos que abre',
      plugins.flatMap((x) => x.extensions ?? []).map((e) => `<code>${esc(e)}</code>`),
    )}
${block('Necesita', [...needs].map(linkKey))}${block('Usa si está', p.reads.filter((id) => !needs.has(id)).map(linkKey))}
${block('Da', p.gives.filter((id) => !ports.has(id)).map(linkKey))}${block('Conecta', p.gives.filter((id) => ports.has(id)).map(linkKey))}${block('Pone en práctica', p.implements.map(linkKey))}
${block('Usa a', uses(p))}${block('Lo usan', usedBy(p))}
${block(
  'Formatos de red',
  graph.contracts.filter((c) => c.package === p.name).map((c) => `<code>${esc(c.file.slice(p.dir.length + 1))}</code>`),
)}
${block('Medido', notesOf(p, 'performance'))}${block('Pendiente', notesOf(p, 'debt'))}</article>`;
  };
  const keyCard = (k) => `<article class="card" id="${keyId(k.id)}" style="--c:var(--k-${k.type})"><h3><code>${esc(k.constant)}</code></h3>
<p class="where">${k.type === 'port' ? 'Puerto' : 'Capacidad'} · <code>${esc(k.id)}</code>, en ${link(byName.get(k.package))}</p>${k.description ? `<p>${rich(k.description)}</p>` : ''}
${block('Lo pone en práctica', having(k.id, 'implements').map(linkKind))}${block(k.type === 'port' ? 'Lo conecta' : 'La da', having(k.id, 'gives').map(linkKind))}
${block('Lo necesita', needing(k.id, true).map(linkKind))}${block('Lo usa si está', needing(k.id, false).map(linkKind))}</article>`;

  const keyRows = (type) =>
    graph.keys
      .filter((k) => k.type === type)
      .map((k) => ({
        id: `fila-${k.id}`,
        cells: [
          linkKey(k.id),
          k.description ? rich(k.description) : '<span class="none">Sin comentario en el código</span>',
          ...(type === 'port' ? [list(having(k.id, 'implements').map(linkKind))] : []),
          list(having(k.id, 'gives').map(linkKind)),
          list(needing(k.id, true).map(linkKind)),
          list(needing(k.id, false).map(linkKind)),
        ],
      }));
  const kinds = graph.layers.map((l) => l.kind);
  const noteRows = (kind) =>
    notes[kind].map((n) => ({
      cells: [`<b>${esc(n.what)}</b>`, rich(n.detail), list(n.packages.map((p) => (byName.has(p) ? link(byName.get(p)) : esc(p)))), sources(n)],
    }));

  const parts = {
    STYLE: asset('style.css'),
    MADE: `Generado el ${day(made.date)}${made.commit ? ` desde el commit <code>${esc(made.commit)}</code>${made.dirty ? ', con cambios sin guardar en git' : ''}` : ''}.`,
    WARNINGS: graph.warnings.length ? `<div class="card warn"><h2>No se ha sabido leer todo</h2>${list(graph.warnings.map(esc))}</div>` : '',
    LAYERS: table(
      '',
      ['Capa', 'Paquetes', 'Puede usar', 'No puede usar'],
      graph.layers
        .toSorted((a, b) => b.level - a.level)
        .map((l) => ({
          cells: [
            `<b>${esc(layerName(l.kind))}</b>`,
            String(graph.packages.filter((p) => p.kind === l.kind).length),
            l.may.map(layerName).join(', ') || 'Nada',
            kinds
              .filter((k) => !l.may.includes(k))
              .map(layerName)
              .join(', '),
          ],
        })),
    ),
    PACKAGES: table(
      '',
      ['Paquete', 'Capa', 'Usa a', 'Lo usan', 'Líneas'],
      graph.packages
        .toSorted((a, b) => kinds.indexOf(b.kind) - kinds.indexOf(a.kind))
        .map((p) => ({
          id: `fila-${shortName(p.name)}`,
          cells: [link(p, small(esc(shortName(p.name)))), esc(layerName(p.kind)), list(uses(p)), list(usedBy(p)), p.lines.toLocaleString('es')],
        })),
    ),
    CAPABILITIES: table('', ['Capacidad', 'Qué es', 'La da', 'La necesita', 'La usa si está'], keyRows('capability')),
    PORTS: table('', ['Puerto', 'Qué es', 'Lo pone en práctica', 'Lo conecta', 'Lo necesita', 'Lo usa si está'], keyRows('port')),
    CONTRACTS: table(
      '',
      ['Archivo', 'De quién', 'Qué dice de sí mismo', 'Decisiones'],
      graph.contracts.map((c) => ({
        cells: [
          `<code>${esc(c.file)}</code>`,
          link(byName.get(c.package)),
          c.summary
            ? rich(c.summary)
            : c.types.length
              ? `Sin comentario. Define ${c.types.map((t) => `<code>${esc(t)}</code>`).join(', ')}.`
              : 'Sin comentario.',
          c.adrs.map((a) => `ADR ${a}`).join(', ') || '<span class="none">Ninguna citada</span>',
        ],
      })),
    ),
    PERFORMANCE: table('', ['Qué', 'Cuánto', 'Dónde', 'Cuándo y de dónde sale'], noteRows('performance')),
    DEBT: table('', ['Qué', 'Por qué importa', 'Dónde', 'Desde cuándo y de dónde sale'], noteRows('debt')),
    PIECES: [...graph.packages.toSorted((a, b) => kinds.indexOf(b.kind) - kinds.indexOf(a.kind)).map(packageCard), ...graph.keys.map(keyCard)].join('\n'),
    // `<` escapado: un nombre con `</script>` cerraría el bloque.
    DATA: JSON.stringify(views(graph)).replaceAll('<', '\\u003c'),
    SCRIPT: asset('app.js'),
  };
  return asset('index.html').replace(/\{\{(\w+)\}\}/g, (_, key) => parts[key]);
}
