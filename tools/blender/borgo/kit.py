"""
Base comune per i moduli del borgo: materiali e classe `Module`.

Un Module raccoglie la geometria (Builder) e, separatamente, le scatole di
collisione semplici. Le collisioni NON vengono dalla mesh: le scriviamo noi,
così restano poche e leggere.

Assi (Blender): X lungo il muro, +Z in alto, -Y = esterno dell'edificio.
"""
import json
import math
from pathlib import Path

from mathutils import Euler, Vector

from common import geo

ROOT = Path(__file__).resolve().parents[3]
KIT = json.loads((ROOT / 'shared' / 'src' / 'maps' / 'borgo' / 'kit.json').read_text())

C = KIT['cell']
H = KIT['floorHeight']
T = KIT['wallThickness']

# metri coperti da una ripetizione della texture
UV_TILES = {
    'plaster': 4.0, 'plaster_in': 2.0, 'stone': 2.0, 'brick': 1.0, 'roof': 2.0, 'wood': 2.0,
    'shutter': 1.2, 'cobble': 2.0, 'rubble': 2.0, 'burlap': 1.0, 'paint': 2.0, 'burnt': 2.0,
    'foliage': 2.0, 'concrete': 2.0, 'granite': 2.0, 'slate': 2.0, 'dirt': 3.0, 'sand': 3.0,
}

_MATS = {}


def setup_materials(tex):
    """tex: {nome: (png colore, png normal o None)} da textures.generate_all."""
    spec = {
        'plaster': (0.92, 0.6), 'plaster_in': (0.95, 0.0), 'stone': (0.85, 1.0), 'brick': (0.85, 1.0),
        'roof': (0.75, 1.0), 'wood': (0.8, 0.8), 'shutter': (0.75, 0.6), 'rubble': (0.95, 1.0),
        'burlap': (0.95, 0.6), 'paint': (0.55, 0.0), 'burnt': (0.8, 0.8), 'foliage': (0.9, 0.8),
        'cobble': (0.9, 1.0), 'concrete': (0.9, 0.7), 'dirt': (0.95, 0.8), 'sand': (0.95, 0.5),
        'granite': (0.88, 1.0),
    }
    for name, (rough, nstr) in spec.items():
        if name not in tex:
            continue
        cp, npth = tex[name]
        _MATS[name] = geo.textured_material(name, cp, rough, npth if nstr > 0 else None, nstr,
                                            metallic=0.25 if name == 'paint' else 0.0)
    _MATS['metal'] = geo.make_material('metal', '#3a3a36', 0.45, 0.6)
    _MATS['dark'] = geo.make_material('dark', '#1d1a17', 0.95)
    _MATS['rubber'] = geo.make_material('rubber', '#1f1e1c', 0.85)
    _MATS['canvas'] = geo.make_material('canvas', '#6b6a4c', 0.95)
    _MATS['bronze'] = geo.make_material('bronze', '#6e5532', 0.4, 0.85)
    _MATS['olive_leaf'] = geo.make_material('olive_leaf', '#7d8a5c', 0.9)
    _MATS['glass'] = geo.make_material('glass', '#2b3238', 0.2, 0.3)
    _MATS['light'] = geo.make_material('light', '#d8d2b0', 0.3, 0.2)
    _MATS['water_dark'] = geo.make_material('water_dark', '#4b5552', 0.12, 0.1)
    _MATS['dry_grass'] = geo.make_material('dry_grass', '#8d8a55', 0.95)
    _MATS['reed'] = geo.make_material('reed', '#7b8050', 0.95)
    return _MATS


def mat(name):
    return _MATS[name]


class Module:
    def __init__(self, name, category, size=None):
        self.name = name
        self.category = category
        self.b = geo.Builder()
        self.colliders = []      # (centro, dimensioni, rotazione in gradi XYZ)
        self.size = size

    # --- geometria
    def add(self, bm, material, smooth=False):
        self.b.add(bm, mat(material), None, smooth)

    def box(self, x0, x1, y0, y1, z0, z1, material, bevel=0.0, collide=False):
        c = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        s = (x1 - x0, y1 - y0, z1 - z0)
        self.add(geo.box(c, s, bevel), material)
        if collide:
            self.collider(c, s)

    def collider(self, center, size, rot=(0, 0, 0)):
        self.colliders.append((tuple(center), tuple(size), tuple(rot)))

    def collider_aabb(self, x0, x1, y0, y1, z0, z1):
        self.collider(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0))

    def build(self):
        return self.b.build(self.name, UV_TILES)

    # --- esportazione delle collisioni nel sistema di Three.js (Y in alto)
    def colliders_threejs(self):
        out = []
        for c, s, r in self.colliders:
            q = Euler([math.radians(a) for a in r], 'XYZ').to_quaternion()
            out.append({
                'c': [round(c[0], 4), round(c[2], 4), round(-c[1], 4)],
                's': [round(s[0], 4), round(s[2], 4), round(s[1], 4)],
                'q': [round(q.x, 5), round(q.z, 5), round(-q.y, 5), round(q.w, 5)],
            })
        return out


def wall_layers(m, x0, x1, z0, z1, outer='plaster', inner='plaster_in', collide=True):
    """Tratto di muro: strato esterno + strato interno (materiali diversi)."""
    m.box(x0, x1, -T / 2, 0, z0, z1, outer)
    m.box(x0, x1, 0, T / 2, z0, z1, inner)
    if collide:
        m.collider_aabb(x0, x1, -T / 2, T / 2, z0, z1)


def rotated_box_from_line(m, p0, p1, thickness, width_x, material, collide=True, x0=0.0):
    """
    Lastra inclinata nel piano YZ: la faccia SUPERIORE va da p0=(y,z) a p1=(y,z),
    larga width_x (da x0 a x0 + width_x). Usata per falde del tetto e rampe.
    """
    (y0, z0), (y1, z1) = p0, p1
    dy, dz = y1 - y0, z1 - z0
    length = math.hypot(dy, dz)
    ang = math.degrees(math.atan2(dz, dy))
    # il centro sta mezzo spessore sotto la linea, lungo la normale (-dz, dy)/length
    center = Vector((x0 + width_x / 2, (y0 + y1) / 2 + dz / length * thickness / 2, (z0 + z1) / 2 - dy / length * thickness / 2))
    size = (width_x, length, thickness)
    m.add(geo.box(center, size, 0.0, rot=(ang, 0, 0)), material)
    if collide:
        m.collider(center, size, (ang, 0, 0))
    return center, size, ang
