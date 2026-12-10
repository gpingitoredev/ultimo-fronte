"""
Moduli architettonici del borgo (una cella = 3 m, un piano = 3 m).

Muri:   wall, wall_window, wall_window_b, wall_door, wall_door_b,
        wall_broken_a (buco), wall_broken_b (crollato in alto), wall_broken_c (moncone),
        wall_arch (arco, per campanile e logge), corner (cantonale in pietra),
        plinth (zoccolo), cornice (cornicione)
Solai:  floor, floor_broken, stairs
Tetti:  roof_eave, roof_slope, roof_slope_broken, roof_ridge, roof_beams,
        gable_low, gable_high, roof_pyramid, chimney
"""
import math
import random

from common import geo
from .kit import KIT, C, H, T, Module, rotated_box_from_line, wall_layers

WIN = KIT['window']
DOOR = KIT['door']
RISE = KIT['roofRisePerCell']
OVER = KIT['roofOverhang']
SLAB = KIT['slabThickness']


# ------------------------------------------------------------------ muri

def wall():
    m = Module('wall', 'muri')
    wall_layers(m, 0, C, 0, H)
    return m


def _window_parts(m, shutters='open'):
    x0, x1 = (C - WIN['width']) / 2, (C + WIN['width']) / 2
    s, t = WIN['sill'], WIN['top']
    wall_layers(m, 0, x0, 0, H)
    wall_layers(m, x1, C, 0, H)
    wall_layers(m, x0, x1, 0, s)
    wall_layers(m, x0, x1, t, H)
    # davanzale e architrave in pietra
    m.box(x0 - 0.12, x1 + 0.12, -T / 2 - 0.08, -T / 2 + 0.06, s - 0.06, s, 'stone')
    m.box(x0 - 0.15, x1 + 0.15, -T / 2 - 0.02, -T / 2 + 0.01, t, t + 0.16, 'stone')
    # telaio di legno (vetri rotti: resta solo il telaio)
    fy = (-0.02, 0.02)
    m.box(x0, x0 + 0.06, *fy, s, t, 'wood')
    m.box(x1 - 0.06, x1, *fy, s, t, 'wood')
    m.box(x0, x1, *fy, t - 0.06, t, 'wood')
    m.box((x0 + x1) / 2 - 0.025, (x0 + x1) / 2 + 0.025, *fy, s, t, 'wood')
    # persiane aperte contro la facciata
    sy = (-T / 2 - 0.06, -T / 2 - 0.02)
    w = WIN['width'] / 2
    if shutters == 'open':
        m.box(x0 - w, x0 - 0.02, *sy, s, t, 'shutter')
        m.box(x1 + 0.02, x1 + w, *sy, s, t, 'shutter')
    else:
        # una persiana manca, l'altra pende storta da un cardine
        m.add(geo.box((x1 + w / 2 + 0.05, -T / 2 - 0.05, (s + t) / 2 - 0.12), (w, 0.04, t - s), 0.0, rot=(0, -14, 0)), 'shutter')
    return m


def wall_window():
    return _window_parts(Module('wall_window', 'muri'), 'open')


def wall_window_b():
    return _window_parts(Module('wall_window_b', 'muri'), 'broken')


def _door_parts(m, leaf):
    x0, x1 = (C - DOOR['width']) / 2, (C + DOOR['width']) / 2
    h = DOOR['height']
    wall_layers(m, 0, x0, 0, H)
    wall_layers(m, x1, C, 0, H)
    wall_layers(m, x0, x1, h, H)
    # stipiti e architrave in pietra, soglia
    m.box(x0 - 0.14, x0, -T / 2 - 0.03, -T / 2 + 0.02, 0, h, 'stone')
    m.box(x1, x1 + 0.14, -T / 2 - 0.03, -T / 2 + 0.02, 0, h, 'stone')
    m.box(x0 - 0.14, x1 + 0.14, -T / 2 - 0.03, -T / 2 + 0.02, h, h + 0.2, 'stone')
    m.box(x0, x1, -T / 2 - 0.15, T / 2, 0, 0.04, 'stone')
    if leaf:
        # anta socchiusa verso l'interno (solo grafica, si attraversa)
        m.add(geo.box((x0 + 0.04 + 0.55 * math.sin(math.radians(25)), 0.04 + 0.55 * math.cos(math.radians(25)), h / 2 - 0.02),
                      (0.05, 1.1, h - 0.06), 0.0, rot=(0, 0, 25)), 'wood')
    return m


