"""Busca cadenas de punteros (hasta 2 niveles) que lleguen al objetivo en TODAS las sesiones.

Uso: python chains.py <out> <dump_run1>:<objetivo_hex> <dump_run2>:<objetivo_hex> [...]
"""
import struct, sys

BASE = None
MAXOFF = 0x40000
out = sys.argv[1]
runs = []
for arg in sys.argv[2:]:
    name, target = arg.split(':')
    data = open(f'{out}/{name}.ram', 'rb').read()
    words = struct.unpack(f'<{len(data) // 4}I', data)
    # La región principal de la DS está alineada al tamaño del volcado completo.
    address = int(target, 16)
    base = address - address % len(data)
    if BASE is not None and BASE != base:
        sys.exit('Los objetivos deben pertenecer a la misma región de memoria')
    BASE = base
    runs.append((words, address))


def pointers_to(words, target, maxoff):
    """{dirección_del_puntero: desplazamiento} para punteros con 0 <= target - valor <= maxoff."""
    res = {}
    for i, v in enumerate(words):
        if BASE <= v <= target and target - v <= maxoff:
            res[BASE + i * 4] = target - v
    return res


# Nivel 1: misma dirección de puntero y mismo desplazamiento en todas las sesiones.
lvl1 = [pointers_to(w, t, MAXOFF) for w, t in runs]
common1 = set(lvl1[0].items())
for m in lvl1[1:]:
    common1 &= set(m.items())
print('Nivel 1 (puntero fijo + desplazamiento):')
for addr, off in sorted(common1, key=lambda p: (p[1], p[0]))[:15]:
    print(f'  [{addr:#010x}] + {off:#x}')

# Nivel 2: base fija -> puntero (puede moverse) -> + off1 -> + off2 = objetivo.
if not common1:
    cands = None
    for (w, t), m in zip(runs, lvl1):
        found = set()
        for paddr, off2 in m.items():  # paddr guarda un puntero al objetivo (en esta sesión)
            for baddr, off1 in pointers_to(w, paddr, 0x2000).items():
                found.add((baddr, off1, off2))
        cands = found if cands is None else cands & found
    print('Nivel 2 ([base] + off1 -> [..] + off2):')
    for baddr, off1, off2 in sorted(cands, key=lambda c: (c[0], c[1] + c[2]))[:20]:
        print(f'  [{baddr:#010x}] + {off1:#x} -> + {off2:#x}')
