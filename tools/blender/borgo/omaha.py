"""
Pezzi della spiaggia di Dog Green (missione 1 della campagna). Nessuna insegna né simbolo.

Assi come gli altri moduli: X lungo il pezzo, Z in alto, -Y = "fronte".
Muri e filo del lungomare fanno eccezione: il lato del mare è +Y, così si posano senza girarli.
"""
import math
import random

import bpy
from mathutils import Vector

from common import geo
from .kit import Module


def beam(m, a, b, w, material, h=None):
    """Trave a sezione rettangolare tra due punti."""
    a, b = Vector(a), Vector(b)
    d = b - a
    r = tuple(math.degrees(v) for v in d.to_track_quat('Z', 'Y').to_euler('XYZ'))
    m.add(geo.box((a + b) / 2, (w, h or w, d.length), 0.0, rot=r), material)


def mine(m, p, r=0.17):
    """Mina piatta, color grigio ferro."""
    m.add(geo.cyl((p[0], p[1], p[2]), (p[0], p[1], p[2] + 0.09), r, r * 0.94, 12), 'metal')
    m.add(geo.cyl((p[0], p[1], p[2] + 0.09), (p[0], p[1], p[2] + 0.12), r * 0.4, None, 8), 'dark')


def element_c():
    """Cancello di ferro (2,9 x 2,4 m) con i puntoni verso terra e le mine sui montanti."""
    m = Module('element_c', 'difese')
    W, H = 2.9, 2.4
    for x in (-W / 2, -W / 6, W / 6, W / 2):
        beam(m, (x, 0, 0), (x, 0, H), 0.13, 'burnt')
        beam(m, (x, 0.02, H * 0.94), (x, 2.5, 0.1), 0.11, 'burnt')
        beam(m, (x, 0, 0.1), (x, 2.6, 0.1), 0.11, 'burnt')
        beam(m, (x, 0.0, H * 0.5), (x, 1.25, 0.12), 0.08, 'burnt')
    for z in (0.12, H * 0.5, H):
        beam(m, (-W / 2, 0, z), (W / 2, 0, z), 0.12, 'burnt')
    for y in (1.3, 2.6):
        beam(m, (-W / 2, y, 0.1), (W / 2, y, 0.1), 0.1, 'burnt')
    for s in (-1, 1):
        beam(m, (s * W / 2, 0, 0.1), (-s * W / 6, 0, H), 0.07, 'burnt')
    for x in (-W / 2, W / 2):
        m.add(geo.cyl((x, -0.07, H * 0.8), (x, -0.16, H * 0.8), 0.17, 0.16, 12), 'metal')
    for x in (-W / 2, W / 2):
        m.add(geo.cyl((x - 0.12, 2.7, 0.12), (x + 0.12, 2.7, 0.12), 0.13, None, 10), 'metal')
    m.collider((0, 0, H / 2), (W, 0.25, H))
    m.collider((0, 1.4, 0.2), (W, 2.6, 0.4))
    return m


def log_ramp():
    """Rampa di tronchi con la punta verso terra e una mina in cima: rovescia le barche."""
    m = Module('log_ramp', 'difese')
    m.add(geo.cyl((0, -2.6, -0.1), (0, 2.2, 1.95), 0.16, 0.14, 8), 'wood')
    for s in (-1, 1):
        m.add(geo.cyl((s * 0.75, 1.5, -0.3), (s * 0.08, 1.45, 1.75), 0.13, 0.11, 7), 'wood')
        m.add(geo.cyl((s * 0.5, -0.2, -0.3), (s * 0.06, -0.2, 1.02), 0.11, 0.1, 7), 'wood')
    m.add(geo.cyl((-0.62, 1.46, 0.55), (0.62, 1.46, 0.55), 0.07, None, 6), 'wood')
    for k in range(3):
        m.add(geo.torus((0, 1.32 + k * 0.08, 1.6 + k * 0.035), 0.19, 0.018, rot=(64, 0, 0), seg_major=10, seg_minor=4), 'burlap')
    mine(m, (0, 2.12, 2.0))
    m.collider((0, -0.2, 0.95), (0.4, 5.2, 0.4), (23, 0, 0))
    m.collider((0, 1.5, 0.8), (1.3, 0.35, 1.7))
    return m