def wall_door():
    return _door_parts(Module('wall_door', 'muri'), False)


def wall_door_b():
    return _door_parts(Module('wall_door_b', 'muri'), True)


def _strips(m, profile, rng, brick_cap=True):
    """
    Muro rotto fatto a strisce verticali. profile: lista di (x0, x1, [(z0, z1), ...]).
    Dove il muro è interrotto si vede il mattone.
    """
    for x0, x1, segs in profile:
        for z0, z1 in segs:
            if z1 - z0 < 0.05:
                continue
            top_broken = z1 < H - 1e-3
            bottom_broken = z0 > 1e-3
            zt = z1 - 0.1 if (top_broken and brick_cap) else z1
            zb = z0 + 0.1 if (bottom_broken and brick_cap) else z0
            wall_layers(m, x0, x1, zb, zt, collide=False)
            if top_broken and brick_cap:
                m.box(x0, x1, -T / 2 + 0.01, T / 2 - 0.01, zt, z1, 'brick')
            if bottom_broken and brick_cap:
                m.box(x0, x1, -T / 2 + 0.01, T / 2 - 0.01, z0, zb, 'brick')
    # collisioni: strisce vicine con altezze simili vengono unite
    runs = []
    for x0, x1, segs in profile:
        for z0, z1 in segs:
            if z1 - z0 < 0.05:
                continue
            if runs and abs(runs[-1][1] - x0) < 1e-6 and abs(runs[-1][2] - z0) < 0.25 and abs(runs[-1][3] - z1) < 0.25:
                r = runs[-1]
                runs[-1] = (r[0], x1, max(r[2], z0), min(r[3], z1))
            else:
                runs.append((x0, x1, z0, z1))
    for x0, x1, z0, z1 in runs:
        m.collider_aabb(x0, x1, -T / 2, T / 2, z0, z1)
    # qualche mattone caduto alla base
    for _ in range(6):
        x = rng.uniform(0.2, C - 0.2)
        m.add(geo.box((x, rng.uniform(-0.6, -0.25), 0.05), (rng.uniform(0.12, 0.25), 0.1, 0.08), 0.01,
                      rot=(0, 0, rng.uniform(0, 90))), 'brick')


def wall_broken_a():
    m = Module('wall_broken_a', 'muri')
    rng = random.Random(11)
    prof = []
    n = 10
    for i in range(n):
        x0, x1 = i * C / n, (i + 1) * C / n
        if 2 <= i <= 7:
            lo = 0.0 if i in (4, 5) else rng.uniform(0.35, 0.8)
            hi = rng.uniform(2.1, 2.6) - (0.25 if i in (4, 5) else 0)
            prof.append((x0, x1, [(0, lo), (hi, H)]))
        else:
            prof.append((x0, x1, [(0, H)]))
    _strips(m, prof, rng)
    return m


def wall_broken_b():
    m = Module('wall_broken_b', 'muri')
    rng = random.Random(22)
    prof = []
    n = 10
    for i in range(n):
        x0, x1 = i * C / n, (i + 1) * C / n
        env = 1 - math.sin(math.pi * (i + 0.5) / n)  # più alto ai bordi
        top = 1.0 + 1.7 * env + rng.uniform(-0.2, 0.25)
        prof.append((x0, x1, [(0, min(H, top))]))
    _strips(m, prof, rng)
    return m


def wall_broken_c():
    m = Module('wall_broken_c', 'muri')
    rng = random.Random(33)
    prof = []
    n = 10
    for i in range(n):
        x0, x1 = i * C / n, (i + 1) * C / n
        top = rng.uniform(0.3, 1.2) + (0.5 if i in (0, 9) else 0)
        prof.append((x0, x1, [(0, top)]))
    _strips(m, prof, rng)
    return m


