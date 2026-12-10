"""
Oggetti della mappa Normandia 1944 (nessuna insegna né simbolo).

hedgehog (ostacolo anticarro), stake (palo con mina), bunker (casamatta, si entra dal retro),
seawall (muro di cemento), barbed_wire (filo spinato), landing_craft (mezzo da sbarco affondato),
tank_wreck (carro armato distrutto), hedge (siepe di bocage su terrapieno), apple_tree,
spire (guglia del campanile), crater (cratere), roadblock (dente di drago), pole (palo telegrafico)

Assi come gli altri moduli: -Y = "fronte" (verso il mare per le difese), Z in alto.
"""
import math
import random

from common import geo
from .kit import Module


def hedgehog():
    """Riccio cecoslovacco: tre travi a L perpendicolari, appoggiato su tre punte."""
    from mathutils import Vector
    m = Module('hedgehog', 'difese')
    q = Vector((1, 1, 1)).normalized().rotation_difference(Vector((0, 0, 1)))
    rot = tuple(math.degrees(a) for a in q.to_euler('XYZ'))
    c = (0, 0, 0.78)
    for size, flange in (((1.9, 0.12, 0.12), (1.9, 0.03, 0.3)), ((0.12, 1.9, 0.12), (0.3, 1.9, 0.03)), ((0.12, 0.12, 1.9), (0.03, 0.3, 1.9))):
        m.add(geo.box(c, size, 0.0, rot=rot), 'burnt')
        m.add(geo.box(c, flange, 0.0, rot=rot), 'burnt')
    m.collider((0, 0, 0.6), (1.2, 1.2, 1.2))
    return m


def stake():
    m = Module('stake', 'difese')
    m.add(geo.cyl((0, 0.6, 0), (0, -0.9, 2.2), 0.12, 0.1, 7), 'wood')
    m.add(geo.cyl((0, -0.95, 2.25), (0, -1.05, 2.32), 0.13, 0.13, 10), 'metal')
    m.collider((0, -0.15, 1.1), (0.3, 0.6, 2.2), (34, 0, 0))
    return m


def bunker():
    """Casamatta 7 x 6 m, feritoia verso il mare (-Y), ingresso dal retro (+Y)."""
    m = Module('bunker', 'difese')
    W, D, H, t = 7.0, 6.0, 2.8, 0.7
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    # fondazione e tetto
    m.box(x0 - 0.3, x1 + 0.3, y0 - 0.3, y1 + 0.3, -0.4, 0.05, 'concrete', collide=True)
    m.box(x0 - 0.25, x1 + 0.25, y0 - 0.45, y1 + 0.25, H, H + 0.75, 'concrete', bevel=0.05, collide=True)
    # fronte con feritoia larga (1.1 .. 1.55 m)
    sz0, sz1 = 1.1, 1.55
    m.box(x0, x1, y0, y0 + t, 0.05, sz0, 'concrete', collide=True)
    m.box(x0, x1, y0, y0 + t, sz1, H, 'concrete', collide=True)
    m.box(x0, -1.5, y0, y0 + t, sz0, sz1, 'concrete', collide=True)
    m.box(1.5, x1, y0, y0 + t, sz0, sz1, 'concrete', collide=True)
    # lati
    m.box(x0, x0 + t, y0, y1, 0.05, H, 'concrete', collide=True)
    m.box(x1 - t, x1, y0, y1, 0.05, H, 'concrete', collide=True)
    # retro con porta (larga 1.2 m)
    m.box(x0, -0.6, y1 - t, y1, 0.05, H, 'concrete', collide=True)
    m.box(0.6, x1, y1 - t, y1, 0.05, H, 'concrete', collide=True)
    m.box(-0.6, 0.6, y1 - t, y1, 2.1, H, 'concrete', collide=True)
    # terrapieno di sabbia ai lati (lo mimetizza nella duna)
    for s in (-1, 1):
        m.add(geo.box((s * (W / 2 + 1.0), 0.3, 0.6), (2.2, D + 1.0, 1.6), 0.0, taper=(0.35, 0.8)), 'sand')
    # mitragliatrice (sagoma semplice) dietro la feritoia
    m.add(geo.box((0, y0 + t + 0.5, 1.0), (0.12, 0.6, 0.15), 0.01), 'metal')
    m.add(geo.cyl((0, y0 + t + 0.2, 1.05), (0, y0 - 0.05, 1.05), 0.02, None, 6), 'metal')
    return m


