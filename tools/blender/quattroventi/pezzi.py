"""
I pezzi dell'isola. Fronte verso -Y (nel gioco +Z), base a z = 0, misure in metri.
Ogni funzione restituisce un Pezzo; i colori sono in cima, territorio per territorio.
"""
import math

from .base import Pezzo, Vector, foglia, geo, lastra, ruota

# colori: pochi e pieni
NEVE, NEVE2, GHIACCIO, GHIACCIO2, ABETE, LEGNO_N, ROSSO_N = '#f4f8fb', '#dbe8f1', '#9fd8ee', '#5fb0d6', '#2f6f66', '#8a5a3c', '#d6463c'
SABBIA, ARENARIA, ARENARIA2, INTONACO, TEAL, PALMA, STOFFA, MIELE = '#efc98a', '#e08f4f', '#c76f3a', '#f6dfb6', '#2a9d9a', '#5f9e3f', '#e8553f', '#ffb93b'
PIETRA_V, PIETRA_V2, MUSCHIO, FOGLIA1, FOGLIA2, TRONCO, FIORE, ORO = '#8d9a86', '#6d7a6b', '#6fae45', '#3f9a4b', '#8ccf4d', '#7a5236', '#ff5f9e', '#f2b632'
BASALTO, BASALTO2, METALLO, METALLO2, RUGGINE, ALLARME, GOMMA = '#4a4450', '#332f3a', '#76808c', '#4f5863', '#b4552d', '#ffb020', '#2a2830'
MARMO, MARMO2, OTTONE, BLU = '#f2ead8', '#d9cdb4', '#d79b35', '#27506e'


def _anello(p, r0, r1, z0, z1, colore, n=16, solido=0):
    for i in range(n):
        a, b = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        p.add(lastra([(math.cos(a) * r0, math.sin(a) * r0), (math.cos(a) * r1, math.sin(a) * r1), (math.cos(b) * r1, math.sin(b) * r1), (math.cos(b) * r0, math.sin(b) * r0)], z0, z1), colore)


# ------------------------------------------------------------------ centro: la Rosa

def torre():
    """Torre dei Venti: quattro pilastri, terrazza a 8 m e una lanterna di vento in cima."""
    p = Pezzo('torre', 'pietra', 3)
    for r, z0, z1, c in ((5.2, 0, 0.25, MARMO2), (4.2, 0.25, 0.5, MARMO), (3.2, 0.5, 0.75, MARMO2)):
        p.add(geo.cyl((0, 0, z0), (0, 0, z1), r, None, 16), c)
    p.ottagono(0.125, 5.0, 0.25)
    p.ottagono(0.375, 4.0, 0.25)
    p.collider((0, 0, 0.625), (5.6, 5.6, 0.25))
    # fusto con fasce colorate, una per vento
    p.add(geo.cyl((0, 0, 0.7), (0, 0, 7.4), 1.15, 0.95, 8), MARMO)
    p.collider((0, 0, 4), (1.9, 1.9, 6.8))
    for k, c in enumerate((GHIACCIO2, RUGGINE, ORO, FOGLIA1)):
        p.add(geo.cyl((0, 0, 1.6 + k * 1.35), (0, 0, 1.85 + k * 1.35), 1.24 - k * 0.03, None, 8), c)
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        x, y = math.cos(a) * 3.05, math.sin(a) * 3.05
        p.add(geo.cyl((x, y, 0.5), (x, y, 0.85), 0.55, None, 8), MARMO2)
        p.add(geo.cyl((x, y, 0.8), (x, y, 7.3), 0.36, 0.3, 8), MARMO)
        p.add(geo.cyl((x, y, 7.1), (x, y, 7.55), 0.34, 0.62, 8), OTTONE)
        p.collider((x, y, 4), (0.62, 0.62, 7.2))
    # terrazza
    p.add(geo.cyl((0, 0, 7.5), (0, 0, 7.75), 4.6, 5.1, 16), MARMO2)
    p.add(geo.cyl((0, 0, 7.75), (0, 0, 8.0), 5.1, None, 16), MARMO)
    p.add(geo.cyl((0, 0, 8.0), (0, 0, 8.02), 4.1, None, 16), BLU)
    for i in range(8):  # rosa dei venti intarsiata
        a, l = i * math.pi / 4, 3.7 if i % 2 == 0 else 2.3
        ca, sa = math.cos(a), math.sin(a)
        p.add(lastra([(ca * l, sa * l), (-sa * 0.55, ca * 0.55), (0, 0), (sa * 0.55, -ca * 0.55)], 8.02, 8.045), ORO if i % 2 == 0 else MARMO)
    p.ottagono(7.75, 4.95, 0.5)
    # parapetti sulle diagonali: i quattro lati restano aperti per volare via
    for i in range(4):
        a = math.pi / 4 + i * math.pi / 2
        for d in (-0.26, 0.0, 0.26):
            x, y = math.cos(a + d) * 4.75, math.sin(a + d) * 4.75
            p.add(ruota(geo.box((x, y, 8.45), (0.3, 1.22, 0.9), 0.07), (0, 0, math.degrees(a + d)), (x, y, 8.45)), MARMO)
            p.add(ruota(geo.box((x, y, 8.95), (0.42, 1.3, 0.12), 0.04), (0, 0, math.degrees(a + d)), (x, y, 8.95)), OTTONE)
        p.collider((math.cos(a) * 4.75, math.sin(a) * 4.75, 8.5), (0.42, 3.5, 1.0), (0, 0, math.degrees(a)))
    # lanterna centrale: dietro ci si ripara
    p.add(geo.cyl((0, 0, 8.0), (0, 0, 8.5), 0.95, 0.75, 8), MARMO2)
    p.add(geo.cyl((0, 0, 8.5), (0, 0, 9.6), 0.5, None, 8), '*vento')
    for i in range(4):
        a = i * math.pi / 2 + math.pi / 4
        p.add(geo.cyl((math.cos(a) * 0.6, math.sin(a) * 0.6, 8.4), (math.cos(a) * 0.6, math.sin(a) * 0.6, 9.8), 0.08, None, 6), OTTONE)
    p.add(geo.cyl((0, 0, 9.7), (0, 0, 10.7), 0.95, 0.05, 8), BLU)
    p.collider((0, 0, 9.2), (1.3, 1.3, 2.4))
    return p


