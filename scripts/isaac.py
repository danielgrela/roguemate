"""Convierte cualquier dibujo al estilo común de los objetos.

Reglas (las mismas para todos, sin excepciones):
  - rejilla real de 24 x 24, el tamaño que ocupa un objeto en Isaac, sin suavizado: un píxel es opaco o no existe;
  - contorno exterior de 1 px, casi negro e igual en todos;
  - como mucho seis colores por pieza y tres tonos por material, sacados de una única paleta sucia y apagada;
  - sombra dura abajo a la derecha y un brillo corto arriba a la izquierda.
"""
import warnings

import numpy as np
from PIL import Image

SIZE = 24
INK = (22, 14, 18)

# Rampas de oscuro a claro. Las sombras tiran a morado o marrón, nunca a gris puro.
RAMPS = {
    'hueso': ['#4b3a3a', '#85705f', '#bfa98a', '#e6d8b8', '#fbf6e4'],
    'gris': ['#2a2530', '#4a4552', '#76727e', '#a8a6ae', '#dad9dc'],
    'carne': ['#5c2b30', '#96504a', '#cd8070', '#eeb09a', '#fbd9c6'],
    'rojo': ['#3d0d15', '#701520', '#a92328', '#d8453a', '#f28a70'],
    'naranja': ['#5a2410', '#96421a', '#cf6a24', '#eb9a3c', '#f8cc78'],
    'amarillo': ['#5e3c12', '#a06c1c', '#d8a22c', '#f2cd50', '#fbeea0'],
    'marron': ['#2e1a16', '#54321f', '#7e5030', '#aa784a', '#d2a878'],
    'verde': ['#16281c', '#28492a', '#43733a', '#74a04c', '#b4cc7c'],
    'turquesa': ['#10302f', '#1e5650', '#368676', '#6cb89c', '#b4e0c4'],
    'azul': ['#161d3c', '#28396c', '#40609c', '#6c98c8', '#b0d4ea'],
    'morado': ['#261536', '#452660', '#6d4590', '#9c78bc', '#d0b4e0'],
    'rosa': ['#4c1a36', '#863258', '#c05c80', '#e494a8', '#f8ccd0'],
}


def _rgb(c):
    return [int(c[i:i + 2], 16) for i in (1, 3, 5)]


PALETTE = np.array([_rgb(c) for r in RAMPS.values() for c in r], float)


def _grade(c):
    """Ambiente de sótano: baja luz y saturación, y tiñe las sombras de granate."""
    grey = c @ [0.3, 0.59, 0.11]
    c = grey[:, None] + (c - grey[:, None]) * 0.88
    light = (grey / 255)[:, None]
    return np.clip(c * (0.76 + 0.17 * light) + np.array([10, 0, 4]) * (1 - light), 0, 255)


# Se elige color con PALETTE, que se parece a los dibujos de partida, y se pinta con esta.
SHOWN = _grade(PALETTE)


def _lab(c):
    c = np.asarray(c, float) / 255
    c = np.where(c > 0.04045, ((c + 0.055) / 1.055) ** 2.4, c / 12.92)
    m = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
    x = c @ m.T / np.array([0.9505, 1, 1.089])
    f = np.where(x > 0.008856, np.cbrt(x), 7.787 * x + 16 / 116)
    return np.stack([116 * f[..., 1] - 16, 500 * (f[..., 0] - f[..., 1]), 200 * (f[..., 1] - f[..., 2])], -1)


PAL_LAB = _lab(PALETTE)
# El tono manda sobre la luz: así un amarillo en sombra sigue siendo amarillo y no se vuelve gris.
WEIGHT = np.array([0.75, 1.0, 1.0])


def _peel(a, depth=3):
    """Quita el contorno que ya traiga el dibujo; el común se añade al final."""
    for _ in range(depth):
        solid = a[..., 3] > 110
        pad = np.pad(solid, 1)
        edge = solid & ~(pad[:-2, 1:-1] & pad[2:, 1:-1] & pad[1:-1, :-2] & pad[1:-1, 2:])
        dark = a[..., :3].max(-1) < 105
        a[edge & dark, 3] = 0
        a[~solid, 3] = 0
    return a