def seawall():
    """Muro di cemento lungo la spiaggia: 4 m, alto 2.2 m, con il bordo ricurvo verso il mare."""
    m = Module('seawall', 'difese')
    m.box(0, 4.0, -0.4, 0.4, -0.5, 2.0, 'concrete', collide=True)
    m.add(geo.box((2.0, -0.45, 2.1), (4.0, 0.5, 0.3), 0.04, rot=(-20, 0, 0)), 'concrete')
    m.collider((2.0, -0.2, 2.1), (4.0, 0.9, 0.3))
    return m


def barbed_wire():
    """Filo spinato su cavalletti, tratto da 4 m (si salta, ma con fatica)."""
    m = Module('barbed_wire', 'difese')
    for x in (0.2, 2.0, 3.8):
        m.add(geo.box((x, 0, 0.5), (0.06, 0.06, 1.3), 0.0, rot=(30, 0, 0)), 'wood')
        m.add(geo.box((x, 0, 0.5), (0.06, 0.06, 1.3), 0.0, rot=(-30, 0, 0)), 'wood')
    # spire del filo: tanti anelli sottili
    for i in range(16):
        x = 0.1 + i * 0.25
        m.add(geo.torus((x, 0, 0.5), 0.38, 0.008, rot=(0, 90 + (i % 3) * 8, 0), seg_major=10, seg_minor=3), 'metal')
    m.box(0, 4.0, -0.005, 0.005, 0.95, 0.96, 'metal')
    m.collider((2.0, 0, 0.5), (4.0, 0.7, 1.0))
    return m


def landing_craft():
    """Mezzo da sbarco (scafo di legno e lamiera) arenato, rampa abbassata verso terra (-Y)."""
    m = Module('landing_craft', 'veicoli')
    L, W = 10.5, 3.2
    hy0, hy1 = -L / 2 + 1.2, L / 2
    m.box(-W / 2, W / 2, hy0, hy1, 0.0, 0.25, 'wood', collide=True)          # fondo
    for s in (-1, 1):                                                       # fiancate
        m.box(s * W / 2 - 0.08, s * W / 2 + 0.08, hy0, hy1, 0.0, 1.9, 'paint', collide=True)
    m.box(-W / 2, W / 2, hy1 - 0.15, hy1, 0.0, 2.3, 'paint', collide=True)  # poppa
    m.box(-1.0, 1.0, hy1 - 1.4, hy1 - 0.15, 1.9, 2.8, 'paint')              # cabina del pilota
    # rampa abbassata
    m.add(geo.box((0, hy0 - 1.0, 0.08), (W - 0.3, 2.2, 0.1), 0.0, rot=(-6, 0, 0)), 'paint')
    m.collider((0, hy0 - 1.0, 0.08), (W - 0.3, 2.2, 0.2), (-6, 0, 0))
    return m


def tank_wreck():
    """Carro armato medio generico, bruciato (nessuna insegna)."""
    m = Module('tank_wreck', 'veicoli')
    m.add(geo.box((0, -0.1, 1.1), (2.4, 5.4, 0.9), 0.05, taper=(0.9, 0.85)), 'burnt')
    m.add(geo.box((0, -2.65, 0.95), (2.3, 0.9, 0.6), 0.03, rot=(-35, 0, 0)), 'burnt')
    for s in (-1, 1):
        m.box(s * 1.45 - 0.35, s * 1.45 + 0.35, -2.9, 2.6, 0.15, 1.0, 'metal')
        for k in range(6):
            y = -2.3 + k * 0.92
            m.add(geo.cyl((s * 1.85, y, 0.45), (s * 1.0, y, 0.45), 0.32, None, 10), 'burnt')
    m.add(geo.box((0, 0.3, 1.9), (1.7, 2.1, 0.75), 0.15, taper=(0.85, 0.85)), 'burnt')
    m.add(geo.cyl((0, -0.7, 1.95), (0, -3.9, 2.05), 0.07, 0.06, 8), 'burnt')
    m.collider((0, -0.1, 0.9), (3.3, 5.6, 1.6))
    m.collider((0, 0.3, 1.95), (1.7, 2.1, 0.8))
    return m