def segnavento():
    """Il gallo-freccia che gira in cima alla torre (lo fa girare il gioco)."""
    p = Pezzo('segnavento', 'ferro', 2, ombra=1)
    p.add(geo.cyl((0, 0, 0), (0, 0, 1.2), 0.05, None, 6), OTTONE)
    p.box(-1.3, 1.1, -0.04, 0.04, 0.92, 1.04, OTTONE, 0.01)
    p.add(geo.prism([(1.05, 0.72), (1.75, 0.98), (1.05, 1.24)], -0.05, 0.05), STOFFA)
    p.add(geo.prism([(-1.7, 0.62), (-1.05, 0.9), (-1.05, 1.06), (-1.7, 1.34)], -0.05, 0.05), TEAL)
    return p


def muretto():
    """Panca-parapetto curva della piazza: copre chi sta accovacciato."""
    p = Pezzo('muretto', 'pietra', 5)
    p.box(-1.6, 1.6, -0.32, 0.32, 0, 0.95, MARMO, 0.08, solido=True)
    p.box(-1.72, 1.72, -0.42, 0.42, 0.95, 1.1, MARMO2, 0.05)
    for x in (-1.0, 0, 1.0):
        p.box(x - 0.28, x + 0.28, -0.36, 0.36, 0.25, 0.72, BLU, 0.03)
    return p


def stendardo(nome, c1, c2):
    p = Pezzo(nome, 'legno', 4, ombra=0.85)
    p.add(geo.cyl((0, 0, 0), (0, 0, 0.35), 0.45, 0.35, 8), MARMO2)
    p.add(geo.cyl((0, 0, 0.3), (0, 0, 5.4), 0.07, 0.055, 6), OTTONE)
    p.add(geo.cyl((-0.1, 0, 5.05), (1.25, 0, 5.05), 0.045, None, 6), OTTONE)
    p.add(geo.sphere((0, 0, 5.5), (0.14, 0.14, 0.14), 8, 6), ORO)
    p.add(geo.prism([(0.1, 5.0), (1.18, 5.0), (1.18, 2.5), (0.64, 2.05), (0.1, 2.5)], -0.03, 0.03), c1)
    p.add(geo.prism([(0.28, 4.75), (1.0, 4.75), (1.0, 4.45), (0.28, 4.45)], -0.045, 0.045), c2)
    p.add(geo.prism([(0.64, 4.2), (0.98, 3.6), (0.64, 3.0), (0.3, 3.6)], -0.045, 0.045), c2)
    p.collider((0, 0, 1.2), (0.5, 0.5, 2.4))
    return p


def soffio():
    """Bocca di vento: chi ci passa sopra viene lanciato in aria."""
    p = Pezzo('soffio', 'ferro', 1, ombra=0.9)
    p.add(geo.cyl((0, 0, 0), (0, 0, 0.12), 1.45, 1.3, 16), BLU)
    p.add(geo.torus((0, 0, 0.13), 1.22, 0.09, seg_major=20, seg_minor=6), OTTONE)
    p.add(geo.cyl((0, 0, 0.1), (0, 0, 0.15), 0.98, None, 16), '*vento')
    for i in range(6):
        a = i * math.pi / 3
        p.add(ruota(geo.box((0.55, 0, 0.17), (0.75, 0.16, 0.04), 0.01, rot=(28, 0, 0)), (0, 0, math.degrees(a))), MARMO)
    p.add(geo.cyl((0, 0, 0.14), (0, 0, 0.24), 0.2, 0.14, 8), OTTONE)
    return p


def cassa(nome, corpo, fascia):
    p = Pezzo(nome, 'legno', 6)
    p.box(-0.62, 0.62, -0.62, 0.62, 0, 1.2, corpo, 0.07, solido=True)
    for z in (0.12, 1.08):
        p.box(-0.66, 0.66, -0.66, 0.66, z - 0.08, z + 0.08, fascia, 0.02)
    for s in (-1, 1):
        for t in (-1, 1):
            p.box(s * 0.6 - 0.09, s * 0.6 + 0.09, t * 0.6 - 0.09, t * 0.6 + 0.09, 0, 1.2, fascia, 0.02)
    return p


# ------------------------------------------------------------------ Tramontana

def abete():
    p = Pezzo('abete', 'legno', 11, ombra=0.75)
    p.add(geo.cyl((0, 0, 0), (0, 0, 1.4), 0.24, 0.18, 7), LEGNO_N)
    for k, (z, r, h) in enumerate(((0.9, 1.65, 1.7), (1.95, 1.3, 1.5), (2.9, 0.95, 1.35), (3.75, 0.6, 1.2))):
        p.add(ruota(geo.cyl((0, 0, z), (0, 0, z + h), r, 0.06, 8), (0, 0, k * 21)), ABETE)
        p.add(ruota(geo.cyl((0, 0, z + h * 0.42), (0, 0, z + h * 1.04), r * 0.66, 0.05, 8), (0, 0, k * 21)), NEVE)
    p.collider((0, 0, 1.6), (0.7, 0.7, 3.2))
    return p


def guglia():
    """Lame di ghiaccio che spuntano dalla neve."""
    p = Pezzo('guglia', 'pietra', 12, ombra=0.62)
    for x, y, h, r, rx, ry in ((0, 0, 4.6, 0.95, 4, -5), (0.95, 0.35, 3.0, 0.62, -7, 14), (-0.85, 0.3, 2.5, 0.6, 5, -17), (0.15, -0.85, 1.9, 0.5, 18, 3), (-0.4, 0.95, 1.6, 0.45, -18, -6)):
        b = geo.cyl((x, y, -0.2), (x, y, h * 0.72), r, r * 0.72, 6)
        p.add(ruota(b, (rx, ry, h * 31), (x, y, 0)), GHIACCIO)
        b = geo.cyl((x, y, h * 0.72), (x, y, h), r * 0.72, 0.02, 6)
        p.add(ruota(b, (rx, ry, h * 31), (x, y, 0)), NEVE2)
    p.roccia((0, 0, 0.05), 1.7, NEVE, 3, (1, 0.9, 0.26))
    p.collider((0, 0, 1.6), (1.7, 1.5, 3.4)); p.collider((0.95, 0.35, 1.1), (1.0, 1.0, 2.2)); p.collider((-0.9, 0.3, 0.9), (1.0, 1.0, 1.9))
    return p