def lca():
    """
    Mezzo da sbarco d'assalto britannico: basso, di legno e lamiera, con le panche e la rampa stretta.
    Dentro ci si sta in piedi: è il posto da cui comincia la missione. Rampa a -Y.
    """
    m = Module('lca', 'veicoli')
    L, W, H = 12.0, 3.0, 1.5
    y0, y1 = -L / 2 + 1.0, L / 2
    # scafo: sezioni che si stringono verso il fondo, prua e poppa rialzate
    stations = [(y0, 0.86, 0.18), (y0 + 1.6, 0.97, 0.06), (0, 1.0, 0.0), (y1 - 2.0, 0.98, 0.04), (y1, 0.82, 0.3)]
    for i in range(len(stations) - 1):
        (ya, wa, za), (yb, wb, zb) = stations[i], stations[i + 1]
        for s in (-1, 1):
            bm = geo.bmesh.new()
            o = [(s * W / 2 * wa, ya, H), (s * W / 2 * wb, yb, H), (s * W / 2 * wb * 0.86, yb, zb), (s * W / 2 * wa * 0.86, ya, za)]
            vs = [bm.verts.new(v) for v in o] + [bm.verts.new((v[0] - s * 0.1, v[1], v[2])) for v in o]
            for f in ((0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (3, 2, 6, 7), (0, 3, 7, 4), (1, 5, 6, 2)):
                bm.faces.new([vs[k] for k in f])
            geo.bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            m.add(bm, 'paint')
        bm = geo.bmesh.new()
        vs = [bm.verts.new(v) for v in ((-W / 2 * wa * 0.86, ya, za), (W / 2 * wa * 0.86, ya, za), (W / 2 * wb * 0.86, yb, zb), (-W / 2 * wb * 0.86, yb, zb))]
        bm.faces.new(vs)
        bm.faces.new([bm.verts.new(v.co) for v in reversed(vs)])
        m.add(bm, 'paint')
    for s in (-1, 1):
        # corazza laterale, bottazzo di corda, coperta stretta sopra le panche
        m.box(s * 1.42 - 0.03, s * 1.42 + 0.03, y0 + 0.9, y1 - 3.2, H, H + 0.42, 'paint')
        m.add(geo.cyl((s * 1.53, y0 + 0.3, H - 0.1), (s * 1.53, y1 - 0.5, H - 0.1), 0.07, None, 7), 'burlap')
        m.add(geo.box((s * 1.1, (y0 + y1) / 2 - 1.2, H + 0.40), (0.72, L - 5.4, 0.05), 0.0), 'paint')
        m.box(s * 1.2 - 0.2, s * 1.2 + 0.2, y0 + 1.1, y1 - 3.4, 0.5, 0.57, 'wood')
        for k in range(5):
            y = y0 + 1.4 + k * 1.35
            m.box(s * 1.33 - 0.04, s * 1.33 + 0.04, y, y + 0.08, 0.1, H + 0.38, 'wood')
            m.add(geo.torus((s * 1.6, y + 0.4, H - 0.42), 0.17, 0.065, rot=(0, 90, 0), seg_major=10, seg_minor=6), 'rubber')
    m.box(-0.2, 0.2, y0 + 1.1, y1 - 3.4, 0.45, 0.52, 'wood')  # panca centrale
    m.box(-1.2, 1.2, y0 + 0.7, y1 - 3.0, 0.12, 0.2, 'wood')  # pagliolo
    # paratia, posto del timoniere a destra, motore coperto a poppa
    m.box(-1.45, 1.45, y1 - 3.15, y1 - 3.05, 0.1, H + 0.45, 'paint')
    m.add(geo.box((0, y1 - 1.5, H + 0.02), (2.75, 2.9, 0.08), 0.0), 'paint')
    for k in range(5):
        m.box(-0.8, 0.8, y1 - 2.4 + k * 0.28, y1 - 2.28 + k * 0.28, H + 0.06, H + 0.1, 'metal')
    m.box(-1.24, 1.24, y1 - 0.12, y1, 0.28, H, 'paint')  # specchio di poppa
    m.box(0.55, 1.4, y0 + 1.0, y0 + 1.95, H - 0.1, H + 0.75, 'paint')
    m.box(0.7, 1.25, y0 + 0.97, y0 + 1.0, H + 0.42, H + 0.52, 'dark')
    m.box(-1.4, -0.6, y0 + 1.0, y0 + 1.9, H - 0.1, H + 0.62, 'paint')
    m.add(geo.cyl((-1.0, y0 + 1.3, H + 0.68), (-1.0, y0 + 0.3, H + 0.74), 0.025, None, 6), 'metal')
    # porte corazzate aperte e rampa abbassata
    for s in (-1, 1):
        m.add(geo.box((s * 0.78, y0 + 0.5, 0.95), (0.05, 0.75, 1.5), 0.0, rot=(0, 0, s * 12)), 'paint')
    m.add(geo.box((0, y0 - 0.95, 0.0), (1.5, 2.1, 0.08), 0.0, rot=(11, 0, 0)), 'paint')
    for k in range(6):
        m.add(geo.box((0, y0 - 0.2 - k * 0.32, 0.19 - k * 0.062), (1.35, 0.05, 0.04), 0.0, rot=(11, 0, 0)), 'wood')
    for s in (-1, 1):
        m.add(geo.cyl((s * 0.72, y0 + 0.1, 1.5), (s * 0.7, y0 - 1.7, -0.05), 0.012, None, 4), 'metal')
        m.collider_aabb(s * 1.45 - 0.1, s * 1.45 + 0.1, y0, y1, 0, H + 0.42)
    m.collider_aabb(-1.4, 1.4, y0 + 0.2, y1, 0.0, 0.2)
    m.collider_aabb(-1.45, 1.45, y1 - 3.2, y1, 0.1, H + 0.4)
    m.collider_aabb(0.55, 1.4, y0 + 1.0, y0 + 1.95, H - 0.1, H + 0.75)
    m.collider_aabb(-1.4, -0.6, y0 + 1.0, y0 + 1.9, H - 0.1, H + 0.62)
    m.collider((0, y0 - 0.95, 0.0), (1.5, 2.1, 0.12), (11, 0, 0))
    return m


def tank(name, body, steel):
    """Carro medio americano: scafo alto, torretta tonda, cingoli con i carrelli. Fronte a -Y."""
    m = Module(name, 'veicoli')
    # scafo inferiore, sponsor e piastra frontale inclinata
    m.add(geo.box((0, 0.1, 0.85), (1.75, 5.2, 0.75), 0.03), body)
    m.add(geo.box((0, 0.35, 1.5), (2.62, 4.5, 0.62), 0.05, taper=(0.86, 0.97)), body)
    m.add(geo.box((0, -2.2, 1.38), (2.5, 1.25, 0.1), 0.02, rot=(47, 0, 0)), body)
    m.add(geo.cyl((-0.9, -2.5, 0.9), (0.9, -2.5, 0.9), 0.4, None, 14), body)
    for s in (-1, 1):
        m.box(s * 0.62 - 0.22, s * 0.62 + 0.22, -1.75, -1.3, 1.8, 1.9, body)
    # torretta fusa: ellissoide schiacciato, nicchia, scudo del cannone, portelli
    m.add(geo.cyl((0, 0.05, 1.78), (0, 0.05, 1.9), 0.95, None, 18), body)
    m.add(geo.sphere((0, 0.15, 2.12), (1.0, 1.2, 0.47), 18, 9), body, smooth=True)
    m.add(geo.box((0, 1.15, 2.2), (1.3, 0.7, 0.42), 0.1), body)
    m.add(geo.box((0, -1.0, 2.15), (0.95, 0.3, 0.52), 0.08), body)
    m.add(geo.cyl((0, -1.05, 2.15), (0, -3.0, 2.2), 0.075, 0.065, 10), body)
    m.add(geo.cyl((0, -2.9, 2.2), (0, -3.05, 2.2), 0.095, None, 10), body)
    m.add(geo.cyl((0.38, 0.35, 2.5), (0.38, 0.35, 2.66), 0.32, 0.3, 12), body)
    m.add(geo.cyl((-0.42, 0.2, 2.5), (-0.42, 0.2, 2.6), 0.28, None, 12), body)
    m.add(geo.cyl((0.38, 0.95, 2.7), (0.38, -0.25, 2.82), 0.035, 0.025, 6), steel)
    # cingoli: nastro a segmenti, ruote a coppie, ruota motrice e di rinvio
    for s in (-1, 1):
        x = s * 1.13
        path = [(-2.75, 0.75), (-2.5, 1.1), (2.35, 1.1), (2.75, 0.82), (2.45, 0.32), (1.9, 0.06), (-1.9, 0.06), (-2.45, 0.36)]
        for i in range(len(path)):
            (ya, za), (yb, zb) = path[i], path[(i + 1) % len(path)]
            n = max(1, round(math.hypot(yb - ya, zb - za) / 0.27))
            for k in range(n):
                t = (k + 0.5) / n
                ang = math.degrees(math.atan2(zb - za, yb - ya))
                m.add(geo.box((x, ya + (yb - ya) * t, za + (zb - za) * t), (0.42, 0.23, 0.07), 0.0, rot=(ang, 0, 0)), steel)
        for y in (-1.75, -1.2, -0.28, 0.27, 1.2, 1.75):
            m.add(geo.cyl((x - 0.17, y, 0.36), (x + 0.17, y, 0.36), 0.27, None, 12), body)
            m.add(geo.cyl((x + s * 0.17, y, 0.36), (x + s * 0.2, y, 0.36), 0.1, None, 8), steel)
        for y in (-1.47, 0, 1.47):
            m.add(geo.box((x, y, 0.7), (0.3, 0.42, 0.4), 0.04), body)
        for y, z, r in ((-2.4, 0.76, 0.32), (2.35, 0.72, 0.28)):
            m.add(geo.cyl((x - 0.18, y, z), (x + 0.18, y, z), r, None, 13), steel)
    # tubi alti per il guado, dietro
    for s in (-1, 1):
        m.add(geo.box((s * 0.5, 2.45, 2.05), (0.75, 0.45, 1.3), 0.03), body)
    m.add(geo.box((0, 2.5, 2.75), (1.85, 0.6, 0.28), 0.03), body)
    for i in range(3):
        m.add(geo.box((-0.8 + i * 0.75, 1.85, 1.93), (0.6, 0.45, 0.24), 0.05), 'canvas')
    m.collider((0, 0, 0.95), (2.7, 5.5, 1.75))
    m.collider((0, 0.2, 2.2), (1.9, 2.4, 0.8))
    m.collider((0, 2.45, 2.1), (1.8, 0.6, 1.5))
    return m


def sherman():
    return tank('sherman', 'paint', 'metal')


def sherman_burnt():
    return tank('sherman_burnt', 'burnt', 'dark')


def masonry_wall():
    """Muro di pietra del lungomare, 4 m: faccia inclinata verso il mare (+Y), cordolo in cima."""
    m = Module('masonry_wall', 'difese')
    bm = geo.prism([(0.85, -0.9), (0.35, 1.75), (-0.5, 1.75), (-0.5, -0.9)], 0, 4.0)
    # prism estrude lungo Y un profilo XZ: lo si gira per averlo lungo X
    geo.bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=geo.rot_matrix((0, 0, 90)))
    geo.bmesh.ops.translate(bm, verts=bm.verts, vec=(4.0, 0, 0))
    m.add(bm, 'granite')
    for i in range(4):
        m.add(geo.box((0.5 + i, -0.08, 1.86), (0.98, 1.0, 0.22), 0.02), 'stone')
    m.collider((2.0, 0.1, 0.45), (4.0, 1.1, 2.9))
    return m


