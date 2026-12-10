"""
Oggetti del borgo (origine al centro della base, salvo dove indicato).

sandbags, sandbags_nest, crate, crate_small, barrel, truck, truck_burnt, cart,
rubble_pile, rubble_small, beam, cypress, olive, fountain, low_wall, bell
"""
import math
import random

from common import geo
from .kit import Module


def _bag(m, center, rz, rng, size=(0.52, 0.3, 0.17)):
    sx, sy, sz = size
    m.add(geo.box(center, (sx * rng.uniform(0.95, 1.05), sy, sz), 0.05, taper=(0.92, 0.9),
                  rot=(rng.uniform(-3, 3), rng.uniform(-3, 3), rz)), 'burlap')


def sandbags():
    """Muretto di sacchi lungo 2 m, alto 0.85 m (copertura da accovacciati)."""
    m = Module('sandbags', 'oggetti')
    rng = random.Random(1)
    layers = 5
    for k in range(layers):
        off = 0.26 if k % 2 else 0.0
        n = 4 if k % 2 == 0 else 3
        for i in range(n):
            x = -0.78 + off + i * 0.52
            _bag(m, (x, rng.uniform(-0.02, 0.02), 0.085 + k * 0.165), rng.uniform(-6, 6), rng)
            if k < 3:  # fila posteriore più bassa: dà spessore al muretto
                _bag(m, (x + 0.1, 0.26 + rng.uniform(-0.02, 0.02), 0.085 + k * 0.165), rng.uniform(-6, 6), rng)
    m.collider((0, 0.12, 0.42), (2.0, 0.6, 0.85))
    return m


def sandbags_nest():
    """Postazione circolare (3/4 di cerchio), raggio 1.5 m."""
    m = Module('sandbags_nest', 'oggetti')
    rng = random.Random(2)
    r = 1.5
    for k in range(4):
        n = 14
        for i in range(n):
            a = math.radians(-45 + (i + (0.5 if k % 2 else 0)) * 270 / n)
            if a > math.radians(225):
                continue
            x, y = math.cos(a) * r, math.sin(a) * r
            _bag(m, (x, y, 0.085 + k * 0.165), math.degrees(a) + 90, rng)
    for i in range(6):
        a0 = math.radians(-45 + i * 45)
        a1 = a0 + math.radians(45)
        am = (a0 + a1) / 2
        chord = 2 * r * math.sin(math.radians(22.5)) + 0.1
        m.collider((math.cos(am) * r, math.sin(am) * r, 0.34), (chord, 0.35, 0.68), (0, 0, math.degrees(am) + 90))
    return m


def crate(name='crate', s=0.8):
    m = Module(name, 'oggetti')
    m.add(geo.box((0, 0, s / 2), (s, s, s), 0.01), 'wood')
    for z in (0.06, s - 0.06):
        for y in (-s / 2, s / 2):
            m.box(-s / 2 - 0.01, s / 2 + 0.01, y - 0.015, y + 0.015, z - 0.05, z + 0.05, 'wood')
    m.collider((0, 0, s / 2), (s, s, s))
    return m


def crate_small():
    return crate('crate_small', 0.5)


def barrel():
    m = Module('barrel', 'oggetti')
    m.add(geo.cyl((0, 0, 0), (0, 0, 0.9), 0.3, 0.3, 14), 'paint', smooth=True)
    for z in (0.15, 0.45, 0.75):
        m.add(geo.cyl((0, 0, z - 0.02), (0, 0, z + 0.02), 0.31, None, 14), 'metal', smooth=True)
    m.collider((0, 0, 0.45), (0.6, 0.6, 0.9))
    return m


def _wheel(m, x, y, r=0.47, w=0.24, burnt=False):
    if not burnt:
        m.add(geo.cyl((x, y - w / 2, r), (x, y + w / 2, r), r, None, 14), 'rubber', smooth=True)
    m.add(geo.cyl((x, y - w / 2 - 0.01, r), (x, y + w / 2 + 0.01, r), r * 0.55, None, 10), 'burnt' if burnt else 'metal')