def _nearest(lab, idx):
    return idx[np.argmin((((lab[..., None, :] - PAL_LAB[idx]) * WEIGHT) ** 2).sum(-1), -1)]


ALL = np.arange(len(PALETTE))


def sprite_layer(layer, colors=6):
    """Pasa una capa pintada en grande a índices de paleta en la rejilla final (-1 es vacío)."""
    k = layer.width // (SIZE * 4)
    a = np.asarray(layer.resize((SIZE * 4, SIZE * 4), Image.Resampling.BOX) if k > 1 else layer).copy()
    whole = a[..., 3] > 110
    peeled = _peel(a.copy(), 6)
    # Un objeto que es casi todo oscuro perdería el cuerpo al pelarlo.
    a = peeled if (peeled[..., 3] > 110).sum() >= 0.55 * whole.sum() else _peel(a, 2)
    solid = a[..., 3] > 110
    if not solid.any():
        return np.full((SIZE, SIZE), -1)
    lab = _lab(a[..., :3])
    near = _nearest(lab, ALL)
    left = np.bincount(near[solid], minlength=len(PALETTE)).astype(float)
    chosen = []
    for _ in range(colors):
        c = int(np.argmax(left))
        if left[c] < 0.008 * solid.sum():
            break
        chosen.append(c)
        d = np.sqrt((((PAL_LAB - PAL_LAB[c]) * WEIGHT) ** 2).sum(-1))
        left *= np.clip(d / 34, 0, 1)
        left[c] = 0
        r = c // 5
        if sum(x // 5 == r for x in chosen) == 3:
            left[r * 5:r * 5 + 5] = 0
    near = _nearest(lab, np.array(chosen))
    # Pesan más los píxeles que contrastan con su entorno: ojos, brillos y grietas no se diluyen.
    light = np.where(solid, lab[..., 0], np.nan)
    pad = np.pad(light, 6, constant_values=np.nan)
    with np.errstate(all='ignore'), warnings.catch_warnings():
        warnings.simplefilter('ignore')
        around = np.nanmean([np.roll(pad, (dy, dx), (0, 1)) for dy in (-6, 0, 6) for dx in (-6, 0, 6)], 0)[6:-6, 6:-6]
    weight = np.where(solid, 1 + np.clip(np.abs(np.nan_to_num(light - around)) - 12, 0, 40) / 16, 0)
    grid = np.full((SIZE, SIZE), -1)
    for y in range(SIZE):
        for x in range(SIZE):
            q = (slice(y * 4, y * 4 + 4), slice(x * 4, x * 4 + 4))
            if solid[q].mean() >= 0.45:
                grid[y, x] = np.bincount(near[q].ravel(), weight[q].ravel()).argmax()
    return _clean(_clean(grid))


def tone(color, step):
    """Índice de paleta de un color, `step` pasos más claro o más oscuro dentro de su rampa."""
    i = int(_nearest(_lab(np.array(color, float))[None], ALL)[0])
    base = i // 5 * 5
    return base + int(np.clip(i - base + step, 0, 4))


def ring(full):
    """Vecinos vacíos de una silueta: donde va el contorno."""
    pad = np.pad(full, 1)
    return ~full & (pad[:-2, 1:-1] | pad[2:, 1:-1] | pad[1:-1, :-2] | pad[1:-1, 2:])


def _around(g, y, x):
    return [g[v, u] if 0 <= v < SIZE and 0 <= u < SIZE else -1 for v, u in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1))]


