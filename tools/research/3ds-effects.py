"""Investigación (#505): comprueba si los efectos (gritos, golpes) suenan enteros con el sonido frenado, ya sin la música.

La música sale igual muestra a muestra a cualquier velocidad, así que se resta. Las plantillas salen de una grabación con el
sonido a 0,3×: ahí los efectos quedan separados unos de otros. Después se mira con qué volumen aparece cada trozo de 0,1 s
de cada efecto en la otra grabación: 1 es que suena igual, 0 que se ha cortado.
Uso: python tools/research/3ds-effects.py <0,3x.wav> <su música sola.wav> <Nx.wav> <N> <música sola a 1x.wav>
Todas, desde el mismo estado guardado y con las mismas pulsaciones; las de música sola, sin pulsar nada (3ds-hold.ts).
"""
import sys

import numpy as np

sys.stdout.reconfigure(encoding="utf8")
RATE, FPS, W = 32728, 59.83, 3272


def read(path):
    data = open(path, "rb").read()[44:]
    return np.frombuffer(data[: len(data) // 4 * 4], np.int16).reshape(-1, 2).mean(1)


def correlate(where, piece):
    size = len(where) + len(piece)
    return np.fft.irfft(np.fft.rfft(where, size) * np.conj(np.fft.rfft(piece, size)), size)[: len(where)]


def without_music(sound, music):
    """Busca el desfase donde solo suena la música, y la resta. Lo que quede sin música que restar, a cero."""
    best = (-1.0, 0)
    energy = np.concatenate([[0], np.cumsum(music**2)])
    for at in range(RATE, min(len(sound), 14 * RATE) - 5000, RATE // 2):
        piece = sound[at : at + 5000]
        scores = correlate(music, piece)[: len(music) - 5000] / np.sqrt((energy[5000:-1] - energy[:-5001]) * (piece @ piece) + 1)
        best = max(best, (float(scores.max()), int(scores.argmax()) - at))
    shift = best[1]
    print(f"parecido con la música sola: {best[0]:.4f}")
    first, last = max(0, -shift), min(len(sound), len(music) - shift)
    out = np.zeros(last)
    out[first:] = sound[first:last] - music[first + shift : last + shift]
    return out


slow_path, slow_music, fast_path, speed, music = sys.argv[1:]
speed = float(speed)
clean = without_music(read(slow_path), read(slow_music))
mixed = np.concatenate([without_music(read(fast_path), read(music)), np.zeros(2 * RATE)])
# Cada efecto es un tramo que no está en silencio, entre dos silencios de 0,3 s.
loud = np.sqrt((clean[: len(clean) // W * W].reshape(-1, W) ** 2).mean(1)) > 5
effects, start = [], None
for i in range(len(loud) + 1):
    if i < len(loud) and loud[i]:
        start = i if start is None else start
    elif start is not None and not loud[i : i + 3].any():
        piece = clean[start * W : i * W]
        onset = int(np.argmax(np.abs(piece) > 40))
        effects.append((piece[onset:], (start * W + onset) / RATE * FPS * 0.3))
        start = None


def pieces(places):
    columns, owner = [], []
    for n, ((piece, _), at) in enumerate(zip(effects, places)):
        for i in range(0, len(piece) - W // 2, W):
            part = piece[i : i + W]
            if np.sqrt((part**2).mean()) > 200 and at + i + len(part) < len(mixed):
                column = np.zeros(len(mixed))
                column[at + i : at + i + len(part)] = part
                columns.append(column)
                owner.append(n)
    return np.stack(columns, 1), np.array(owner)


places = [int(frame / FPS / speed * RATE) for _, frame in effects]
mixed = mixed[: places[-1] + 2 * RATE]
for _ in range(6):
    before = list(places)
    for n, (piece, frame) in enumerate(effects):
        X, owner = pieces(places)
        others = X[:, owner != n]
        rest = mixed - others @ np.linalg.lstsq(others, mixed, rcond=None)[0]
        # En su fotograma, o hasta 15 después. Si ahí no está, hasta 60 antes: es lo que se adelanta un grito.
        head = piece[: RATE // 2]
        for early in (10, 60):
            low, high = [max(0, int((frame + d) / FPS / speed * RATE)) for d in (-early, 15)]
            places[n] = at = low + int(correlate(rest[low : high + len(head)], head)[: high - low].argmax())
            there = rest[at : at + len(head)]
            if there @ head[: len(there)] > 0.5 * np.sqrt((there @ there) * (head @ head)):
                break
    if places == before:
        break
X, owner = pieces(places)
volume = np.linalg.lstsq(X, mixed, rcond=None)[0]
left = mixed - X @ volume
print(f"sin explicar: {100 * (left @ left) / (mixed @ mixed):.1f} % de la energía de los efectos")
for n, (_, frame) in enumerate(effects):
    print(f"fotograma {frame:4.0f} -> {places[n] / RATE * FPS * speed:4.0f}  " + " ".join(f"{v:.2f}" for v in volume[owner == n]))
