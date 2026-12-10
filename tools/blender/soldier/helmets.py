"""
Elmetti delle tre fazioni, costruiti come solidi di rotazione con profilo
che cambia con l'angolo (davanti / lati / dietro). Nessuna insegna o decalcomania.

  M1 (USA)          cupola tonda e bassa, tesa corta quasi uniforme
  Stahlhelm (GER)   cupola profonda, visiera corta davanti, "gonna" svasata
                    che scende sui lati e sulla nuca
  SSh-40 (URSS)     cupola alta e rotonda, bordo corto leggermente svasato
"""
import math

from common import geo

SEGS = 28


def _blend(theta, front, side, back):
    """Interpola un valore tra davanti (theta=0), lato (90°) e dietro (180°)."""
    c = math.cos(theta)
    if c >= 0:
        return side + (front - side) * c ** 1.5
    return side + (back - side) * (-c) ** 1.2


def _dome(rx, ry, h, steps, theta, phi_max=math.pi / 2):
    """Profilo di una cupola ellissoidale: dalla sommità fino a phi_max."""
    # raggio nella direzione theta di un'ellisse rx (lati) / ry (davanti-dietro)
    r_dir = 1.0 / math.sqrt((math.sin(theta) / rx) ** 2 + (math.cos(theta) / ry) ** 2)
    pts = []
    for i in range(steps + 1):
        phi = phi_max * i / steps
        pts.append((r_dir * math.sin(phi), h * math.cos(phi)))
    return pts, r_dir


def m1_profile(theta):
    pts, r = _dome(0.14, 0.154, 0.118, 7, theta, math.radians(90))
    rim_drop = _blend(theta, 0.01, 0.022, 0.012)
    z_end = pts[-1][1]
    pts.append((r + 0.004, z_end - rim_drop))
    pts.append((r + 0.022, z_end - rim_drop - 0.006))  # tesa larga e piatta
    return pts


def stahlhelm_profile(theta):
    pts, r = _dome(0.13, 0.148, 0.112, 7, theta, math.radians(88))
    z = pts[-1][1]
    depth = _blend(theta, 0.02, 0.1, 0.105)      # quanto scende la "gonna"
    flare = _blend(theta, 0.04, 0.032, 0.045)    # quanto si apre verso l'esterno
    # tratto verticale, gradino caratteristico, poi svasatura
    pts.append((r + 0.004, z - depth * 0.45))
    pts.append((r + 0.008, z - depth * 0.55))
    pts.append((r + flare, z - depth))
    return pts


def ssh40_profile(theta):
    # cupola alta, fianchi che scendono quasi dritti, bordo corto appena svasato
    pts, r = _dome(0.134, 0.146, 0.15, 8, theta, math.radians(100))
    z = pts[-1][1]
    depth = _blend(theta, 0.012, 0.04, 0.035)
    pts.append((r - 0.002, z - depth * 0.7))
    pts.append((r + 0.008, z - depth))
    return pts


# posizione dell'elmetto rispetto allo scheletro (sopra la testa)
HELMET_CENTER = {'m1': (0, 0.004, 1.705), 'stahlhelm': (0, 0.006, 1.71), 'ssh40': (0, 0.004, 1.716)}


def build_helmet(builder, kind, mat_helmet, mat_strap, mat_metal):
    c = HELMET_CENTER[kind]
    if kind == 'm1':
        builder.add(geo.revolve(m1_profile, SEGS, 0.006, c), mat_helmet, 'head', smooth=True)
        # sottogola slacciata che pende ai lati (tipica degli americani)
        for s in (1, -1):
            builder.add(geo.box((0.128 * s, -0.01, 1.63), (0.008, 0.016, 0.1), 0.0, rot=(12, 0, 0)), mat_strap, 'head')
            builder.add(geo.box((0.128 * s, -0.022, 1.575), (0.012, 0.012, 0.012), 0.0), mat_metal, 'head')
    elif kind == 'stahlhelm':
        builder.add(geo.revolve(stahlhelm_profile, SEGS, 0.006, c), mat_helmet, 'head', smooth=True)
        # rivetti di ventilazione ai lati
        for s in (1, -1):
            builder.add(geo.sphere((0.118 * s, 0.006, c[2] + 0.045), (0.008, 0.008, 0.008), 6, 4), mat_helmet, 'head', smooth=True)
        # sottogola allacciata sotto il mento
        for s in (1, -1):
            builder.add(geo.box((0.105 * s, -0.035, 1.6), (0.007, 0.014, 0.12), 0.0, rot=(-20, 0, 18 * s)), mat_strap, 'head')
    elif kind == 'ssh40':
        builder.add(geo.revolve(ssh40_profile, SEGS, 0.006, c), mat_helmet, 'head', smooth=True)
        # tre rivetti sulla cupola
        phi = math.radians(55)
        for a in (90, 180, 270):
            t = math.radians(a)
            r_dir = 1.0 / math.sqrt((math.sin(t) / 0.134) ** 2 + (math.cos(t) / 0.146) ** 2)
            rr, zz = r_dir * math.sin(phi), 0.15 * math.cos(phi)
            x, y = math.sin(t) * rr + c[0], -math.cos(t) * rr + c[1]
            builder.add(geo.sphere((x, y, c[2] + zz), (0.007, 0.007, 0.007), 6, 4), mat_helmet, 'head', smooth=True)
        for s in (1, -1):
            builder.add(geo.box((0.11 * s, -0.03, 1.6), (0.007, 0.014, 0.12), 0.0, rot=(-15, 0, 15 * s)), mat_strap, 'head')
    else:
        raise ValueError(kind)
