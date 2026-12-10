"""
Texture procedurali ripetibili (senza cuciture) per il borgo, generate con numpy.
Ogni texture è un PNG 512x512; i colori sono pensati in sRGB.

Scale previste (metri coperti da una ripetizione, usate dalle UV):
  intonaco 4 m, pietra 2 m, mattoni 1 m, coppi 2 m, legno 2 m,
  ciottolato 2 m, terra 4 m, sacchi 1 m, vernice 2 m, macerie 2 m
"""
import struct
import zlib
from pathlib import Path

import numpy as np

N = 512


# ------------------------------------------------------------------ PNG senza dipendenze

def save_png(path, rgb):
    """rgb: array (h, w, 3) float 0..1, riga 0 = in basso (come le UV)."""
    a = (np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1]
    h, w = a.shape[:2]
    raw = b''.join(b'\x00' + a[y].tobytes() for y in range(h))

    def chunk(tag, data):
        c = struct.pack('>I', len(data)) + tag + data
        return c + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
    png += chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')
    Path(path).write_bytes(png)


# ------------------------------------------------------------------ rumore ripetibile

def value_noise(cells, rng, n=N):
    g = rng.random((cells, cells))
    x = np.arange(n) * cells / n
    i0 = np.floor(x).astype(int)
    f = x - i0
    f = f * f * (3 - 2 * f)
    i1 = (i0 + 1) % cells
    a = g[np.ix_(i0, i0)]
    b = g[np.ix_(i0, i1)]
    c = g[np.ix_(i1, i0)]
    d = g[np.ix_(i1, i1)]
    fy, fx = f[:, None], f[None, :]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(cells, octaves, rng, n=N, gain=0.5):
    out = np.zeros((n, n))
    amp, total = 1.0, 0.0
    for o in range(octaves):
        c = cells * 2 ** o
        if c > n:
            break
        out += value_noise(c, rng, n) * amp
        total += amp
        amp *= gain
    return out / total


def voronoi(points, n=N):
    """Celle di Voronoi ripetibili: (indice cella, distanza dal bordo approssimata)."""
    ys, xs = np.mgrid[0:n, 0:n] / n
    best = np.full((n, n), 9.0)
    second = np.full((n, n), 9.0)
    idx = np.zeros((n, n), dtype=int)
    for k, (px, py) in enumerate(points):
        dx = np.abs(xs - px)
        dx = np.minimum(dx, 1 - dx)
        dy = np.abs(ys - py)
        dy = np.minimum(dy, 1 - dy)
        d = np.sqrt(dx * dx + dy * dy)
        closer = d < best
        second = np.where(closer, best, np.minimum(second, d))
        idx = np.where(closer, k, idx)
        best = np.where(closer, d, best)
    return idx, second - best


def normal_from_height(h, strength):
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * strength
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * strength
    nz = np.ones_like(h)
    l = np.sqrt(dx * dx + dy * dy + nz * nz)
    return np.stack([0.5 - 0.5 * dx / l, 0.5 - 0.5 * dy / l, 0.5 + 0.5 * nz / l], axis=-1)


def rgb(hexc):
    h = hexc.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def tint(base, var, *colors):
    """Colore = base * variazione (array 2D) → (h, w, 3)."""
    c = rgb(base)
    return c[None, None, :] * var[:, :, None]


# ------------------------------------------------------------------ singole texture

def bricks_pattern(rows, cols, rng, mortar=0.06, n=N):
    """Muratura a corsi sfalsati. Ritorna (altezza, id mattone)."""
    ys, xs = np.mgrid[0:n, 0:n] / n
    r = np.floor(ys * rows).astype(int)
    xo = xs * cols + (r % 2) * 0.5
    c = np.floor(xo).astype(int) % cols
    fy = ys * rows - np.floor(ys * rows)
    fx = xo - np.floor(xo)
    edge = np.minimum(np.minimum(fx, 1 - fx) * (rows / cols), np.minimum(fy, 1 - fy))
    h = np.clip(edge / mortar, 0, 1)
    return h, r * cols + c