def timber_wall():
    """Muro di tronchi, 4 m: pali verticali, traversa e terra dietro."""
    m = Module('timber_wall', 'difese')
    rng = random.Random(9)
    for i in range(15):
        x = 0.14 + i * 0.268
        m.add(geo.cyl((x, 0.1 + rng.uniform(-0.03, 0.03), -0.9), (x, rng.uniform(-0.03, 0.03), 1.72 + rng.uniform(-0.1, 0.14)), 0.14, 0.13, 7), 'wood')
    for z in (0.5, 1.4):
        m.add(geo.cyl((0, 0.27, z), (4.0, 0.27, z), 0.09, None, 6), 'wood')
    m.add(geo.box((2.0, -0.5, 1.2), (4.0, 0.9, 0.75), 0.0), 'dirt')
    m.collider((2.0, 0, 0.4), (4.0, 0.6, 2.7))
    return m


def concertina():
    """Filo spinato a spirale, 4 m, tre rotoli a piramide."""
    m = Module('concertina', 'filo')  # i colpi passano, le persone no
    for (y, z) in ((-0.36, 0.34), (0.36, 0.34), (0, 0.88)):
        n, turns = 84, 9
        pts = [(4.0 * i / n, y + 0.36 * math.cos(2 * math.pi * turns * i / n), z + 0.34 * math.sin(2 * math.pi * turns * i / n)) for i in range(n + 1)]
        for a, b in zip(pts, pts[1:]):
            m.add(geo.cyl(a, b, 0.011, None, 3, cap=False), 'metal')
    for x in (0.0, 2.0):
        m.add(geo.cyl((x, 0, -0.3), (x, 0, 1.2), 0.03, None, 5), 'metal')
    m.collider((2.0, 0, 2.2), (4.0, 1.1, 4.4))  # alto: non si scavalca saltando dal muro
    return m