def _truck(name, burnt):
    """Camion militare generico da 3 t degli anni '40, senza insegne. Il muso è verso +X."""
    m = Module(name, 'veicoli')
    paint = 'burnt' if burnt else 'paint'
    rng = random.Random(7 if burnt else 3)
    # telaio e ruote
    m.box(-3.0, 3.0, -0.45, 0.45, 0.45, 0.65, 'metal')
    for x in (2.1, -1.2, -2.2):
        for y in (-0.92, 0.92):
            _wheel(m, x, y, burnt=burnt)
    # cofano e calandra
    m.add(geo.box((2.45, 0, 1.05), (1.2, 1.0, 0.8), 0.06, taper=(0.95, 0.92)), paint)
    m.box(3.04, 3.1, -0.4, 0.4, 0.68, 1.4, 'metal')
    for y in (-0.6, 0.6):  # fari
        m.add(geo.cyl((3.0, y, 1.35), (3.15, y, 1.35), 0.11, None, 10), 'metal')
        if not burnt:
            m.add(geo.cyl((3.15, y, 1.35), (3.17, y, 1.35), 0.09, None, 10), 'light')
    # parafanghi anteriori
    for y in (-0.92, 0.92):
        m.add(geo.box((2.2, y, 1.0), (1.3, 0.34, 0.08), 0.02, rot=(0, 8, 0)), paint)
        m.add(geo.box((2.85, y, 0.85), (0.4, 0.34, 0.06), 0.02, rot=(0, 40, 0)), paint)
    # cabina
    m.box(0.95, 1.9, -1.05, 1.05, 0.65, 1.55, paint, bevel=0.03)
    m.box(1.0, 1.85, -1.0, 1.0, 1.55, 2.35, paint, bevel=0.03)
    m.box(0.92, 1.93, -1.08, 1.08, 2.35, 2.42, paint, bevel=0.02)
    # vetri (scuri / rotti) e interni
    m.box(1.86, 1.88, -0.9, 0.9, 1.7, 2.2, 'dark' if burnt else 'glass')
    for y in (-1.01, 1.01):
        m.box(1.2, 1.7, y - 0.01, y + 0.01, 1.7, 2.2, 'dark')
    # cassone con sponde di legno
    m.box(-3.2, 0.8, -1.15, 1.15, 0.65, 0.8, 'wood' if not burnt else 'burnt')
    side = 'wood' if not burnt else 'burnt'
    m.box(-3.2, 0.8, -1.15, -1.07, 0.8, 1.45, side)
    m.box(-3.2, 0.8, 1.07, 1.15, 0.8, 1.45, side)
    m.box(0.72, 0.8, -1.15, 1.15, 0.8, 1.45, side)
    m.box(-3.2, -3.12, -1.15, 1.15, 0.8, 1.45, side)
    if not burnt:
        # telone strappato sugli archi
        for x in (-2.9, -1.6, -0.3):  # archi del telone (a U rovesciata)
            for y in (-1.1, 1.1):
                m.box(x - 0.025, x + 0.025, y - 0.025, y + 0.025, 1.45, 2.45, 'metal')
            m.box(x - 0.025, x + 0.025, -1.1, 1.1, 2.42, 2.46, 'metal')
        m.add(geo.box((-0.95, 0, 2.48), (2.6, 2.2, 0.05), 0.02), 'canvas')
        m.add(geo.box((-0.95, 1.12, 1.95), (2.6, 0.04, 1.0), 0.0, rot=(-6, 0, 0)), 'canvas')
        m.add(geo.box((-2.7, -1.14, 2.0), (1.2, 0.04, 0.9), 0.0, rot=(4, 0, 0)), 'canvas')
    else:
        for _ in range(5):
            m.add(geo.box((rng.uniform(-2.8, 0.4), rng.uniform(-0.8, 0.8), 0.9), (rng.uniform(0.3, 0.9), 0.12, 0.06), 0.0,
                          rot=(0, 0, rng.uniform(0, 180))), 'burnt')
    # collisioni: muso+cabina, pianale, sponde
    m.collider_aabb(0.9, 3.1, -1.1, 1.1, 0.0, 1.5)
    m.collider_aabb(0.95, 1.95, -1.08, 1.08, 1.5, 2.42)
    m.collider_aabb(-3.2, 0.8, -1.15, 1.15, 0.0, 0.8)
    m.collider_aabb(-3.2, 0.8, -1.15, -1.07, 0.8, 1.45)
    m.collider_aabb(-3.2, 0.8, 1.07, 1.15, 0.8, 1.45)
    m.collider_aabb(0.72, 0.8, -1.15, 1.15, 0.8, 1.45)
    return m