def arco_ghiaccio():
    """Porta naturale nel ghiaccio: si passa sotto e si può camminare sopra."""
    p = Pezzo('arco_ghiaccio', 'pietra', 13, ombra=0.7)
    for k in range(9):
        a = math.pi * k / 8
        x, z = math.cos(a) * 3.5, math.sin(a) * 3.3 + 0.35
        p.roccia((x, 0, z), 1.12, GHIACCIO if k % 2 else NEVE2, k, (1, 1.15, 0.95), 0.2)
    p.roccia((0, 0, 4.25), 1.6, NEVE, 21, (1.8, 0.95, 0.34), 0.15)
    for s in (-1, 1):
        p.collider((s * 3.55, 0, 1.4), (1.7, 2.1, 2.9)); p.collider((s * 2.6, 0, 3.15), (1.7, 2.0, 1.3), (0, s * 38, 0))
    p.collider((0, 0, 4.0), (3.6, 2.1, 1.2))
    return p


def rifugio():
    """Rifugio di montagna: tetto rosso carico di neve."""
    p = Pezzo('rifugio', 'legno', 14)
    p.box(-2.4, 2.4, -1.9, 1.9, 0, 0.5, PIETRA_V2, 0.06)
    for k in range(6):
        p.box(-2.25, 2.25, -1.75, 1.75, 0.5 + k * 0.38, 0.86 + k * 0.38, LEGNO_N if k % 2 else '#9c6a47', 0.05)
    p.collider((0, 0, 1.4), (4.7, 3.7, 2.8))
    for s in (-1, 1):
        p.add(geo.box((0, s * 1.13, 3.55), (5.4, 2.75, 0.2), 0.05, rot=(-s * 36, 0, 0)), ROSSO_N)
        p.add(geo.box((0, s * 1.2, 3.76), (5.2, 2.45, 0.24), 0.09, rot=(-s * 36, 0, 0)), NEVE)
        p.collider((0, s * 1.13, 3.55), (5.4, 2.75, 0.4), (-s * 36, 0, 0))
        p.add(geo.prism([(-1.75, 2.75), (1.75, 2.75), (0, 4.15)], -0.1, 0.1), LEGNO_N) if False else None
        b = geo.prism([(-1.72, 2.75), (1.72, 2.75), (0, 4.1)], -0.12, 0.12)
        p.add(ruota(b, (0, 0, 90)) if s > 0 else ruota(b, (0, 0, 90)), '#9c6a47')
    for x in (-2.18, 2.18):
        b = geo.prism([(-1.72, 2.75), (1.72, 2.75), (0, 4.1)], -0.1, 0.1)
        b = ruota(b, (0, 0, 90))
        for v in b.verts:
            v.co.x += x
        p.add(b, '#9c6a47')
    p.box(-0.5, 0.5, -1.86, -1.72, 0.5, 2.45, ROSSO_N, 0.03)
    for x in (-1.55, 1.55):
        p.box(x - 0.42, x + 0.42, -1.85, -1.74, 1.25, 2.1, NEVE2, 0.02)
        p.box(x - 0.34, x + 0.34, -1.88, -1.8, 1.33, 2.02, '*sole', 0.0)
    p.box(1.2, 1.8, 0.4, 1.0, 3.2, 5.1, PIETRA_V2, 0.05)
    p.box(1.12, 1.88, 0.32, 1.08, 5.0, 5.2, NEVE, 0.05)
    return p


def cumulo():
    """Muretto di neve compatta: riparo basso."""
    p = Pezzo('cumulo', 'sabbia', 15, ombra=0.8)
    for k, x in enumerate((-1.25, -0.42, 0.42, 1.25)):
        p.box(x - 0.44, x + 0.44, -0.36, 0.36, 0, 0.62, NEVE2 if k % 2 else NEVE, 0.1)
    for k, x in enumerate((-0.85, 0, 0.85)):
        p.box(x - 0.44, x + 0.44, -0.32, 0.32, 0.6, 1.15, NEVE if k % 2 else NEVE2, 0.1)
    p.collider((0, 0, 0.56), (3.4, 0.72, 1.12))
    return p


# ------------------------------------------------------------------ Scirocco

def casa():
    """Casa di terra con scala esterna: il tetto è una postazione."""
    p = Pezzo('casa', 'pietra', 21)
    p.box(-2.7, 2.7, -2.4, 2.4, 0, 3.1, INTONACO, 0.16, taper=(0.96, 0.96))
    p.collider((0, 0, 1.55), (5.3, 4.7, 3.1))
    p.box(-2.62, 2.62, -2.34, 2.34, 3.05, 3.16, SABBIA, 0.03)
    for a, b in (((-2.62, -2.34), (2.62, -2.0)), ((-2.62, 2.0), (2.62, 2.34)), ((-2.62, -2.34), (-2.28, 2.34))):
        p.box(a[0], b[0], a[1], b[1], 3.1, 3.85, INTONACO, 0.08, solido=True)
    p.box(2.28, 2.62, -2.34, 0.6, 3.1, 3.85, INTONACO, 0.08, solido=True)
    # scala sul fianco destro
    for k in range(9):
        p.box(2.65, 3.95, -2.55 + k * 0.46, 1.7, 0.0 + k * 0.345, 0.345 + k * 0.345, SABBIA if k % 2 else INTONACO, 0.03)
    p.collider((3.3, -0.45, 1.42), (1.3, 5.1, 0.3), (36.9, 0, 0)); p.collider((3.3, 1.65, 1.5), (1.3, 1.3, 3.1))
    p.box(-0.65, 0.65, -2.52, -2.3, 0, 2.15, TEAL, 0.05)
    p.box(-0.82, 0.82, -2.56, -2.32, 2.15, 2.4, ARENARIA2, 0.05)
    for x in (-1.75, 1.75):
        p.box(x - 0.38, x + 0.38, -2.5, -2.3, 1.2, 2.0, BASALTO2, 0.03)
        p.box(x - 0.45, x + 0.45, -2.62, -2.36, 2.0, 2.12, TEAL, 0.02)
    for x in (-2.0, -1.0, 0, 1.0, 2.0):  # travi
        p.add(geo.cyl((x, -2.75, 2.75), (x, -2.2, 2.75), 0.09, None, 6), TRONCO)
    p.box(-2.0, 2.0, -3.9, -2.5, 2.42, 2.5, STOFFA, 0.02, rot=(9, 0, 0))
    for x in (-1.9, 1.9):
        p.add(geo.cyl((x, -3.8, 0), (x, -3.8, 2.35), 0.06, None, 6), TRONCO)
    return p