def hedge():
    """Siepe di bocage: terrapieno di terra con arbusti fitti, tratto da 4 m. Non si attraversa."""
    m = Module('hedge', 'vegetazione')
    rng = random.Random(77)
    m.add(geo.box((2.0, 0, 0.5), (4.1, 1.8, 1.0), 0.0, taper=(1.0, 0.55)), 'dirt')
    for i in range(7):
        x = 0.2 + i * 0.6 + rng.uniform(-0.1, 0.1)
        r = rng.uniform(0.55, 0.8)
        m.add(geo.sphere((x, rng.uniform(-0.15, 0.15), 1.25 + rng.uniform(0, 0.5)), (r, r * 0.8, r), 7, 5), 'foliage', smooth=True)
    m.collider((2.0, 0, 1.2), (4.0, 1.5, 2.4))
    return m


def apple_tree():
    m = Module('apple_tree', 'vegetazione')
    rng = random.Random(15)
    m.add(geo.cyl((0, 0, 0), (0.1, 0.05, 1.5), 0.16, 0.12, 7), 'wood')
    for _ in range(5):
        c = (rng.uniform(-0.8, 0.8), rng.uniform(-0.8, 0.8), rng.uniform(1.9, 2.6))
        r = rng.uniform(0.75, 1.0)
        m.add(geo.sphere(c, (r, r, r * 0.8), 8, 5), 'foliage', smooth=True)
    m.collider((0, 0, 0.8), (0.45, 0.45, 1.6))
    return m


def spire():
    """Guglia ottagonale del campanile: base 6 x 6 m (origine nell'angolo, come la cuspide), alta 9 m."""
    m = Module('spire', 'tetti')
    bm = geo.bmesh.new()
    c = 3.0
    ring = [bm.verts.new((c + 3.3 * math.cos(a), c + 3.3 * math.sin(a), -0.3)) for a in [i * math.pi / 4 + math.pi / 8 for i in range(8)]]
    top = bm.verts.new((c, c, 9.0))
    for i in range(8):
        bm.faces.new((ring[i], ring[(i + 1) % 8], top))
    bm.faces.new(list(reversed(ring)))
    geo.bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m.add(bm, 'roof')
    m.add(geo.cyl((c, c, 8.8), (c, c, 10.0), 0.04, 0.02, 6), 'metal')
    m.add(geo.box((c, c, 9.7), (0.5, 0.05, 0.05), 0.0), 'metal')
    for z, s, h in ((0.0, 6.0, 1.5), (1.5, 4.4, 2.0), (3.5, 2.8, 2.5), (6.0, 1.2, 2.5)):
        m.collider((c, c, z + h / 2 - 0.3), (s, s, h))
    return m


def crater():
    """Cratere di granata: anello di terra smossa con il centro scuro (solo grafica, si cammina)."""
    m = Module('crater', 'macerie')
    rng = random.Random(21)
    for i in range(14):
        a = i / 14 * math.pi * 2 + rng.uniform(-0.1, 0.1)
        r = 2.0 + rng.uniform(-0.2, 0.3)
        m.add(geo.sphere((math.cos(a) * r, math.sin(a) * r, 0.0), (0.9, 0.6, 0.35 + rng.uniform(0, 0.15)), 7, 4), 'dirt', smooth=True)
    m.add(geo.cyl((0, 0, -0.02), (0, 0, 0.02), 1.7, 1.5, 14), 'burnt')
    return m


def roadblock():
    m = Module('roadblock', 'difese')
    m.add(geo.box((0, 0, 0.6), (1.1, 1.1, 1.2), 0.04, taper=(0.55, 0.55)), 'concrete')
    m.collider((0, 0, 0.6), (0.9, 0.9, 1.2))
    return m


def pole():
    m = Module('pole', 'oggetti')
    m.add(geo.cyl((0, 0, 0), (0, 0, 7.0), 0.13, 0.1, 7), 'wood')
    m.box(-0.8, 0.8, -0.05, 0.05, 6.4, 6.5, 'wood')
    for x in (-0.6, 0.6):
        m.add(geo.cyl((x, 0, 6.5), (x, 0, 6.62), 0.03, None, 6), 'light')
    m.collider((0, 0, 3.5), (0.26, 0.26, 7.0))
    return m


ALL = [hedgehog, stake, bunker, seawall, barbed_wire, landing_craft, tank_wreck, hedge, apple_tree, spire, crater, roadblock, pole]