def casemate():
    """
    Casamatta per cannone: 8 x 7,5 m. La feritoia guarda di lato (-Y) lungo la spiaggia;
    l'ala sporgente a sinistra nasconde la vampa a chi sta in mare. Ingresso dal retro.
    """
    m = Module('casemate', 'difese')
    W, D, H, t = 7.0, 7.4, 2.9, 1.1
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    m.box(x0, x1, y0, y1, -1.2, 0.05, 'concrete', collide=True)
    # tetto a gradoni con gli spigoli smussati
    m.box(x0 - 0.15, x1 + 0.15, y0 - 0.55, y1 + 0.1, H, H + 0.85, 'concrete', bevel=0.16, collide=True)
    m.box(x0 + 0.9, x1 - 0.9, y0 + 0.9, y1 - 0.9, H + 0.8, H + 1.2, 'concrete', bevel=0.14, collide=True)
    for s in (-1, 1):
        m.box(min(s * W / 2, s * (W / 2 - t)), max(s * W / 2, s * (W / 2 - t)), y0, y1, 0, H, 'concrete', collide=True)
    # fronte: feritoia a gradini che si allarga verso l'esterno
    m.box(x0, x1, y0, y0 + 0.7, 0, 0.9, 'concrete', collide=True)
    m.box(x0, x1, y0, y0 + 0.7, 2.15, H, 'concrete', collide=True)
    for s in (-1, 1):
        m.box(min(s * 1.25, s * 2.5), max(s * 1.25, s * 2.5), y0 + 0.35, y0 + 0.7, 0.9, 2.15, 'concrete', collide=True)
        m.box(min(s * 1.6, s * 2.5), max(s * 1.6, s * 2.5), y0, y0 + 0.36, 0.9, 2.15, 'concrete')
    m.box(-1.6, 1.6, y0 + 0.55, y0 + 0.6, 0.9, 2.15, 'dark')
    # ala verso il mare
    m.box(x1 - t, x1, y0 - 3.0, y0, -1.2, H + 0.5, 'concrete', bevel=0.08, collide=True)
    # cannone con lo scudo
    m.add(geo.cyl((0, y0 + 0.6, 1.5), (0, y0 - 1.5, 1.55), 0.085, 0.07, 10), 'metal')
    m.add(geo.cyl((0, y0 - 1.5, 1.55), (0, y0 - 1.75, 1.555), 0.12, None, 10), 'metal')
    m.add(geo.box((0, y0 + 0.5, 1.45), (1.6, 0.06, 1.0), 0.0), 'metal')
    # segni delle assi di cassaforma, colpi dell'artiglieria navale
    rng = random.Random(5)
    for _ in range(7):
        x, z = rng.uniform(x0 + 0.4, x1 - 1.4), rng.choice((0.45, 2.55)) + rng.uniform(-0.2, 0.2)
        m.add(geo.sphere((x, y0 - 0.01, z), (rng.uniform(0.12, 0.3), 0.04, rng.uniform(0.1, 0.22)), 7, 4), 'dark')
    # retro con la porta e terrapieno dalla parte di terra
    m.box(x0, -0.6, y1 - t, y1, 0, H, 'concrete', collide=True)
    m.box(0.6, x1, y1 - t, y1, 0, H, 'concrete', collide=True)
    m.box(-0.6, 0.6, y1 - t, y1, 2.1, H, 'concrete', collide=True)
    m.add(geo.box((x0 - 1.1, 0.4, 0.7), (3.2, D + 1.2, 2.6), 0.0, taper=(0.4, 0.82)), 'dirt')
    return m