def wall_arch():
    """Arco a tutto sesto (campanile, loggia)."""
    m = Module('wall_arch', 'muri')
    w, spring = 1.8, 1.5
    r = w / 2
    x0, x1 = (C - w) / 2, (C + w) / 2
    wall_layers(m, 0, x0, 0, H, 'stone', 'stone')
    wall_layers(m, x1, C, 0, H, 'stone', 'stone')
    n = 24
    for i in range(n):
        a0, a1 = x0 + i * w / n, x0 + (i + 1) * w / n
        dx = abs((a0 + a1) / 2 - C / 2)
        ztop = spring + math.sqrt(max(0.0, r * r - dx * dx))
        wall_layers(m, a0, a1, ztop, H, 'stone', 'stone', collide=False)
    m.collider_aabb(x0, x1, -T / 2, T / 2, spring + r, H)
    for side in (0, 1):
        a0, a1 = (x0, x0 + 0.35) if side == 0 else (x1 - 0.35, x1)
        m.collider_aabb(a0, a1, -T / 2, T / 2, spring + 0.45, H)
    # parapetto basso: impedisce di cadere dal campanile
    m.box(x0, x1, -T / 2, T / 2, 0, 0.9, 'stone', collide=True)
    m.box(x0 - 0.05, x1 + 0.05, -T / 2 - 0.04, T / 2 + 0.04, 0.9, 1.0, 'stone', collide=False)
    return m


def corner():
    """Cantonale in pietra: copre lo spigolo tra due muri (centrato sull'origine)."""
    m = Module('corner', 'muri')
    for k in range(6):
        big = k % 2 == 0
        a = 0.23 if big else 0.2
        m.add(geo.box((0, 0, k * 0.5 + 0.25), (2 * a, 2 * a, 0.5), 0.015), 'stone')
    m.collider_aabb(-0.2, 0.2, -0.2, 0.2, 0, H)
    return m


def plinth():
    m = Module('plinth', 'muri')
    m.box(-0.0, C, -T / 2 - 0.06, -T / 2 + 0.02, 0, 0.55, 'stone', bevel=0.01)
    return m


def cornice():
    m = Module('cornice', 'muri')
    m.box(0, C, -T / 2 - 0.1, -T / 2 + 0.02, -0.12, 0, 'stone', bevel=0.01)
    m.box(0, C, -T / 2 - 0.16, -T / 2 + 0.02, 0, 0.1, 'plaster', bevel=0.01)
    return m


# ------------------------------------------------------------------ solai e scale

def _slab(m, x0, x1, y0, y1, collide=True):
    m.box(x0, x1, y0, y1, -0.05, 0, 'wood')
    m.box(x0, x1, y0, y1, -SLAB, -0.05, 'plaster_in')
    if collide:
        m.collider_aabb(x0, x1, y0, y1, -SLAB, 0)


def floor():
    m = Module('floor', 'solai')
    _slab(m, 0, C, 0, C)
    return m


def floor_quarter():
    """Quarto di solaio 1.5 x 1.5 m: serve attorno alla tromba delle scale."""
    m = Module('floor_quarter', 'solai')
    _slab(m, 0, C / 2, 0, C / 2)
    return m


def railing():
    """Ringhiera di legno lunga 3 m, alta 1 m (bordo della tromba delle scale)."""
    m = Module('railing', 'solai')
    for k in range(5):
        x = 0.06 + k * (C - 0.12) / 4
        m.box(x - 0.04, x + 0.04, -0.04, 0.04, 0, 1.0, 'wood')
    m.box(0, C, -0.05, 0.05, 0.92, 1.0, 'wood')
    m.box(0, C, -0.03, 0.03, 0.4, 0.46, 'wood')
    m.collider_aabb(0, C, -0.05, 0.05, 0, 1.0)
    return m


def floor_broken():
    m = Module('floor_broken', 'solai')
    rng = random.Random(44)
    n = 6
    t = C / n
    for j in range(n):
        x = 0.0
        run_start = None
        for i in range(n + 1):
            keep = False
            if i < n:
                cx, cy = (i + 0.5) * t, (j + 0.5) * t
                d = math.hypot(cx - 1.7, cy - 1.5)
                keep = d > 1.0 + rng.uniform(-0.25, 0.35)
            if keep and run_start is None:
                run_start = i
            if not keep and run_start is not None:
                _slab(m, run_start * t, i * t, j * t, (j + 1) * t)
                run_start = None
    # assi spezzate che pendono nel buco
    for k in range(4):
        a = rng.uniform(0, 2 * math.pi)
        px, py = 1.7 + math.cos(a) * 1.0, 1.5 + math.sin(a) * 1.0
        m.add(geo.box((px, py, -0.25), (0.14, 0.9, 0.03), 0.0, rot=(rng.uniform(25, 45), 0, math.degrees(a) + 90)), 'wood')
    return m