def palma():
    p = Pezzo('palma', 'legno', 22, ombra=0.8)
    pts = [Vector((0.0, 0, 0)), Vector((0.12, 0, 1.3)), Vector((0.38, 0.05, 2.6)), Vector((0.8, 0.1, 3.9)), Vector((1.35, 0.12, 5.1))]
    for k, (a, b) in enumerate(zip(pts, pts[1:])):
        p.add(geo.cyl(a, b + (b - a) * 0.04, 0.27 - k * 0.035, 0.21 - k * 0.03, 7), TRONCO if k % 2 else '#94694a')
    top = pts[-1]
    for k in range(9):
        a = k * 2 * math.pi / 9 + 0.2
        p.add(foglia(top, (math.cos(a), math.sin(a), 0.55 if k % 2 else 0.25), 2.7, 0.75, 1.25, 5), PALMA if k % 2 else '#7bbf4a')
    for a in (0.4, 2.3, 4.5):
        p.add(geo.sphere(top + Vector((math.cos(a) * 0.26, math.sin(a) * 0.26, -0.2)), (0.17, 0.17, 0.19), 7, 5), MIELE)
    p.collider((0.2, 0, 1.6), (0.75, 0.55, 3.2))
    return p


def cactus():
    p = Pezzo('cactus', 'legno', 23, ombra=0.8)
    V1, V2 = '#4f9a5a', '#3f8450'
    p.add(geo.cyl((0, 0, 0), (0, 0, 2.7), 0.34, 0.3, 8), V1); p.add(geo.sphere((0, 0, 2.7), (0.3, 0.3, 0.32), 8, 6), V1)
    for s, z, h in ((1, 1.15, 1.1), (-1, 1.65, 0.85)):
        p.add(geo.cyl((0, 0, z), (s * 0.78, 0, z), 0.2, None, 7), V2)
        p.add(geo.cyl((s * 0.78, 0, z - 0.14), (s * 0.78, 0, z + h), 0.2, 0.17, 7), V1); p.add(geo.sphere((s * 0.78, 0, z + h), (0.17, 0.17, 0.19), 7, 5), FIORE)
    p.collider((0, 0, 1.4), (0.7, 0.7, 2.8))
    return p


def ponte():
    """Ponte di corda e assi, 12 m, tra due mesa."""
    p = Pezzo('ponte', 'legno', 24, ombra=1)
    for k in range(23):
        x = -5.75 + k * 0.523
        z = -0.42 * (1 - (x / 6) ** 2)
        p.box(x - 0.22, x + 0.22, -1.05, 1.05, z - 0.09, z, TRONCO if k % 3 else '#94694a', 0.02)
    for s in (-1, 1):
        for k in range(12):
            x0, x1 = -6 + k, -5 + k
            z0, z1 = -0.42 * (1 - (x0 / 6) ** 2), -0.42 * (1 - (x1 / 6) ** 2)
            p.add(geo.cyl((x0, s * 1.05, z0 + 0.95), (x1, s * 1.05, z1 + 0.95), 0.05, None, 5), SABBIA)
            p.add(geo.cyl((x0, s * 1.05, z0 - 0.05), (x0, s * 1.05, z0 + 0.95), 0.035, None, 5), SABBIA)
        for x in (-6.1, 6.1):
            p.add(geo.cyl((x, s * 1.1, -0.6), (x, s * 1.1, 1.35), 0.13, None, 7), TRONCO)
    for k in range(6):
        x = -5 + k * 2
        z0, z1 = -0.42 * (1 - ((x - 1) / 6) ** 2), -0.42 * (1 - ((x + 1) / 6) ** 2)
        p.collider((x, 0, (z0 + z1) / 2 - 0.09), (2.06, 2.15, 0.18), (0, -math.degrees(math.atan2(z1 - z0, 2)), 0))
    return p


def tenda():
    p = Pezzo('tenda', 'legno', 25, ombra=0.9)
    for x in (-1.7, 1.7):
        for y in (-1.1, 1.1):
            p.add(geo.cyl((x, y, 0), (x, y, 2.5 if y > 0 else 2.15), 0.07, None, 6), TRONCO)
    for k in range(6):
        x = -1.75 + k * 0.7
        p.box(x - 0.35, x + 0.35, -1.45, 1.35, 2.35, 2.42, STOFFA if k % 2 else INTONACO, 0.01, rot=(8.5, 0, 0))
        p.add(geo.prism([(x - 0.35, 2.13), (x + 0.35, 2.13), (x, 1.78)], -1.47, -1.42), STOFFA if k % 2 else INTONACO)
    p.box(-1.6, 1.6, -0.75, -0.05, 0, 0.95, ARENARIA2, 0.05, solido=True)
    p.box(-1.7, 1.7, -0.85, 0.05, 0.95, 1.05, TRONCO, 0.03)
    for x, c in ((-1.1, MIELE), (-0.35, TEAL), (0.4, STOFFA), (1.1, PALMA)):
        p.add(geo.sphere((x, -0.4, 1.2), (0.26, 0.24, 0.2), 8, 5), c)
    p.collider((0, 0, 2.38), (4.2, 2.8, 0.16), (8.5, 0, 0))
    return p


