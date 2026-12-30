"""Investigación (#505): qué fotograma de una grabación enseña lo mismo que cada uno de otra, por sus miniaturas.

Uso: python tools/research/3ds-align.py <a.json> <b.json> [cada cuántos fotogramas]
Los .json los deja `rec:nombre,6` de 3ds-hold.ts. Si b va frenada, donde el juego espera a un sonido la cuenta de b salta.
"""
import json
import sys

import numpy as np

sys.stdout.reconfigure(encoding="utf8")
A, B = [json.load(open(f)) for f in sys.argv[1:3]]
step = int(sys.argv[3]) if len(sys.argv) > 3 else 60
a, b = [np.array([x["grey"] for x in r], np.float32) for r in (A, B)]
D = np.sqrt(((a**2).sum(1)[:, None] + (b**2).sum(1)[None] - 2 * a @ b.T).clip(0) / a.shape[1])
n, m = D.shape
cost = np.full((n + 1, m + 1), np.inf)
cost[0, 0] = 0
came = np.zeros((n, m), np.int8)
for i in range(n):
    for j in range(m):
        options = (cost[i, j], cost[i, j + 1], cost[i + 1, j])
        came[i, j] = k = int(np.argmin(options))
        cost[i + 1, j + 1] = D[i, j] + options[k]
i, j = n - 1, int(np.argmin(cost[n, 1:]))
path = []
while i >= 0 and j >= 0:
    path.append((i, j))
    i, j = [(i - 1, j - 1), (i - 1, j), (i, j - 1)][came[i, j]]
print("fotograma en a -> en b · segundos de sonido en a -> en b · diferencia de imagen")
last = -1
for i, j in reversed(path):
    frame = A[i]["frame"]
    if frame // step == last:
        continue
    last = frame // step
    print(f"{frame:6} -> {B[j]['frame']:6}   {A[i]['samples'] / 32728:6.2f} -> {B[j]['samples'] / 32728:6.2f}   {D[i, j]:.1f}")
