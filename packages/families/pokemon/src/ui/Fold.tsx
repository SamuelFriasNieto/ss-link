import { type ReactNode, useState } from 'react';

/** Un apartado plegado: su título (y, junto a él, `peek`, lo que se quiera ver sin abrirlo) y, al pulsarlo, lo de dentro. */
export function Fold({ title, peek, children }: { title: string; peek?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="fold">
      <button type="button" className="fold-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="fold-title">{title}</span>
        {!open && peek}
      </button>
      {open && <div className="fold-body">{children}</div>}
    </section>
  );
}