def pinnacolo():
    """Roccia a strati scolpita dal vento."""
    p = Pezzo('pinnacolo', 'pietra', 26, ombra=0.72)
    z = 0
    for k, (r, h) in enumerate(((1.7, 0.9), (1.35, 0.7), (1.55, 0.6), (1.05, 0.9), (1.25, 0.5), (0.85, 0.8), (1.15, 0.7))):
        p.add(ruota(geo.cyl((0.08 * k, 0, z), (0.08 * k, 0.03 * k, z + h), r, r * 0.92, 9), (0, 0, k * 17)), (ARENARIA, ARENARIA2, SABBIA)[k % 3])
        z += h
    p.collider((0.2, 0, 2.5), (2.2, 2.2, 5.0)); p.collider((0, 0, 1), (2.2, 2.2, 2.0), (0, 0, 45))
    return p


def anfore():
    p = Pezzo('anfore', 'pietra', 27)
    for x, y, k, c in ((-0.45, 0, 1.15, ARENARIA), (0.5, 0.15, 0.9, TEAL), (0.05, -0.5, 0.7, ARENARIA2)):
        prof = ((0.16, 0), (0.4, 0.35), (0.42, 0.6), (0.2, 0.95), (0.25, 1.1))
        for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
            p.add(geo.cyl((x, y, z0 * k), (x, y, z1 * k), r0 * k, r1 * k, 9), c)
    p.collider((0, -0.1, 0.55), (1.7, 1.2, 1.1))
    return p


# ------------------------------------------------------------------ Ponente

def tempio():
    """Tempio a gradoni: scale sui quattro lati, in cima un altare. 13 m di base, 7,2 di altezza."""
    p = Pezzo('tempio', 'pietra', 31, ombra=0.8)
    liv = ((6.6, 0, 1.8), (5.0, 1.8, 3.6), (3.4, 3.6, 5.4), (2.0, 5.4, 6.2))
    for k, (r, z0, z1) in enumerate(liv):
        p.box(-r, r, -r, r, z0, z1 - 0.28, PIETRA_V if k % 2 else PIETRA_V2, 0.1, solido=False)
        p.box(-r - 0.12, r + 0.12, -r - 0.12, r + 0.12, z1 - 0.3, z1, MUSCHIO if k in (0, 2) else PIETRA_V, 0.07)
        p.collider((0, 0, (z0 + z1) / 2), (2 * r + 0.1, 2 * r + 0.1, z1 - z0))
        n = int(r * 1.6)
        for i in range(n):  # blocchi in rilievo
            for s in (-1, 1):
                t = -r + 0.7 + i * (2 * r - 1.4) / max(1, n - 1)
                if abs(t) < 1.5:
                    continue
                p.box(t - 0.32, t + 0.32, s * r - 0.07, s * r + 0.07, z0 + 0.45, z0 + 1.05, PIETRA_V2 if k % 2 else PIETRA_V, 0.03)
                p.box(s * r - 0.07, s * r + 0.07, t - 0.32, t + 0.32, z0 + 0.45, z0 + 1.05, PIETRA_V2 if k % 2 else PIETRA_V, 0.03)
    # scalinate: gradini disegnati, rampa liscia per camminare
    corsa, alt = 6.6 + 1.5 - 2.0, 6.2
    for g in range(4):
        for i in range(18):
            t0 = i / 18
            y0 = -(8.1 - corsa * t0)
            b = geo.box((0, (y0 - 2.0) / 2, alt * (t0 + 1 / 36)), (2.3, abs(y0) - 2.0, alt / 18), 0.0)
            p.add(ruota(b, (0, 0, 90 * g)), PIETRA_V if i % 2 else MARMO2)
        for s in (-1, 1):
            b = geo.box((s * 1.32, -5.05, 3.25), (0.34, math.hypot(corsa, alt), 0.5), 0.05, rot=(math.degrees(math.atan2(alt, corsa)), 0, 0))
            p.add(ruota(b, (0, 0, 90 * g)), ORO if g % 2 else PIETRA_V2)
        ang = math.degrees(math.atan2(alt, corsa))
        c = Vector((0, -(8.1 + 2.0) / 2 + 0.12, alt / 2 - 0.12))
        c.rotate(geo.rot_matrix((0, 0, 90 * g)).to_3x3())
        r = (geo.rot_matrix((0, 0, 90 * g)) @ geo.rot_matrix((ang, 0, 0))).to_euler('XYZ')
        p.collider(c, (2.4, math.hypot(corsa, alt) + 0.2, 0.3), tuple(math.degrees(a) for a in r))
    # altare
    for x in (-1.45, 1.45):
        for y in (-1.45, 1.45):
            p.add(geo.cyl((x, y, 6.2), (x, y, 8.3), 0.26, 0.22, 7), MARMO2)
            p.collider((x, y, 7.3), (0.5, 0.5, 2.2))
    p.box(-2.0, 2.0, -2.0, 2.0, 8.3, 8.6, PIETRA_V2, 0.08); p.box(-1.5, 1.5, -1.5, 1.5, 8.6, 8.95, MUSCHIO, 0.1)
    p.collider((0, 0, 8.55), (4.0, 4.0, 0.6))
    p.add(geo.cyl((0, 0, 6.2), (0, 0, 6.75), 0.5, 0.38, 8), ORO)
    p.add(geo.sphere((0, 0, 7.1), (0.34, 0.34, 0.42), 6, 5), '*verde')
    p.collider((0, 0, 6.6), (0.9, 0.9, 0.9))
    return p