def truck():
    return _truck('truck', False)


def truck_burnt():
    return _truck('truck_burnt', True)


def cart():
    m = Module('cart', 'oggetti')
    m.box(-1.1, 1.1, -0.6, 0.6, 0.55, 0.62, 'wood')
    for y in (-0.62, 0.62):
        m.box(-1.1, 1.1, y - 0.03, y + 0.03, 0.62, 0.95, 'wood')
        m.add(geo.cyl((0, y * 1.08, 0.5), (0, y * 1.2, 0.5), 0.5, None, 12), 'wood')
    for y in (-0.25, 0.25):
        m.add(geo.box((1.9, y, 0.4), (1.6, 0.07, 0.07), 0.0, rot=(0, 18, 0)), 'wood')
    m.collider_aabb(-1.1, 1.1, -0.7, 0.7, 0, 0.95)
    return m


def _mound(m, radius, height, rng, chunks):
    # cumulo: semisfera deformata + pezzi di muro e mattoni
    bm = geo.bmesh.new()
    geo.bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=6, radius=1.0)
    for v in bm.verts:
        v.co.z = max(v.co.z, -0.05)
        k = 1 + rng.uniform(-0.15, 0.15)
        v.co.x *= radius * k
        v.co.y *= radius * k * 0.85
        v.co.z *= height * k
    m.add(bm, 'rubble')
    for _ in range(chunks):
        a = rng.uniform(0, 2 * math.pi)
        d = rng.uniform(0, radius * 0.9)
        x, y = math.cos(a) * d, math.sin(a) * d * 0.85
        z = height * max(0.0, 1 - (d / radius) ** 2) ** 0.5
        s = rng.uniform(0.15, 0.5)
        mat = rng.choice(['stone', 'plaster', 'brick', 'brick', 'plaster_in'])
        m.add(geo.box((x, y, z), (s, s * rng.uniform(0.5, 1), s * rng.uniform(0.3, 0.7)), 0.01,
                      rot=(rng.uniform(-40, 40), rng.uniform(-40, 40), rng.uniform(0, 180))), mat)


def rubble_pile():
    m = Module('rubble_pile', 'macerie')
    rng = random.Random(9)
    _mound(m, 1.8, 0.9, rng, 30)
    for _ in range(3):
        m.add(geo.box((rng.uniform(-0.8, 0.8), rng.uniform(-0.5, 0.5), 0.7), (0.15, 2.2, 0.15), 0.0,
                      rot=(rng.uniform(15, 35), 0, rng.uniform(0, 180))), 'burnt')
    # collisione a gradoni (si sale col salto automatico dei gradini)
    m.collider((0, 0, 0.2), (3.2, 2.6, 0.4))
    m.collider((0, 0, 0.45), (2.2, 1.8, 0.5))
    m.collider((0, 0, 0.7), (1.2, 1.0, 0.4))
    return m


def rubble_small():
    m = Module('rubble_small', 'macerie')
    rng = random.Random(10)
    _mound(m, 0.9, 0.35, rng, 12)
    m.collider((0, 0, 0.12), (1.4, 1.2, 0.24))
    return m