def stairs():
    """Scala di legno che sale lungo +X da 0 a un piano (3 m), larga 1.2 m lungo il bordo y=0."""
    m = Module('stairs', 'solai')
    steps = KIT['stairs']['steps']
    w = KIT['stairs']['width']
    y0, y1 = T / 2, T / 2 + w
    run = C / steps
    rise = H / steps
    for i in range(steps):
        m.box(i * run - 0.02, (i + 1) * run + 0.02, y0, y1, (i + 1) * rise - 0.05, (i + 1) * rise, 'wood')
        m.box(i * run, i * run + 0.03, y0 + 0.02, y1 - 0.02, i * rise, (i + 1) * rise - 0.05, 'wood')
    # cosciali inclinati
    for y in (y0, y1 - 0.06):
        ang = math.degrees(math.atan2(H, C))
        m.add(geo.box((C / 2, y + 0.03, H / 2 - 0.12), (math.hypot(C, H) + 0.1, 0.06, 0.25), 0.0, rot=(0, -ang, 0)), 'wood')
    # collisione: una rampa liscia al posto dei gradini
    ang = math.atan2(H, C)
    length = math.hypot(C, H)
    th = 0.2
    cx = C / 2 + math.sin(ang) * th / 2
    cz = H / 2 - math.cos(ang) * th / 2
    m.collider((cx, (y0 + y1) / 2, cz), (length, w, th), (0, -math.degrees(ang), 0))
    return m


# ------------------------------------------------------------------ tetti
# Falda: la gronda è sulla linea y=0 (filo esterno del muro), sale verso +Y.

def _rafters(m, y0, y1, z0, z1, xs=(0.75, 2.25), material='wood'):
    for x in xs:
        rotated_box_from_line_beam(m, x, (y0, z0 - 0.06), (y1, z1 - 0.06), 0.12, 0.16, material)


def rotated_box_from_line_beam(m, x, p0, p1, w, h, material):
    (y0, z0), (y1, z1) = p0, p1
    ang = math.degrees(math.atan2(z1 - z0, y1 - y0))
    L = math.hypot(y1 - y0, z1 - z0)
    m.add(geo.box((x, (y0 + y1) / 2, (z0 + z1) / 2 - h / 2), (w, L, h), 0.0, rot=(ang, 0, 0)), material)


def _roof_tiles(m, y0, y1, z0, z1, collide=True):
    rotated_box_from_line(m, (y0, z0), (y1, z1), 0.09, C, 'roof', collide)
    # tavolato visibile dall'interno
    rotated_box_from_line(m, (y0, z0 - 0.09), (y1, z1 - 0.09), 0.03, C, 'wood', False)


def roof_eave():
    m = Module('roof_eave', 'tetti')
    z0 = -OVER * RISE / C
    _roof_tiles(m, -OVER - 0.05, C, z0, RISE)
    _rafters(m, -OVER, C, z0, RISE)
    # grondaia
    m.add(geo.cyl((0, -OVER - 0.12, z0 - 0.05), (C, -OVER - 0.12, z0 - 0.05), 0.06, None, 8), 'metal')
    return m


def roof_slope():
    m = Module('roof_slope', 'tetti')
    _roof_tiles(m, 0, C, 0, RISE)
    _rafters(m, 0, C, 0, RISE)
    return m


def roof_slope_broken():
    m = Module('roof_slope_broken', 'tetti')
    rng = random.Random(55)
    ang = math.atan2(RISE, C)
    L = math.hypot(C, RISE)
    n = 6
    t = C / n
    tl = L / n
    for j in range(n):          # file lungo la falda
        for i in range(n):      # colonne lungo la gronda
            cx, cy = (i + 0.5) * t, (j + 0.5) * tl
            if math.hypot(cx - 1.6, cy - 1.7) < 1.1 + rng.uniform(-0.3, 0.3):
                continue
            ya, yb = j * tl * math.cos(ang), (j + 1) * tl * math.cos(ang)
            za, zb = ya * RISE / C, yb * RISE / C
            rotated_box_from_line(m, (ya, za), (yb, zb), 0.09, t, 'roof', True, x0=i * t)
    _rafters(m, 0, C, 0, RISE)
    # listelli scoperti
    for k in range(1, 6):
        y = k * C / 6
        z = y * RISE / C - 0.1
        m.box(0, C, y - 0.03, y + 0.03, z - 0.03, z, 'wood')
    return m