def grande_albero():
    """Albero gigante con una piattaforma di legno a 6 m."""
    p = Pezzo('grande_albero', 'legno', 32, ombra=0.7)
    p.add(geo.cyl((0, 0, 0), (0, 0, 3.4), 1.35, 0.95, 9), TRONCO); p.add(geo.cyl((0, 0, 3.4), (0, 0, 10.5), 0.95, 0.6, 9), '#8a5f40')
    for k in range(6):
        a = k * math.pi / 3 + 0.3
        p.add(geo.cyl((math.cos(a) * 0.8, math.sin(a) * 0.8, 1.5), (math.cos(a) * 2.5, math.sin(a) * 2.5, -0.2), 0.42, 0.2, 6), TRONCO)
        p.collider((math.cos(a) * 1.7, math.sin(a) * 1.7, 0.35), (0.7, 0.7, 0.8), (0, 0, math.degrees(a)))
    p.collider((0, 0, 5), (1.75, 1.75, 10.4))
    # piattaforma ad anello, un lato senza ringhiera
    for k in range(12):
        a = k * math.pi / 6
        p.add(ruota(geo.box((2.15, 0, 5.92), (2.7, 1.62, 0.16), 0.03, taper=None), (0, 0, math.degrees(a))), '#a9784f' if k % 2 else TRONCO)
        if k not in (0, 1, 11):
            x, y = math.cos(a) * 3.35, math.sin(a) * 3.35
            p.add(ruota(geo.box((x, y, 6.42), (0.14, 1.7, 0.85), 0.04), (0, 0, math.degrees(a)), (x, y, 6.42)), LEGNO_N if k % 2 else TRONCO)
            p.collider((x, y, 6.42), (0.2, 1.78, 0.9), (0, 0, math.degrees(a)))
    p.ottagono(5.9, 3.3, 0.2)
    for k in range(4):
        a = k * math.pi / 2 + 0.7
        p.add(geo.cyl((math.cos(a) * 0.7, math.sin(a) * 0.7, 4.4), (math.cos(a) * 2.7, math.sin(a) * 2.7, 5.85), 0.13, None, 6), TRONCO)
        p.add(geo.cyl((0, 0, 8.6), (math.cos(a) * 3.0, math.sin(a) * 3.0, 10.4), 0.3, 0.15, 6), '#8a5f40')
    for x, y, z, r, c in ((0, 0, 12.0, 2.9, FOGLIA1), (2.7, 1.8, 10.9, 2.2, FOGLIA2), (-2.4, 2.2, 11.2, 2.3, FOGLIA1), (-2.2, -2.3, 10.8, 2.1, FOGLIA2), (2.4, -2.2, 11.3, 2.3, FOGLIA1), (0.3, 0.4, 13.7, 2.0, FOGLIA2)):
        p.roccia((x, y, z), r, c, int(z * 7 + x), (1, 1, 0.68), 0.16)
    for k in range(7):  # liane
        a = k * 0.93
        x, y = math.cos(a) * 3.1, math.sin(a) * 3.1
        p.add(geo.cyl((x, y, 10.6), (x, y, 7.4 + (k % 3) * 0.7), 0.05, 0.03, 5), FOGLIA2)
    return p


def felce():
    p = Pezzo('felce', 'pianta', 33, ombra=0.75)
    for k in range(9):
        a = k * 2 * math.pi / 9
        p.add(foglia((0, 0, 0.1), (math.cos(a), math.sin(a), 1.0 if k % 2 else 0.7), 1.35 + 0.25 * (k % 3), 0.42, 1.3, 4), FOGLIA2 if k % 2 else FOGLIA1)
    return p


def fiorone():
    p = Pezzo('fiorone', 'pianta', 34, ombra=0.8)
    p.add(geo.cyl((0, 0, 0), (0.1, 0, 1.7), 0.09, 0.07, 6), FOGLIA1)
    for k in range(6):
        a = k * math.pi / 3
        p.add(foglia((0.1, 0, 1.7), (math.cos(a), math.sin(a), 0.5), 0.75, 0.55, 0.5, 3, 0.03), FIORE if k % 2 else '#ff8fb8')
    p.add(geo.sphere((0.1, 0, 1.78), (0.2, 0.2, 0.17), 8, 5), ORO)
    for a in (0.5, 2.7, 4.4):
        p.add(foglia((0.02, 0, 0.35), (math.cos(a), math.sin(a), 0.45), 0.95, 0.4, 0.9, 4), FOGLIA2)
    return p


def rovina():
    """Muro spezzato e coperto di muschio: riparo alto e basso."""
    p = Pezzo('rovina', 'pietra', 35)
    for x0, x1, h in ((-2.2, -1.1, 2.6), (-1.1, 0.1, 2.0), (0.1, 1.2, 1.15), (1.2, 2.2, 0.8)):
        z = 0
        k = 0
        while z < h - 0.05:
            d = min(0.52, h - z)
            p.box(x0 + 0.01, x1 - 0.01, -0.36 + 0.03 * (k % 2), 0.36 - 0.03 * (k % 2), z, z + d - 0.02, PIETRA_V if (k + int(x0 * 3)) % 2 else PIETRA_V2, 0.05)
            z += d
            k += 1
        p.box(x0, x1, -0.4, 0.4, h - 0.04, h + 0.12, MUSCHIO, 0.05)
        p.collider(((x0 + x1) / 2, 0, h / 2), (x1 - x0, 0.74, h))
    return p


def volto():
    """Grande volto di pietra che soffia: la sua bocca è un riparo."""
    p = Pezzo('volto', 'pietra', 36, ombra=0.72)
    p.box(-1.4, 1.4, -0.9, 1.0, 0, 3.5, PIETRA_V, 0.3, taper=(0.86, 0.9)); p.collider((0, 0.05, 1.75), (2.7, 1.9, 3.5))
    p.box(-1.55, 1.55, -1.05, 1.1, 2.95, 3.6, PIETRA_V2, 0.15); p.box(-1.2, 1.2, -0.7, 0.8, 3.6, 4.2, MUSCHIO, 0.2)
    p.box(-0.24, 0.24, -1.35, -0.8, 1.55, 2.6, PIETRA_V2, 0.1)
    for s in (-1, 1):
        p.box(s * 0.72 - 0.33, s * 0.72 + 0.33, -1.02, -0.85, 2.2, 2.62, BASALTO2, 0.05); p.box(s * 0.72 - 0.13, s * 0.72 + 0.13, -1.06, -0.95, 2.3, 2.54, '*verde', 0.0)
        p.box(s * 1.55 - 0.2, s * 1.55 + 0.2, -0.4, 0.4, 1.4, 2.6, PIETRA_V2, 0.1)
    p.add(geo.cyl((0, -0.8, 0.95), (0, -1.12, 0.95), 0.52, 0.42, 10), PIETRA_V2); p.add(geo.cyl((0, -1.0, 0.95), (0, -1.14, 0.95), 0.27, None, 10), BASALTO2)
    return p