def tex_plaster(rng):
    base = 0.86 + 0.1 * fbm(4, 6, rng) - 0.08 * fbm(2, 3, rng) ** 2
    speck = (rng.random((N, N)) > 0.985) * -0.08
    col = tint('#f2ead8', base + speck)
    # zone scrostate che mostrano i mattoni sotto
    peel = 0.65 * fbm(2, 5, rng) + 0.35 * fbm(6, 3, rng)
    mask = np.clip((peel - 0.66) * 12, 0, 1)
    bh, bid = bricks_pattern(32, 16, rng)
    bvar = 0.85 + 0.25 * rng.random(bid.max() + 1)[bid]
    brick = tint('#9a5a40', bvar * (0.55 + 0.45 * bh))
    col = col * (1 - mask[..., None]) + brick * mask[..., None]
    height = 0.6 * fbm(16, 4, rng) + (1 - mask) * 0.4
    return col, normal_from_height(height, 1.5)


def tex_plaster_in(rng):
    base = 0.9 + 0.07 * fbm(3, 5, rng)
    return tint('#efe9dc', base), None


def tex_stone(rng):
    # conci irregolari: corsi di altezza variabile, giunti sfalsati
    ys, xs = np.mgrid[0:N, 0:N] / N
    row_h = np.array([0.11, 0.14, 0.12, 0.16, 0.1, 0.13, 0.12, 0.12])
    row_h = row_h / row_h.sum()
    edges = np.concatenate([[0], np.cumsum(row_h)])
    r = np.searchsorted(edges, ys, side='right') - 1
    r = np.clip(r, 0, len(row_h) - 1)
    fy = (ys - edges[r]) / row_h[r]
    widths = 3 + (np.arange(len(row_h)) % 3)
    offs = rng.random(len(row_h))
    xo = xs * widths[r] + offs[r]
    fx = xo - np.floor(xo)
    bid = r * 10 + (np.floor(xo).astype(int) % widths[r])
    edge = np.minimum(np.minimum(fx, 1 - fx) / widths[r] * 8, np.minimum(fy, 1 - fy) * row_h[r] * 8)
    h = np.clip(edge / 0.07, 0, 1) ** 0.6
    var = 0.8 + 0.3 * rng.random(bid.max() + 1)[bid]
    n = fbm(8, 5, rng)
    col = tint('#b9a98d', var * (0.75 + 0.35 * n))
    mortar = tint('#8c8170', 0.9 + 0.1 * n)
    col = col * h[..., None] + mortar * (1 - h[..., None])
    return col, normal_from_height(h * 0.8 + n * 0.3, 3.0)


def tex_brick(rng):
    h, bid = bricks_pattern(8, 4, rng, 0.08)
    var = 0.8 + 0.3 * rng.random(bid.max() + 1)[bid]
    n = fbm(8, 4, rng)
    col = tint('#a0583c', var * (0.8 + 0.3 * n))
    mortar = tint('#bdb3a0', 0.95 + 0.05 * n)
    col = col * h[..., None] + mortar * (1 - h[..., None])
    return col, normal_from_height(h, 3.0)


def tex_roof(rng):
    # coppi: colonne di tegole curve, file sovrapposte
    ys, xs = np.mgrid[0:N, 0:N] / N
    cols, rows = 8, 6
    cx = xs * cols
    col_i = np.floor(cx).astype(int)
    fx = cx - col_i
    shift = (col_i % 2) * 0.5
    ry = ys * rows + shift
    row_i = np.floor(ry).astype(int)
    fy = ry - row_i
    profile = np.sin(fx * np.pi)                    # curvatura del coppo
    overlap = np.clip(fy * 1.6, 0, 1)                # bordo inferiore in rilievo
    h = profile * (0.6 + 0.4 * overlap)
    tid = (row_i % rows) * cols + col_i % cols
    var = 0.78 + 0.35 * rng.random(tid.max() + 1)[tid]
    n = fbm(6, 5, rng)
    base = np.array([0.6, 0.36, 0.25])
    brown = np.array([0.46, 0.33, 0.25])
    k = rng.random(tid.max() + 1)[tid][..., None]
    c = base * (1 - k * 0.6) + brown * k * 0.6
    col = c * (var * (0.65 + 0.45 * h) * (0.85 + 0.25 * n))[..., None]
    # licheni chiari
    lichen = np.clip((fbm(10, 4, rng) - 0.68) * 8, 0, 1)
    col = col * (1 - lichen[..., None] * 0.6) + rgb('#b7b08a') * lichen[..., None] * 0.6
    return col, normal_from_height(h, 4.0)