def mg_pit():
    """Postazione di mitragliatrice: anello di cemento interrato, sacchi, arma su treppiede. Tira verso -Y."""
    m = Module('mg_pit', 'difese')
    rng = random.Random(31)
    for i in range(12):
        a = i / 12 * 2 * math.pi
        m.add(geo.box((math.cos(a) * 1.25, math.sin(a) * 1.25, 0.1), (0.36, 0.7, 0.95), 0.03, rot=(0, 0, math.degrees(a))), 'concrete')
    for row in range(2):
        for i in range(11):
            a = math.radians(205 + i * 13) + row * 0.11
            if abs(math.degrees(a) % 360 - 270) < 9 and row == 1:
                continue
            m.add(geo.box((math.cos(a) * 1.5, math.sin(a) * 1.5, 0.69 + row * 0.21), (0.26, 0.6, 0.2), 0.07,
                          rot=(rng.uniform(-4, 4), 0, math.degrees(a))), 'burlap')
    y = -0.75
    m.add(geo.box((0, y + 0.35, 1.05), (0.09, 0.6, 0.12), 0.01), 'metal')
    m.add(geo.cyl((0, y + 0.1, 1.07), (0, y - 0.65, 1.09), 0.032, None, 8), 'metal')
    m.add(geo.cyl((0, y - 0.65, 1.09), (0, y - 0.75, 1.09), 0.028, 0.042, 8), 'metal')
    m.add(geo.box((0, y + 0.82, 1.0), (0.05, 0.35, 0.13), 0.01), 'wood')
    m.add(geo.box((0.17, y + 0.3, 1.0), (0.2, 0.16, 0.13), 0.01), 'paint')
    for a in (-35, 35, 180):
        r = math.radians(a - 90)
        m.add(geo.cyl((0, y + 0.3, 0.98), (math.cos(r) * 0.6, y + 0.3 + math.sin(r) * 0.6, 0.5), 0.02, None, 5), 'metal')
    for k in range(2):
        m.box(0.35 + k * 0.3, 0.6 + k * 0.3, 0.2, 0.55, -0.3, -0.05, 'paint')
    m.collider((0, -1.3, 0.5), (2.4, 0.5, 1.3))
    for s in (-1, 1):
        m.collider((s * 1.3, 0, 0.3), (0.4, 2.0, 0.9))
    return m