def bambu():
    p = Pezzo('bambu', 'pianta', 37, ombra=0.8)
    for k in range(7):
        a = k * 2.4
        r = 0.12 + 0.09 * k
        x, y, h = math.cos(a) * r, math.sin(a) * r, 3.4 + (k * 37 % 5) * 0.45
        for i in range(5):
            p.add(geo.cyl((x + i * 0.03 * math.cos(a), y + i * 0.03 * math.sin(a), h * i / 5), (x + (i + 1) * 0.03 * math.cos(a), y + (i + 1) * 0.03 * math.sin(a), h * (i + 1) / 5 - 0.03), 0.085, 0.075, 6), '#a8c74e' if i % 2 else '#8fb343')
        for b in (0.0, 2.1, 4.2):
            p.add(foglia((x + 0.12 * math.cos(a), y + 0.12 * math.sin(a), h * 0.95), (math.cos(a + b), math.sin(a + b), 0.2), 0.95, 0.24, 1.1, 3), FOGLIA2)
    p.collider((0, 0, 1.6), (0.9, 0.9, 3.2))
    return p


# ------------------------------------------------------------------ Levante

def basalto():
    """Colonne esagonali di altezze diverse: scala naturale e riparo."""
    p = Pezzo('basalto', 'pietra', 41, ombra=0.6)
    r = 0.62
    for q, s, h in ((0, 0, 3.1), (1, 0, 2.3), (-1, 0, 2.6), (0, 1, 1.7), (0, -1, 3.5), (1, -1, 1.35), (-1, 1, 1.05), (2, -1, 0.7), (-2, 1, 0.55), (1, 1, 0.8)):
        x, y = r * 1.74 * (q + s / 2), r * 1.5 * s
        p.add(ruota(geo.cyl((x, y, -0.3), (x, y, h), r, r * 0.97, 6), (0, 0, 30), (x, y, 0)), BASALTO if (q + s) % 2 else BASALTO2)
        p.add(ruota(geo.cyl((x, y, h), (x, y, h + 0.05), r * 0.86, None, 6), (0, 0, 30), (x, y, 0)), '#6b6272')
        p.collider((x, y, h / 2 - 0.1), (1.0, 1.0, h + 0.2))
    return p


def fucina():
    """Officina di lamiera addossata al vulcano, con la ciminiera."""
    p = Pezzo('fucina', 'ferro', 42)
    p.box(-3.0, 3.0, -2.2, 2.2, 0, 3.3, METALLO2, 0.08); p.collider((0, 0, 1.65), (6.0, 4.4, 3.3))
    for k in range(12):
        x = -2.75 + k * 0.5
        for y in (-2.26, 2.26):
            p.box(x - 0.08, x + 0.08, y - 0.05, y + 0.05, 0.3, 3.1, METALLO, 0.01)
    p.box(-3.15, 3.15, -2.35, 2.35, 3.3, 3.5, RUGGINE, 0.05); p.collider((0, 0, 3.4), (6.3, 4.7, 0.2))
    p.box(-0.95, 0.95, -2.42, -2.2, 0, 2.5, BASALTO2, 0.05); p.box(-0.72, 0.72, -2.46, -2.3, 0.15, 1.6, '*lava', 0.0)
    for k in range(6):
        p.box(-1.05 + k * 0.42 - 0.13, -1.05 + k * 0.42 + 0.13, -2.5, -2.38, 2.5, 2.78, ALLARME if k % 2 else GOMMA, 0.0)
    p.add(geo.cyl((1.9, 0.9, 3.4), (1.9, 0.9, 7.6), 0.62, 0.48, 10), RUGGINE); p.add(geo.cyl((1.9, 0.9, 7.4), (1.9, 0.9, 7.75), 0.62, None, 10), METALLO2); p.collider((1.9, 0.9, 5.5), (1.1, 1.1, 4.4))
    p.add(geo.cyl((-1.9, 0.6, 3.5), (-1.9, 0.6, 4.6), 0.8, None, 10), METALLO); p.collider((-1.9, 0.6, 4.05), (1.45, 1.45, 1.1))
    for y in (-1.2, -0.4):
        p.add(geo.cyl((3.0, y, 2.4), (3.5, y, 2.4), 0.16, None, 7), METALLO); p.add(geo.cyl((3.5, y, 2.5), (3.5, y, 0), 0.16, None, 7), METALLO)
    p.collider((3.4, -0.8, 1.25), (0.5, 1.3, 2.5))
    # scala a pioli massiccia: casse a gradino sul lato
    for k, h in enumerate((0.45, 0.9, 1.35, 1.8, 2.25, 2.7, 3.15)):
        p.box(-3.95, -3.0, 2.2 - 0.66 * k - 0.66, 2.2 - 0.66 * k, 0, h, METALLO if k % 2 else ALLARME, 0.04)
    p.collider((-3.48, -0.11, 1.42), (0.95, 5.6, 0.3), (-34.3, 0, 0))
    return p