def _patches(mask, same, diagonal=False):
    """Manchas conectadas de `mask`; `same(a, b)` dice si dos celdas van juntas."""
    seen = np.zeros_like(mask, bool)
    steps = [(-1, 0), (1, 0), (0, -1), (0, 1)] + ([(-1, -1), (-1, 1), (1, -1), (1, 1)] if diagonal else [])
    for start in zip(*np.nonzero(mask)):
        if seen[start]:
            continue
        patch, todo = [], [start]
        seen[start] = True
        while todo:
            y, x = todo.pop()
            patch.append((y, x))
            for dy, dx in steps:
                q = (y + dy, x + dx)
                if 0 <= q[0] < SIZE and 0 <= q[1] < SIZE and mask[q] and not seen[q] and same((y, x), q):
                    seen[q] = True
                    todo.append(q)
        yield patch


def _tidy(grid, keep):
    """Repasa el dibujo como lo haría una persona: sin puntas sueltas, motas ni agujeros de un píxel."""
    g = grid.copy()
    full = g != -1
    for y in range(SIZE):
        for x in range(SIZE):
            if keep[y, x] or not full[y, x]:
                continue
            n = [v == 1 for v in _around(full, y, x)]
            if sum(n) != 1:
                continue
            # Un píxel que asoma de un borde ancho es ruido; en una punta fina, no.
            dy, dx = ((-1, 0), (1, 0), (0, -1), (0, 1))[n.index(True)]
            a, b = _around(full, y + dy, x + dx)[2:] if dy else _around(full, y + dy, x + dx)[:2]
            if a == 1 and b == 1:
                g[y, x] = -1
    # Motas: manchas de uno o dos píxeles que apenas contrastan se funden con lo que las rodea.
    for patch in list(_patches((g >= 0) & ~keep, lambda a, b: g[a] == g[b], True)):
        if len(patch) > 2:
            continue
        near = [c for q in patch for c in _around(g, *q) if c >= 0 and c != g[patch[0]]]
        if not near:
            continue
        best = max(set(near), key=near.count)
        gap = np.sqrt((((PAL_LAB[best] - PAL_LAB[g[patch[0]]]) * WEIGHT) ** 2).sum())
        if gap < (34 if len(patch) == 1 else 24):
            for q in patch:
                g[q] = best
    return g


def to_image(grid, keep=None):
    """`grid` usa -1 para vacío y -2 para tinta; `keep` marca lo dibujado píxel a píxel, que no se toca."""
    keep = np.zeros_like(grid, bool) if keep is None else keep
    grid = _tidy(grid, keep)
    out = np.zeros((SIZE, SIZE, 4), 'uint8')
    # Lo que llega al borde de la celda cede ese píxel al contorno, que nunca se corta.
    rim = np.ones_like(grid, bool)
    rim[1:-1, 1:-1] = False
    grid[rim & (grid >= 0)] = -2
    body = grid >= 0
    ink = (ring(body) & ~body) | (grid == -2)
    # La tinta que no toca color es un resto de otra capa.
    ink &= ring(body) | keep
    void = ~(body | ink)
    for patch in _patches(void, lambda a, b: True):
        edge = any(y in (0, SIZE - 1) or x in (0, SIZE - 1) for y, x in patch)
        if not edge and len(patch) <= 2:
            for q in patch:
                ink[q] = True
    out[body, :3] = SHOWN[grid[body]]
    out[body, 3] = 255
    out[ink & ~body] = INK + (255,)
    return Image.fromarray(out, 'RGBA')


def _clean(g):
    """Absorbe los píxeles sueltos: en este estilo el color va en manchas."""
    out = g.copy()
    for y in range(1, SIZE - 1):
        for x in range(1, SIZE - 1):
            if g[y, x] < 0:
                continue
            n = [g[y - 1, x], g[y + 1, x], g[y, x - 1], g[y, x + 1]]
            if g[y, x] in n:
                continue
            v = [c for c in n if c >= 0]
            best = max(set(v), key=v.count) if v else -1
            # Los detalles pequeños con mucho contraste (ojos, brillos) sí se respetan.
            if v and v.count(best) >= 3 and abs(PAL_LAB[best][0] - PAL_LAB[g[y, x]][0]) < 30:
                out[y, x] = best
    return out
