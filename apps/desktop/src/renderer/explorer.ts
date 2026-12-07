import { Ram } from '../game/ram';
import { Filter, findPointersTo, Scanner, Width } from '../game/scanner';

const SHOWN = 50;
const POINTER_DISTANCE = 0x1000;

const hex = (n: number, pad = 0) => `0x${n.toString(16).toUpperCase().padStart(pad, '0')}`;

/** JSON de un FieldRef listo para pegar en data/roms/<código>.json. */
export function fieldRefSnippet(base: number, offsets: number[], width: Width): string {
  return JSON.stringify({ base: hex(base, 8), offsets: offsets.map((o) => hex(o)), type: `u${width}` });
}

function copy(text: string): void {
  // require perezoso: este módulo también se carga en los tests, fuera de Electron.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('electron').clipboard.writeText(text);
}

function readWidth(ram: Ram, addr: number, width: Width): number | null {
  return width === 8 ? ram.u8(addr) : width === 16 ? ram.u16(addr) : ram.u32(addr);
}

/** Interfaz del explorador de memoria: búsqueda por filtros, lista de candidatos y búsqueda de punteros. */
export class Explorer {
  private scanner: Scanner | null = null;
  private readonly rows: HTMLTableSectionElement;
  private readonly count: HTMLElement;
  private readonly pointers: HTMLElement;
  private readonly width: HTMLSelectElement;

  constructor(private readonly el: HTMLElement, private readonly getRam: () => Ram | null) {
    el.innerHTML = `
      <h2>Explorador de memoria</h2>
      <div class="ex-row">
        <select class="ex-width"><option value="8">8 bits</option><option value="16" selected>16 bits</option><option value="32">32 bits</option></select>
        <button data-act="start">Nueva búsqueda</button>
        <span class="ex-count muted"></span>
      </div>
      <div class="ex-row">
        <input class="ex-value mono" placeholder="valor" size="8" />
        <button data-act="eq">Igual a</button>
        <button data-act="changed">Ha cambiado</button>
        <button data-act="unchanged">No ha cambiado</button>
      </div>
      <div class="ex-row">
        <input class="ex-by mono" placeholder="en (opcional)" size="10" />
        <button data-act="increased">Ha subido</button>
        <button data-act="decreased">Ha bajado</button>
      </div>
      <table class="mono ex-table"><thead><tr><th>Dirección</th><th>Ahora</th><th>Antes</th><th></th></tr></thead><tbody></tbody></table>
      <div class="ex-pointers mono"></div>`;
    this.rows = el.querySelector('tbody')!;
    this.count = el.querySelector('.ex-count')!;
    this.pointers = el.querySelector('.ex-pointers')!;
    this.width = el.querySelector('.ex-width')!;
    el.querySelectorAll<HTMLButtonElement>('button[data-act]').forEach((b) =>
      b.addEventListener('click', () => this.act(b.dataset.act!)),
    );
    this.renderCount();
  }

  /** Refresca los valores en directo de los candidatos mostrados. */
  refresh(): void {
    const ram = this.getRam();
    if (!ram || !this.scanner) return;
    const w = this.scanner.width;
    this.rows.querySelectorAll<HTMLTableRowElement>('tr').forEach((tr) => {
      const v = readWidth(ram, Number(tr.dataset.addr), w);
      tr.cells[1].textContent = v === null ? '—' : String(v);
    });
  }

  private num(sel: string): number | undefined {
    const raw = this.el.querySelector<HTMLInputElement>(sel)!.value.trim();
    if (!raw) return undefined;
    const n = Number(raw);
    return Number.isInteger(n) ? n : undefined;
  }

  private act(act: string): void {
    const ram = this.getRam();
    if (!ram) return void (this.count.textContent = 'Carga una ROM primero');
    if (act === 'start') {
      this.scanner = new Scanner(Number(this.width.value) as Width);
      this.scanner.start(ram);
    } else {
      if (!this.scanner) return void (this.count.textContent = 'Pulsa "Nueva búsqueda" primero');
      let f: Filter;
      if (act === 'eq') {
        const value = this.num('.ex-value');
        if (value === undefined) return void (this.count.textContent = 'Escribe un valor');
        f = { kind: 'eq', value };
      } else if (act === 'increased' || act === 'decreased') {
        f = { kind: act, by: this.num('.ex-by') };
      } else {
        f = { kind: act as 'changed' | 'unchanged' };
      }
      this.scanner.apply(ram, f);
    }
    this.pointers.replaceChildren();
    this.renderCount();
    this.renderRows();
  }

  private renderCount(): void {
    this.count.textContent = this.scanner ? `${this.scanner.count.toLocaleString('es')} candidatos` : '';
  }

  private renderRows(): void {
    const s = this.scanner;
    this.rows.replaceChildren();
    if (!s || s.count > 100_000) return;
    for (const c of s.candidates(SHOWN)) {
      const tr = document.createElement('tr');
      tr.dataset.addr = String(c.addr);
      for (const t of [hex(c.addr, 8), String(c.value), String(c.previous)]) {
        const td = document.createElement('td');
        td.textContent = t;
        tr.append(td);
      }
      const td = document.createElement('td');
      const ptr = document.createElement('button');
      ptr.textContent = 'Punteros';
      ptr.addEventListener('click', () => this.showPointers(c.addr));
      const cp = document.createElement('button');
      cp.textContent = 'Copiar JSON';
      cp.addEventListener('click', () => copy(fieldRefSnippet(c.addr, [], s.width)));
      td.append(ptr, cp);
      tr.append(td);
      this.rows.append(tr);
    }
  }

  private showPointers(target: number): void {
    const ram = this.getRam();
    if (!ram || !this.scanner) return;
    const width = this.scanner.width;
    const found = findPointersTo(ram, target, POINTER_DISTANCE).sort((a, b) => a.offset - b.offset).slice(0, SHOWN);
    const title = document.createElement('p');
    title.textContent = found.length
      ? `Punteros a ${hex(target, 8)} (puntero + desplazamiento):`
      : `Ningún puntero a ${hex(target, 8)} a menos de ${hex(POINTER_DISTANCE)} bytes`;
    this.pointers.replaceChildren(title);
    for (const p of found) {
      const row = document.createElement('div');
      row.textContent = `${hex(p.addr, 8)} + ${hex(p.offset)} `;
      const cp = document.createElement('button');
      cp.textContent = 'Copiar JSON';
      cp.addEventListener('click', () => copy(fieldRefSnippet(p.addr, [p.offset], width)));
      const deeper = document.createElement('button');
      deeper.textContent = 'Punteros a este';
      deeper.addEventListener('click', () => this.showPointers(p.addr));
      row.append(cp, deeper);
      this.pointers.append(row);
    }
  }
}