def trench_boards():
    """Rivestimento di trincea, tratto di 2,4 m lungo X: assi alle pareti, passerella, sacchi sui bordi."""
    m = Module('trench_boards', 'difese')
    rng = random.Random(3)
    for s in (-1, 1):
        for k in range(4):
            m.add(geo.box((0, s * 0.86, 0.22 + k * 0.33), (2.45, 0.05, 0.29), 0.0, rot=(0, rng.uniform(-1, 1), 0)), 'wood')
        for x in (-0.95, 0.95):
            m.add(geo.cyl((x, s * 0.8, -0.2), (x, s * 0.82, 1.5), 0.05, None, 6), 'wood')
        for i in range(4):
            m.add(geo.box((-0.9 + i * 0.6, s * 1.16, 1.52), (0.58, 0.32, 0.2), 0.07, rot=(0, 0, rng.uniform(-6, 6))), 'burlap')
    for i in range(8):
        m.box(-1.15 + i * 0.3, -0.95 + i * 0.3, -0.38, 0.38, 0.06, 0.1, 'wood')
    for s in (-1, 1):
        m.collider((0, s * 1.05, 1.2), (2.4, 0.45, 0.85))
    return m


def villa(name, seed, w, d, color):
    """Villa del lungomare sventrata: muri pieni dove sono rimasti, spigoli frastagliati, tetto crollato. Fronte -Y."""
    m = Module(name, 'macerie')
    rng = random.Random(seed)
    t, floor = 0.32, 2.9
    def side(ax, ay, bx, by, heights, openings):
        """Muro a colonne da mezzo metro: ogni colonna ha la sua altezza, così il bordo è rotto."""
        n = len(heights)
        ang = math.degrees(math.atan2(by - ay, bx - ax))
        length = math.hypot(bx - ax, by - ay) / n
        for i, top in enumerate(heights):
            cx, cy = ax + (bx - ax) * (i + 0.5) / n, ay + (by - ay) * (i + 0.5) / n
            spans = [(0.0, top)]
            for (i0, i1, z0, z1) in openings:
                if i0 <= i < i1:
                    nxt = []
                    for (a, b) in spans:
                        if z0 > a:
                            nxt.append((a, min(b, z0)))
                        if z1 < b:
                            nxt.append((max(a, z1), b))
                    spans = nxt
            for (a, b) in spans:
                if b - a < 0.06:
                    continue
                m.add(geo.box((cx, cy, (a + b) / 2), (length + 0.005, t, b - a), 0.0, rot=(0, 0, ang)), color)
                m.collider((cx, cy, (a + b) / 2), (length, t, b - a), (0, 0, ang))
            # mattoni scoperti sul bordo rotto
            m.add(geo.box((cx, cy, top + 0.05), (length * 0.9, t * 0.8, 0.16), 0.0, rot=(rng.uniform(-9, 9), rng.uniform(-9, 9), ang)), 'brick')
    def ragged(n, left, right, dip):
        """Bordo rotto: alto agli spigoli `left` e `right`, scende di `dip` verso il punto colpito, a piccoli gradini."""
        hit = rng.uniform(0.35, 0.65)
        out = []
        for i in range(n):
            t = i / (n - 1)
            base = left + (right - left) * t
            k = t / hit if t < hit else (1 - t) / (1 - hit)
            out.append(max(0.35, round((base - dip * k ** 1.4 + rng.uniform(-0.16, 0.16)) / 0.13) * 0.13))
        return out
    nx, ny = int(w * 2), int(d * 2)
    side(-w / 2, -d / 2, w / 2, -d / 2, ragged(nx, floor * 2, floor * 1.5, 2.0), [(nx // 2 - 1, nx // 2 + 1, 0, 2.2), (2, 4, 0.9, 2.3), (nx - 4, nx - 2, 0.9, 2.3), (2, 4, 3.8, 5.2)])
    side(w / 2, d / 2, -w / 2, d / 2, ragged(nx, floor * 1.3, floor * 2, 2.9), [(3, 5, 0.9, 2.3)])
    side(-w / 2, d / 2, -w / 2, -d / 2, ragged(ny, floor * 2, floor * 2, -1.7), [(4, 6, 0.9, 2.3), (4, 6, 3.8, 5.2)])
    side(w / 2, -d / 2, w / 2, d / 2, ragged(ny, floor * 1.5, floor * 1.3, 3.0), [(5, 7, 0.9, 2.3)])
    # camino rimasto in piedi, solaio spezzato, travi cadute
    m.box(-w / 2 + 0.2, -w / 2 + 1.1, -0.4, 0.5, 0, floor * 2 + 2.2, 'brick', collide=True)
    m.box(-w / 2 + t, -w / 2 + w * 0.42, -d / 2 + t, d / 2 - t, floor - 0.12, floor, 'wood', collide=True)
    for _ in range(9):
        a = (rng.uniform(-w / 2, w / 2), rng.uniform(-d / 2, d / 2), rng.uniform(0.1, 0.4))
        b = (a[0] + rng.uniform(-2.5, 2.5), a[1] + rng.uniform(-2, 2), rng.uniform(0.3, floor))
        beam(m, a, b, 0.16, 'burnt')
    for _ in range(26):
        s = rng.uniform(0.2, 0.75)
        m.add(geo.box((rng.gauss(0.6, w / 4), rng.gauss(0.6, d / 4), s * 0.22), (s, s * 0.8, s * 0.6), 0.0, rot=tuple(rng.uniform(0, 90) for _ in range(3))), rng.choice((color, 'brick', 'brick', 'rubble')))
    for _ in range(3):
        m.add(geo.sphere((rng.uniform(-w / 4, w / 2), rng.uniform(-d / 4, d / 3), 0.0), (rng.uniform(1.2, 1.9), rng.uniform(1.0, 1.6), rng.uniform(0.5, 0.95)), 9, 5), 'rubble')
    m.collider((0.8, 0.5, 0.3), (2.6, 2.2, 0.6))
    return m


def villa_a():
    return villa('villa_a', 12, 8.5, 7.0, 'plaster')


def villa_b():
    return villa('villa_b', 41, 7.0, 7.5, 'granite')


def mine_sign():
    """Cartello tedesco di avviso: «MINEN» scritto a mano su un'asse."""
    m = Module('mine_sign', 'difese')
    m.add(geo.cyl((0, 0, -0.3), (0, 0, 1.15), 0.035, None, 6), 'wood')
    m.add(geo.box((0, -0.04, 0.95), (0.72, 0.03, 0.34), 0.0, rot=(0, 4, 0)), 'light')
    cu = bpy.data.curves.new('minen', 'FONT')
    cu.body, cu.size, cu.align_x, cu.align_y = 'MINEN', 0.2, 'CENTER', 'CENTER'
    ob = bpy.data.objects.new('minen', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bm = geo.bmesh.new()
    bm.from_mesh(me)
    geo.bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=geo.rot_matrix((90, 4, 0)))
    geo.bmesh.ops.translate(bm, verts=bm.verts, vec=(0, -0.06, 0.95))
    m.add(bm, 'dark')
    bpy.data.objects.remove(ob)
    m.collider((0, 0, 0.6), (0.2, 0.1, 1.2))
    return m


def beach_debris():
    """Cose perse sulla sabbia: casse, salvagenti, elmetti, zaini, un tubo esplosivo."""
    m = Module('beach_debris', 'oggetti')
    rng = random.Random(64)
    m.add(geo.box((0.4, 0.2, 0.18), (0.95, 0.5, 0.4), 0.02, rot=(8, -5, 24)), 'wood')
    m.add(geo.box((-0.75, 0.75, 0.12), (0.55, 0.35, 0.3), 0.02, rot=(0, 14, -40)), 'paint')
    for (x, y, a) in ((1.4, -0.7, 10), (-1.5, -0.4, 60)):
        m.add(geo.torus((x, y, 0.06), 0.26, 0.085, rot=(6, -8, a), seg_major=14, seg_minor=7, scale=(1.35, 0.8, 1)), 'canvas')
    for (x, y, rx) in ((0.1, -1.2, 18), (-1.9, 0.9, 168), (1.9, 0.9, -30)):
        bm = geo.sphere((0, 0, 0), (0.135, 0.155, 0.125), 12, 7)
        geo.bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, -0.01), plane_no=(0, 0, 1), clear_inner=True)
        geo.bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=geo.rot_matrix((rx, 10, 30)))
        geo.bmesh.ops.translate(bm, verts=bm.verts, vec=(x, y, 0.09))
        m.add(bm, 'paint', smooth=True)
    for (x, y) in ((-0.2, 1.5), (0.95, 1.3)):
        m.add(geo.box((x, y, 0.13), (0.42, 0.34, 0.26), 0.09, rot=(rng.uniform(-14, 14), 0, rng.uniform(0, 90))), 'canvas')
    m.add(geo.cyl((-1.4, -1.5, 0.05), (0.2, -2.0, 0.09), 0.032, None, 7), 'metal')
    m.collider((0.4, 0.2, 0.2), (0.95, 0.55, 0.45), (0, 0, 24))
    return m