def tex_wood(rng):
    ys, xs = np.mgrid[0:N, 0:N] / N
    planks = 8
    p = np.floor(ys * planks).astype(int)
    fy = ys * planks - p
    grain = fbm(4, 5, rng)
    streak = np.sin((ys * planks * 0.0 + xs * 2 + grain * 0.7 + p * 0.37) * np.pi * 9) * 0.5 + 0.5
    streak = 0.6 * streak + 0.4 * fbm(64, 2, rng)
    var = 0.75 + 0.35 * rng.random(planks)[p]
    seam = np.clip(np.minimum(fy, 1 - fy) / 0.06, 0, 1)
    col = tint('#8a6440', var * (0.8 + 0.2 * streak) * (0.5 + 0.5 * seam))
    return col, normal_from_height(seam * 0.8 + streak * 0.15, 2.5)


def tex_shutter(rng):
    # persiane verniciate di verde, assi verticali, vernice scrostata
    ys, xs = np.mgrid[0:N, 0:N] / N
    boards = 10
    b = np.floor(xs * boards).astype(int)
    fx = xs * boards - b
    seam = np.clip(np.minimum(fx, 1 - fx) / 0.08, 0, 1)
    louver = (np.sin(ys * np.pi * 48) * 0.5 + 0.5) ** 2
    n = fbm(6, 5, rng)
    paint = tint('#4f6146', (0.8 + 0.3 * n) * (0.75 + 0.25 * louver) * (0.6 + 0.4 * seam))
    peel = np.clip((fbm(8, 5, rng) - 0.6) * 8, 0, 1)[..., None]
    wood = tint('#7a5a3c', 0.8 + 0.3 * n)
    col = paint * (1 - peel) + wood * peel
    return col, normal_from_height(louver * 0.5 + seam * 0.5, 2.0)


def tex_cobble(rng):
    pts = rng.random((70, 2))
    idx, edge = voronoi(pts)
    h = np.clip(edge * 22, 0, 1) ** 0.5
    var = 0.75 + 0.35 * rng.random(70)[idx]
    n = fbm(8, 4, rng)
    stone = tint('#a49a88', var * (0.8 + 0.3 * n))
    gap = tint('#5e5444', 0.9 + 0.2 * n)
    col = stone * h[..., None] + gap * (1 - h[..., None])
    return col, normal_from_height(h, 3.0)


def tex_dirt(rng):
    n = fbm(4, 7, rng)
    g = fbm(6, 5, rng)
    dirt = tint('#8f7656', 0.8 + 0.3 * n)
    grass = tint('#8a8a4c', 0.75 + 0.35 * fbm(16, 4, rng))
    m = np.clip((g - 0.5) * 5, 0, 1)[..., None]
    col = dirt * (1 - m) + grass * m
    return col, normal_from_height(n, 1.5)


def tex_burlap(rng):
    ys, xs = np.mgrid[0:N, 0:N] / N
    weave = (np.sin(xs * np.pi * 160) * np.sin(ys * np.pi * 160)) * 0.5 + 0.5
    n = fbm(4, 5, rng)
    col = tint('#a8956a', (0.8 + 0.2 * weave) * (0.8 + 0.3 * n))
    return col, normal_from_height(weave * 0.5, 1.0)


def tex_paint(rng):
    n = fbm(4, 6, rng)
    col = tint('#59573f', 0.85 + 0.25 * n)
    rust = np.clip((fbm(8, 5, rng) - 0.64) * 7, 0, 1)[..., None]
    scratch = (fbm(32, 3, rng) > 0.8)[..., None] * 0.1
    col = col * (1 - rust) + tint('#6e4127', 0.8 + 0.3 * n) * rust + scratch
    return col, None


def tex_burnt(rng):
    n = fbm(4, 6, rng)
    rust = np.clip((fbm(6, 5, rng) - 0.4) * 3, 0, 1)[..., None]
    col = tint('#2b2622', 0.8 + 0.3 * n) * (1 - rust) + tint('#7a4426', 0.7 + 0.4 * n) * rust
    return col, normal_from_height(n, 2.0)


def tex_rubble(rng):
    pts = rng.random((90, 2))
    idx, edge = voronoi(pts)
    palette = np.array([rgb('#b8ad98'), rgb('#a09179'), rgb('#86604c'), rgb('#7d766a'), rgb('#a8987a')])
    c = palette[rng.integers(0, len(palette), 90)][idx]
    n = fbm(8, 4, rng)
    h = np.clip(edge * 25, 0, 1)
    dust = rgb('#a39580')
    col = (c * 0.55 + dust * 0.45) * (0.55 + 0.45 * h)[..., None] * (0.8 + 0.3 * n)[..., None]
    return col, normal_from_height(h * 0.6 + n * 0.4, 3.0)


