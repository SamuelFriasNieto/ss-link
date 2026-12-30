// El mapa: proyecta las placas y las piezas que ya vienen colocadas (`views.mjs`) y las pinta en SVG. Sin bibliotecas: es una
// proyección sin perspectiva, así que una cara de arriba es un paralelogramo y su texto se inclina con una matriz.
// La pieza elegida está en la dirección (`#pieza-core`), así que los enlaces de las tablas y el botón de atrás también eligen.
(() => {
  const VIEWS = JSON.parse(document.getElementById('data').textContent);
  const $ = (id) => document.getElementById(id);
  const map = $('map');
  /** Píxeles del dibujo por unidad del mapa: con letras de tamaño normal los navegadores las colocan mejor. */
  const K = 100;
  const HIGH = 0.4;
  const THICK = 0.2;
  const START = { az: -0.34, el: 0.74, zoom: 1, dx: 0, dy: 0 };
  let cam = { ...START };
  let view = VIEWS[0];
  let picked = null;
  let over = null;

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const nodesOf = (v) => v.plates.flatMap((p) => p.nodes.map((n) => ({ ...n, y: p.y })));
  const has = (v, id) => nodesOf(v).some((n) => n.id === id);

  // ---- Proyección

  const project = (x, y, z) => {
    const [s, c, S, C] = [Math.sin(cam.az), Math.cos(cam.az), Math.sin(cam.el), Math.cos(cam.el)];
    const depth = x * s + z * c;
    return [(x * c - z * s) * K, (depth * S - y * C) * K, depth];
  };
  const at = (x, y, z) =>
    project(x, y, z)
      .slice(0, 2)
      .map((v) => v.toFixed(1))
      .join(' ');
  /** La matriz de lo que está tumbado mirando arriba, con su origen en ese punto. */
  const flat = (x, y, z) => {
    const [s, c, S] = [Math.sin(cam.az), Math.cos(cam.az), Math.sin(cam.el)];
    return `matrix(${c} ${s * S} ${-s} ${c * S} ${at(x, y, z)})`;
  };
  /** Una caja: la cara de arriba y las dos que se ven, la de delante y la del lado que toca según el giro. */
  const box = ({ x, z, w, d }, bottom, top, topClass, sideClass) => {
    const [l, r, b, f] = [x - w / 2, x + w / 2, z - d / 2, z + d / 2];
    const side = cam.az > 0 ? r : l;
    const face = (...points) => `M${points.map((p) => at(...p)).join('L')}Z`;
    return `<path class="${sideClass}" d="${face([l, bottom, f], [r, bottom, f], [r, top, f], [l, top, f])}${face([side, bottom, f], [side, bottom, b], [side, top, b], [side, top, f])}"/><path class="${topClass}" d="${face([l, top, b], [r, top, b], [r, top, f], [l, top, f])}"/>`;
  };

  // ---- Textos de las piezas: tan grandes como quepan, en una, dos o tres líneas

  const pen = document.createElement('canvas').getContext('2d');
  pen.font = '800 100px system-ui, "Segoe UI", sans-serif';
  const fitted = new Map();
  function fit(text, w, h) {
    const key = `${text}|${w}|${h}`;
    if (fitted.has(key)) return fitted.get(key);
    // Se puede partir por los espacios y detrás de un guion.
    const words = text.split(/ |(?<=-)/);
    const glue = (line, word) => (line.endsWith('-') ? line + word : `${line} ${word}`);
    let best = { size: 0, lines: [text] };
    for (let cuts = 0; cuts < 1 << Math.min(words.length - 1, 8); cuts++) {
      const lines = [words[0]];
      words.slice(1).forEach((word, i) => (cuts & (1 << i) ? lines.push(word) : (lines[lines.length - 1] = glue(lines[lines.length - 1], word))));
      if (lines.length > 3) continue;
      const wide = Math.max(...lines.map((l) => pen.measureText(l).width)) / 100;
      const size = Math.min(36, (w * K * 0.9) / wide, (h * K * 0.86) / (lines.length * 1.12));
      if (size > best.size + 0.5) best = { size, lines };
    }
    fitted.set(key, best);
    return best;
  }
  const label = (n, y) => {
    const { size, lines } = fit(n.label, n.w, n.d);
    return `<text transform="${flat(n.x, y, n.z)}" font-size="${size.toFixed(1)}">${lines.map((l, i) => `<tspan x="0" y="${((i - (lines.length - 1) / 2) * size * 1.12).toFixed(1)}">${esc(l)}</tspan>`).join('')}</text>`;
  };

  // ---- Dibujo

  /** El recorrido de un cable: de debajo de la pieza de arriba al borde de atrás de la de abajo, donde no tapa su nombre. */
  function wirePath(from, to) {
    const [hi, lo] = from.y > to.y ? [from, to] : [to, from];
    const shift = (a, b) => a.x + Math.max(-0.38, Math.min(0.38, (b.x - a.x) * 0.05)) * a.w;
    const top = [shift(hi, lo), hi.y - THICK, hi.z];
    const end = [shift(lo, hi), lo.y + HIGH, lo.z - lo.d * 0.44];
    const bend = (top[1] - end[1]) * 0.45;
    const points = [top, [top[0], top[1] - bend, top[2]], [end[0], end[1] + bend, end[2]], end];
    if (hi === to) points.reverse();
    const [a, b, c, d] = points.map((p) => at(...p));
    return `M${a}C${b} ${c} ${d}`;
  }

  function draw() {
    const nodes = new Map(nodesOf(view).map((n) => [n.id, n]));
    const focus = nodes.has(over) ? over : nodes.has(picked) ? picked : null;
    const wires = view.edges.filter((e) => (focus ? e.from === focus || e.to === focus : !e.implied));
    const lit = focus && new Set([focus, ...wires.flatMap((e) => [e.from, e.to])]);
    const many = !lit && wires.length > 60 ? 'many' : '';
    const wire = (e, extra) => {
      const colour = nodes.get(e.from).kind;
      return `<path class="wire t-${e.type} ${lit ? 'lit' : many} ${extra}" style="--w:color-mix(in oklab,var(--k-${colour}) ${lit ? 35 : 62}%,var(--ink))" d="${wirePath(nodes.get(e.from), nodes.get(e.to))}" ${extra ? '' : 'marker-end="url(#tip)"'}/>`;
    };

    const floors = [...new Set(view.plates.map((p) => p.y))].sort((a, b) => a - b);
    let out =
      '<defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.4" markerHeight="3.4" orient="auto"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker></defs>';
    for (const y of floors) {
      // De atrás adelante: lo de delante tapa. Y los cables que acaban en este piso, antes de pintar el de encima, que los tapa.
      const plates = view.plates.filter((p) => p.y === y).sort((a, b) => project(a.x, y, a.z)[2] - project(b.x, y, b.z)[2]);
      for (const p of plates) {
        const front = p.z + p.d / 2;
        out += `<g style="--c:var(--k-${p.kind},var(--k-core))">${box(p, y - THICK, y, 'plate', 'plate-side')}<text class="floor-name" font-size="46" transform="${flat(p.x - p.w / 2 + 0.35, y, front - p.strip / 2)}">${esc(p.name)}</text>`;
        for (const n of [...p.nodes].sort((a, b) => project(a.x, y, a.z)[2] - project(b.x, y, b.z)[2])) {
          out += `<g class="tile ${lit && !lit.has(n.id) ? 'off' : ''} ${n.id === picked ? 'on' : ''}" data-id="${esc(n.id)}" style="--c:var(--k-${n.kind},var(--k-core))">${box(n, y, y + HIGH, 'top', 'side')}${label(n, y + HIGH)}</g>`;
        }
        out += '</g>';
      }
      out += wires
        .filter((e) => Math.min(nodes.get(e.from).y, nodes.get(e.to).y) === y)
        .map((e) => wire(e, ''))
        .join('');
    }
    out += wires.map((e) => wire(e, 'ghost')).join('');
    map.innerHTML = out;
    frame(nodes.get(picked));
  }

  /** Encuadra: todo el mapa o, de cerca, la pieza elegida. */
  function frame(target) {
    const points = view.plates.flatMap((p) =>
      [-1, 1].flatMap((i) => [-1, 1].flatMap((j) => [p.y - THICK, p.y + HIGH].map((y) => project(p.x + (i * p.w) / 2, y, p.z + (j * p.d) / 2)))),
    );
    const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const [w, h] = [((right - left) * 1.06) / cam.zoom, ((bottom - top) * 1.14) / cam.zoom];
    const [cx, cy] = target && cam.zoom > 1 ? project(target.x, target.y, target.z) : [(left + right) / 2, (top + bottom) / 2];
    map.setAttribute('viewBox', [cx - w / 2 + cam.dx, cy - h / 2 + cam.dy, w, h].map((v) => v.toFixed(1)).join(' '));
  }

  // ---- Lo que hay alrededor

  function side() {
    const box = $('side');
    box.replaceChildren();
    const card = picked && document.getElementById(picked);
    if (card) {
      const copy = card.cloneNode(true);
      copy.removeAttribute('id');
      box.append(copy);
      const all = document.createElement('button');
      all.textContent = 'Ver todo';
      all.onclick = () => go(`vista-${view.id}`);
      box.append(all);
    } else {
      const links = (p) =>
        `<h4>${esc(p.name)}</h4><ul class="links">${p.nodes.map((n) => `<li><a href="#${esc(n.id)}">${esc(n.label)}</a></li>`).join('')}</ul>`;
      box.innerHTML = `<h2>${esc(view.tab)}</h2><p>${esc(view.hint)}</p>${[...view.plates].reverse().map(links).join('')}`;
    }
    box.scrollTop = 0;
  }

  function show(next) {
    const changed = next !== view;
    view = next;
    if (changed) cam = { ...START };
    $('tabs').innerHTML = VIEWS.map((v) => `<button data-view="${v.id}" aria-pressed="${v === view}">${esc(v.tab)}</button>`).join('');
    $('legend').innerHTML = view.legend
      .map(
        ([type, text]) =>
          `<span><svg viewBox="0 0 60 16" aria-hidden="true"><path class="wire t-${type}" style="--w:var(--ink)" d="M2 8H58"/></svg>${esc(text)}</span>`,
      )
      .join('');
    side();
    draw();
  }

  /** Elige lo que diga la dirección. Una sección de la página no es una pieza: no cambia el mapa. */
  function follow() {
    const id = decodeURIComponent(location.hash.slice(1));
    const asked = VIEWS.find((v) => id === `vista-${v.id}`);
    const found = has(view, id) ? view : VIEWS.find((v) => has(v, id));
    if (!found && !asked && id) return;
    picked = found ? id : null;
    cam.dx = cam.dy = 0;
    show(asked ?? found ?? VIEWS[0]);
    if (found) $('scene').scrollIntoView({ block: 'nearest' });
  }
  /** Cambia la dirección sin que el navegador baje hasta la ficha, que está al final de la página. */
  function go(id) {
    history.pushState(null, '', `#${id}`);
    follow();
  }
  addEventListener('popstate', follow);
  addEventListener('click', (e) => {
    const id = e.target.closest?.('a[href^="#"]')?.getAttribute('href').slice(1);
    if (!id || e.ctrlKey || e.metaKey || !VIEWS.some((v) => has(v, id))) return;
    e.preventDefault();
    go(id);
  });

  $('tabs').onclick = (e) => {
    const id = e.target.closest('button')?.dataset.view;
    if (!id) return;
    // Una pieza que está en las dos vistas sigue elegida al cambiar.
    const next = VIEWS.find((v) => v.id === id);
    if (picked && has(next, picked)) show(next);
    else go(`vista-${id}`);
    $('tabs').querySelector(`[data-view="${id}"]`).focus();
  };

  // ---- Mover el mapa

  const turn = (dx, dy = 0) => {
    cam.az = Math.max(-1.1, Math.min(1.1, cam.az + dx));
    cam.el = Math.max(0.35, Math.min(1.35, cam.el + dy));
    draw();
  };
  const zoom = (k) => {
    cam.zoom = Math.max(1, Math.min(5, cam.zoom * k));
    if (cam.zoom === 1) cam.dx = cam.dy = 0;
    draw();
  };
  $('left').onclick = () => turn(0.2);
  $('right').onclick = () => turn(-0.2);
  $('closer').onclick = () => zoom(1.3);
  $('farther').onclick = () => zoom(1 / 1.3);
  $('reset').onclick = () => ((cam = { ...START }), draw());
  map.addEventListener('keydown', (e) => {
    const act = {
      ArrowLeft: () => turn(0.12),
      ArrowRight: () => turn(-0.12),
      ArrowUp: () => turn(0, 0.1),
      ArrowDown: () => turn(0, -0.1),
      '+': () => zoom(1.3),
      '-': () => zoom(1 / 1.3),
    }[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  });
  map.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    },
    { passive: false },
  );

  const tileAt = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.tile')?.dataset.id ?? null;
  let drag = null;
  map.addEventListener('pointerdown', (e) => (drag = { x: e.clientX, y: e.clientY, moved: 0 }));
  addEventListener('pointermove', (e) => {
    if (!drag) {
      const id = map.contains(e.target) ? tileAt(e) : null;
      if (id === over || e.pointerType !== 'mouse') return;
      over = id;
      draw();
      return;
    }
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
    if (drag.moved < 5) return;
    over = null;
    if (e.shiftKey) {
      const k = map.viewBox.baseVal.width / map.clientWidth;
      cam.dx -= dx * k;
      cam.dy -= dy * k;
      draw();
    } else turn(-dx * 0.005, e.pointerType === 'mouse' ? dy * 0.004 : 0);
  });
  addEventListener('pointerup', (e) => {
    if (drag && drag.moved < 5 && map.contains(e.target)) {
      const id = tileAt(e);
      over = null;
      if (id && id !== picked) go(id);
      else if (picked) go(`vista-${view.id}`);
    }
    drag = null;
  });
  addEventListener('pointercancel', () => (drag = null));

  follow();
  // Con una pieza en la dirección, el navegador baja a su ficha al acabar de cargar: se vuelve al mapa.
  addEventListener('load', () => requestAnimationFrame(follow));
})();