def passerella():
    """Passerella di ferro, 8 m, per scavalcare la lava."""
    p = Pezzo('passerella', 'ferro', 43, ombra=1)
    p.box(-4.0, 4.0, -0.95, 0.95, -0.14, 0, METALLO2, 0.02, solido=True)
    for k in range(16):
        x = -3.75 + k * 0.5
        p.box(x - 0.17, x + 0.17, -0.85, 0.85, 0, 0.03, METALLO, 0.0)
    for s in (-1, 1):
        for x in (-3.9, -1.95, 0, 1.95, 3.9):
            p.add(geo.cyl((x, s * 0.9, 0), (x, s * 0.9, 0.95), 0.04, None, 6), ALLARME)
        p.add(geo.cyl((-3.9, s * 0.9, 0.95), (3.9, s * 0.9, 0.95), 0.05, None, 6), ALLARME); p.add(geo.cyl((-3.9, s * 0.9, 0.5), (3.9, s * 0.9, 0.5), 0.03, None, 6), METALLO)
        for x in (-3.4, 3.4):
            p.box(x - 0.15, x + 0.15, s * 0.8 - 0.1, s * 0.8 + 0.1, -2.6, -0.1, METALLO2, 0.02)
    return p


def container():
    p = Pezzo('container', 'ferro', 44)
    p.box(-2.4, 2.4, -1.15, 1.15, 0, 2.35, RUGGINE, 0.05, solido=True)
    for k in range(11):
        x = -2.15 + k * 0.43
        for y in (-1.19, 1.19):
            p.box(x - 0.09, x + 0.09, y - 0.05, y + 0.05, 0.22, 2.12, '#c8683c', 0.01)
    for x in (-2.4, 2.4):
        for y in (-1.15, 1.15):
            p.box(x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, 2.4, METALLO2, 0.02)
    p.box(-2.45, -2.36, -0.95, 0.95, 0.25, 2.1, ALLARME, 0.02)
    return p


def cristalli():
    """Cristalli di fuoco: illuminano, e fermano i colpi."""
    p = Pezzo('cristalli', 'pietra', 45, ombra=1)
    for x, y, h, r, rx, ry in ((0, 0, 2.0, 0.34, 3, -6), (0.5, 0.2, 1.35, 0.25, -6, 22), (-0.45, 0.15, 1.1, 0.24, 4, -26), (0.1, -0.45, 0.85, 0.2, 28, 5)):
        b = geo.cyl((x, y, 0), (x, y, h * 0.75), r, r * 0.85, 6); p.add(ruota(b, (rx, ry, 0), (x, y, 0)), '*lava')
        b = geo.cyl((x, y, h * 0.75), (x, y, h), r * 0.85, 0.02, 6); p.add(ruota(b, (rx, ry, 0), (x, y, 0)), '*sole')
    p.roccia((0, 0, 0), 0.95, BASALTO2, 4, (1, 0.9, 0.35))
    p.collider((0, 0, 0.8), (1.0, 0.8, 1.6))
    return p


# ------------------------------------------------------------------ rocce per tutti e cielo

def masso(nome, c1, c2, seme):
    p = Pezzo(nome, 'pietra', seme, ombra=0.66)
    p.roccia((0, 0, 0.55), 1.35, c1, seme, (1.15, 0.9, 0.8)); p.roccia((0.95, 0.5, 0.25), 0.75, c2, seme + 3, (1, 1, 0.8)); p.roccia((-0.2, 0.05, 1.25), 0.72, c2, seme + 7, (1.3, 0.95, 0.5))
    p.collider((0, 0, 0.75), (2.3, 1.75, 1.6)); p.collider((1.0, 0.5, 0.35), (1.1, 1.1, 0.8))
    return p


def isolotto(nome, sopra, orlo, sotto, seme, albero=None):
    """Isolotti lontani che galleggiano attorno: solo da guardare."""
    p = Pezzo(nome, 'cielo', seme, ombra=1)
    p.roccia((0, 0, 0), 6, sopra, seme, (1.25, 1, 0.16), 0.2); p.roccia((0, 0, -0.9), 5.6, orlo, seme + 1, (1.25, 1, 0.24), 0.25)
    for k, (r, z, s) in enumerate(((4.4, -2.6, 0.5), (3.1, -5.2, 0.8), (1.8, -8.2, 1.4))):
        p.roccia((0.3 * k, 0.2 * k, z), r, sotto, seme + 3 + k, (1.15, 1, s), 0.35)
    if albero:
        for x, y, k in ((1.5, 0.8, 1.0), (-2.2, -0.6, 0.75), (-0.4, 1.9, 0.6)):
            for b, c, _, v in albero().parts:
                for w in b.verts:
                    w.co = w.co * k + Vector((x, y, 0.7))
                p.add(b, c)
    return p


def TUTTI():
    return [
        torre(), segnavento(), muretto(), soffio(),
        stendardo('stendardo_n', GHIACCIO2, NEVE), stendardo('stendardo_s', STOFFA, MIELE), stendardo('stendardo_o', FOGLIA1, FOGLIA2), stendardo('stendardo_e', BASALTO, ALLARME),
        cassa('cassa_n', GHIACCIO2, NEVE), cassa('cassa_s', ARENARIA, TRONCO), cassa('cassa_o', '#a9784f', MUSCHIO), cassa('cassa_e', METALLO2, ALLARME),
        abete(), guglia(), arco_ghiaccio(), rifugio(), cumulo(),
        casa(), palma(), cactus(), ponte(), tenda(), pinnacolo(), anfore(),
        tempio(), grande_albero(), felce(), fiorone(), rovina(), volto(), bambu(),
        basalto(), fucina(), passerella(), container(), cristalli(),
        masso('masso_n', '#c9dbe6', NEVE, 51), masso('masso_s', ARENARIA, SABBIA, 52), masso('masso_o', PIETRA_V, MUSCHIO, 53), masso('masso_e', BASALTO, BASALTO2, 54),
        isolotto('isolotto_n', NEVE, NEVE2, '#8fa9ba', 61, abete), isolotto('isolotto_s', SABBIA, ARENARIA, ARENARIA2, 62, palma),
        isolotto('isolotto_o', MUSCHIO, FOGLIA1, PIETRA_V2, 63, bambu), isolotto('isolotto_e', BASALTO, BASALTO2, '#26222c', 64, cristalli),
    ]