def tuft(name, seed, n, h, spread, material):
    m = Module(name, 'vegetazione')
    rng = random.Random(seed)
    bm = geo.bmesh.new()
    for _ in range(n):
        a, r = rng.uniform(0, 6.28), spread * math.sqrt(rng.random())
        x, y, hh = math.cos(a) * r, math.sin(a) * r, h * rng.uniform(0.6, 1.1)
        b, w = rng.uniform(0, 6.28), 0.035 + 0.02 * h
        dx, dy = math.cos(b) * w, math.sin(b) * w
        lx, ly = rng.uniform(-0.3, 0.3) * hh, rng.uniform(-0.3, 0.3) * hh
        v = [bm.verts.new(p) for p in ((x - dx, y - dy, -0.05), (x + dx, y + dy, -0.05), (x + dx * 0.6 + lx * 0.4, y + dy * 0.6 + ly * 0.4, hh * 0.55), (x + lx, y + ly, hh), (x - dx * 0.6 + lx * 0.4, y - dy * 0.6 + ly * 0.4, hh * 0.55))]
        bm.faces.new((v[0], v[1], v[2], v[4]))
        bm.faces.new((v[4], v[2], v[3]))
    m.add(bm, material)
    return m


def grass_tuft():
    return tuft('grass_tuft', 4, 46, 0.5, 0.85, 'dry_grass')


def reeds():
    return tuft('reeds', 6, 60, 1.25, 1.0, 'reed')


def gorse():
    """Cespuglio di ginestrone bruciacchiato: copre ma non ferma i colpi."""
    m = Module('gorse', 'vegetazione')
    rng = random.Random(18)
    for _ in range(9):
        r = rng.uniform(0.35, 0.65)
        m.add(geo.sphere((rng.uniform(-0.9, 0.9), rng.uniform(-0.6, 0.6), r * 0.7), (r, r * 0.9, r * 0.8), 7, 5), 'foliage')
    for _ in range(7):
        m.add(geo.cyl((rng.uniform(-0.8, 0.8), rng.uniform(-0.5, 0.5), 0.2), (rng.uniform(-1.2, 1.2), rng.uniform(-0.8, 0.8), rng.uniform(1.0, 1.5)), 0.03, 0.01, 4), 'burnt')
    return m


ALL = [element_c, log_ramp, lca, sherman, sherman_burnt, masonry_wall, timber_wall, concertina, casemate, mg_pit,
       trench_boards, villa_a, villa_b, mine_sign, beach_debris, grass_tuft, reeds, gorse]