def beam():
    m = Module('beam', 'macerie')
    m.add(geo.box((0, 0, 0.1), (3.6, 0.2, 0.2), 0.01), 'burnt')
    return m


def cypress():
    m = Module('cypress', 'vegetazione')
    rng = random.Random(12)
    m.add(geo.cyl((0, 0, 0), (0, 0, 1.0), 0.16, 0.12, 7), 'wood')
    h = 1.0
    for k, (r, dh) in enumerate(((0.95, 2.4), (0.85, 2.2), (0.65, 2.0), (0.4, 1.6))):
        z0 = h - 0.4
        m.add(geo.cyl((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), z0), (0, 0, z0 + dh), r, r * 0.55 if k < 3 else 0.02, 9), 'foliage', smooth=True)
        h = z0 + dh
    m.collider((0, 0, 1.5), (0.5, 0.5, 3.0))
    return m


def olive():
    m = Module('olive', 'vegetazione')
    rng = random.Random(13)
    pts = [(0, 0, 0), (0.15, 0.05, 0.9), (-0.05, 0.2, 1.7)]
    for a, b in zip(pts, pts[1:]):
        m.add(geo.cyl(a, b, 0.2, 0.16, 7), 'wood')
    for _ in range(7):
        c = (rng.uniform(-1.1, 1.1), rng.uniform(-1.1, 1.1), rng.uniform(2.0, 2.9))
        r = rng.uniform(0.7, 1.05)
        m.add(geo.sphere(c, (r, r, r * 0.7), 8, 5), 'olive_leaf')
    m.collider((0, 0, 1.0), (0.5, 0.5, 2.0))
    return m


def fountain():
    m = Module('fountain', 'oggetti')
    r = 1.7
    for i in range(8):
        a = math.radians(i * 45 + 22.5)
        L = 2 * r * math.tan(math.radians(22.5)) + 0.12
        c = (math.cos(a) * r, math.sin(a) * r, 0.35)
        m.add(geo.box(c, (0.3, L, 0.7), 0.02, rot=(0, 0, i * 45 + 22.5)), 'stone')
        m.collider(c, (0.3, L, 0.7), (0, 0, i * 45 + 22.5))
    m.add(geo.cyl((0, 0, 0), (0, 0, 0.12), r, None, 8), 'stone')
    m.add(geo.cyl((0, 0, 0), (0, 0, 1.4), 0.22, 0.18, 8), 'stone')
    m.add(geo.cyl((0, 0, 1.3), (0, 0, 1.5), 0.25, 0.7, 10), 'stone', smooth=True)
    m.add(geo.cyl((0, 0, 1.5), (0, 0, 1.85), 0.12, 0.08, 8), 'stone')
    m.collider((0, 0, 0.75), (0.5, 0.5, 1.5))
    return m


def low_wall():
    m = Module('low_wall', 'oggetti')
    m.box(0, 3.0, -0.22, 0.22, 0, 1.0, 'stone', bevel=0.01, collide=True)
    m.box(-0.02, 3.02, -0.26, 0.26, 1.0, 1.08, 'stone', bevel=0.01)
    return m


def bell():
    m = Module('bell', 'oggetti')

    def prof(_t):
        return [(0.0, 0.62), (0.12, 0.6), (0.2, 0.5), (0.24, 0.3), (0.3, 0.1), (0.38, 0.0)]
    m.add(geo.revolve(prof, 16, 0.03, (0, 0, 0)), 'bronze', smooth=True)
    m.box(-0.9, 0.9, -0.08, 0.08, 0.62, 0.78, 'wood')
    return m


ALL = [
    sandbags, sandbags_nest, crate, crate_small, barrel, truck, truck_burnt, cart,
    rubble_pile, rubble_small, beam, cypress, olive, fountain, low_wall, bell,
]