def roof_ridge():
    """Colmo: fila di coppi lungo X, centrata su y=0, z=0 = quota del colmo."""
    m = Module('roof_ridge', 'tetti')
    m.add(geo.cyl((0, 0, 0.02), (C, 0, 0.02), 0.13, None, 10), 'roof', smooth=True)
    m.box(0, C, -0.07, 0.07, -0.2, -0.04, 'wood')
    return m


def roof_beams():
    """Tetto crollato: restano solo le travi annerite."""
    m = Module('roof_beams', 'tetti')
    _rafters(m, 0, C, 0, RISE, xs=(0.4, 1.5, 2.6), material='burnt')
    m.box(0, C, C - 0.08, C + 0.08, RISE - 0.22, RISE - 0.06, 'burnt')
    m.add(geo.box((1.0, 1.6, 0.25), (0.12, 2.2, 0.12), 0.0, rot=(-30, 0, 15)), 'burnt')
    return m


def _gable(m, h0, h1):
    m.add(geo.prism([(0, 0), (C, 0), (C, h1), (0, h0)], -T / 2, T / 2), 'plaster')
    m.collider_aabb(0, C / 2, -T / 2, T / 2, 0, (h0 + (h0 + h1) / 2) / 2 + 0.05)
    m.collider_aabb(C / 2, C, -T / 2, T / 2, 0, ((h0 + h1) / 2 + h1) / 2 + 0.05)


def gable_low():
    """Timpano: da x=0 (gronda, altezza 0) a x=3 (altezza 1.2)."""
    m = Module('gable_low', 'tetti')
    _gable(m, 0.0, RISE)
    return m


def gable_high():
    m = Module('gable_high', 'tetti')
    _gable(m, RISE, 2 * RISE)
    return m


def roof_pyramid():
    """Cuspide del campanile: base 6x6 m (origine nell'angolo), alta 3 m."""
    m = Module('roof_pyramid', 'tetti')
    o = 0.4
    a, b = -o, 2 * C + o
    apex = (C, C, 3.0)
    z0 = -o * 3.0 / C
    bm = geo.bmesh.new()
    v = [bm.verts.new(p) for p in ((a, a, z0), (b, a, z0), (b, b, z0), (a, b, z0))]
    top = bm.verts.new(apex)
    for i in range(4):
        bm.faces.new((v[i], v[(i + 1) % 4], top))
    bm.faces.new(list(reversed(v)))
    geo.bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.add(bm, 'roof')
    m.add(geo.cyl((C, C, 2.9), (C, C, 3.6), 0.03, 0.01, 6), 'metal')
    # collisione a gradoni (nessuno dovrebbe camminarci, ma non si attraversa)
    for z, sz, h in ((0.0, 2 * C, 0.9), (0.9, 1.3 * C, 0.9), (1.8, 0.6 * C, 0.9)):
        m.collider((C, C, z + h / 2 - 0.2), (sz, sz, h))
    return m


def chimney():
    m = Module('chimney', 'tetti')
    m.box(-0.3, 0.3, -0.3, 0.3, -0.8, 1.2, 'plaster', bevel=0.01, collide=True)
    m.box(-0.36, 0.36, -0.36, 0.36, 1.2, 1.3, 'stone', bevel=0.01)
    m.box(-0.2, 0.2, -0.2, 0.2, 1.3, 1.5, 'brick')
    m.box(-0.3, 0.3, -0.3, 0.3, 1.5, 1.56, 'stone')
    return m


ALL = [
    wall, wall_window, wall_window_b, wall_door, wall_door_b,
    wall_broken_a, wall_broken_b, wall_broken_c, wall_arch, corner, plinth, cornice,
    floor, floor_quarter, floor_broken, stairs, railing,
    roof_eave, roof_slope, roof_slope_broken, roof_ridge, roof_beams, gable_low, gable_high,
    roof_pyramid, chimney,
]
