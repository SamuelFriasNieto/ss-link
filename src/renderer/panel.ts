import { speciesName } from '../game/species';
import { GameState } from '../game/state';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

const show = (v: number | null) => (v === null ? '—' : String(v));

/** Pinta el panel de estado. Usa textContent: los motes nunca se interpretan como HTML. */
export function renderPanel(el: HTMLElement, s: GameState, gameCode: string, hasTable: boolean): void {
  const frag = document.createDocumentFragment();
  frag.append(h('h2', `Estado · ${gameCode}`));
  if (!hasTable) frag.append(h('p', `Sin tabla de direcciones para ${gameCode}`, 'warn'));

  const pos = h('p', '', 'mono');
  pos.textContent = `Mapa ${show(s.mapId)} · X ${show(s.x)} · Y ${show(s.y)}`;
  frag.append(pos);

  if (!s.party.length) {
    frag.append(h('p', 'Sin equipo', 'muted'));
  } else {
    const ul = h('ul');
    for (const m of s.party) {
      ul.append(h('li', `${m.nickname} (${speciesName(m.species)}) Nv. ${m.level} — PS ${m.hp}/${m.maxHp}`));
    }
    frag.append(ul);
    if (s.partySource === 'auto') frag.append(h('p', 'equipo encontrado automáticamente', 'muted'));
  }
  el.replaceChildren(frag);
}