def tex_granite(rng):
    # muratura normanna: pietre grigie irregolari, giunti chiari
    pts = rng.random((55, 2)) * np.array([1.0, 1.0])
    idx, edge = voronoi(pts)
    h = np.clip(edge * 26, 0, 1) ** 0.5
    palette = np.array([rgb('#a8a296'), rgb('#948e82'), rgb('#b8b1a2'), rgb('#8c867c'), rgb('#a39a88')])
    c = palette[rng.integers(0, len(palette), 55)][idx]
    n = fbm(8, 5, rng)
    col = c * (0.8 + 0.3 * n)[..., None]
    mortar = tint('#c9c2b0', 0.9 + 0.1 * n)
    col = col * h[..., None] + mortar * (1 - h[..., None])
    return col, normal_from_height(h * 0.8 + n * 0.2, 3.0)


def tex_slate(rng):
    # ardesia: lastre rettangolari sfalsate, grigio-blu
    ys, xs = np.mgrid[0:N, 0:N] / N
    rows, cols = 10, 6
    r = np.floor(ys * rows).astype(int)
    xo = xs * cols + (r % 2) * 0.5
    cidx = np.floor(xo).astype(int) % cols
    fy = ys * rows - r
    fx = xo - np.floor(xo)
    tid = r * cols + cidx
    var = 0.8 + 0.3 * rng.random(tid.max() + 1)[tid]
    n = fbm(6, 5, rng)
    edge = np.clip(np.minimum(fx, 1 - fx) / 0.05, 0, 1) * np.clip((1 - fy) / 0.12, 0, 1)
    h = fy * 0.6 + 0.4 * edge
    col = tint('#5b6068', var * (0.7 + 0.3 * h) * (0.85 + 0.25 * n))
    lichen = np.clip((fbm(10, 4, rng) - 0.7) * 8, 0, 1)[..., None]
    col = col * (1 - lichen * 0.5) + rgb('#a7a68a') * lichen * 0.5
    return col, normal_from_height(h, 3.0)


def tex_concrete(rng):
    n = fbm(6, 6, rng)
    stains = np.clip((fbm(3, 4, rng) - 0.5) * 2, 0, 1)
    ys, xs = np.mgrid[0:N, 0:N] / N
    boards = (np.abs(np.sin(ys * np.pi * 8)) < 0.04) * -0.06  # segni delle casseforme
    col = tint('#a9a59a', 0.82 + 0.2 * n - 0.15 * stains + boards)
    return col, normal_from_height(n * 0.6 + boards * 2, 2.0)


def tex_sand(rng):
    n = fbm(5, 7, rng)
    ripples = np.sin((np.mgrid[0:N, 0:N][0] / N * 18 + fbm(3, 3, rng) * 4) * np.pi) * 0.5 + 0.5
    col = tint('#d2bf95', 0.85 + 0.15 * n + 0.05 * ripples)
    return col, normal_from_height(ripples * 0.4 + n * 0.3, 2.0)


def tex_water(rng):
    n = fbm(4, 6, rng)
    return tint('#3d5a63', 0.9 + 0.2 * n), normal_from_height(n, 4.0)


def tex_foliage(rng):
    n = fbm(8, 5, rng)
    col = tint('#3c4728', 0.65 + 0.5 * n)
    return col, normal_from_height(n, 2.0)


TEXTURES = {
    'plaster': tex_plaster,
    'plaster_in': tex_plaster_in,
    'stone': tex_stone,
    'brick': tex_brick,
    'roof': tex_roof,
    'wood': tex_wood,
    'shutter': tex_shutter,
    'cobble': tex_cobble,
    'dirt': tex_dirt,
    'burlap': tex_burlap,
    'paint': tex_paint,
    'burnt': tex_burnt,
    'rubble': tex_rubble,
    'foliage': tex_foliage,
    'granite': tex_granite,
    'slate': tex_slate,
    'concrete': tex_concrete,
    'sand': tex_sand,
    'water': tex_water,
}


def generate_all(out_dir, seed=1944):
    """Scrive <nome>.png e (se c'è) <nome>_n.png. Ritorna {nome: (colore, normal o None)}."""
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    result = {}
    for i, (name, fn) in enumerate(TEXTURES.items()):
        rng = np.random.default_rng(seed + i * 101)
        col, nrm = fn(rng)
        cp = out_dir / f'{name}.png'
        save_png(cp, col)
        npth = None
        if nrm is not None:
            npth = out_dir / f'{name}_n.png'
            save_png(npth, nrm)
        result[name] = (cp, npth)
        print(f'[texture] {name}')
    return result
