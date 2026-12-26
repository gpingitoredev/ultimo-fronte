"""
Attrezzi comuni di QUATTROVENTI: colori pieni scritti nei vertici, un solo materiale per tutto.

Perché così: ogni pezzo si disegna con una chiamata sola, e lo stile è riconoscibile (tinte
piatte, spigoli smussati, leggere variazioni da faccia a faccia, basi più scure).
Le parti che brillano (lava, cristalli, lanterne) usano materiali a parte: `luce_*`.
"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
if str(HERE.parent) not in sys.path:
    sys.path.insert(0, str(HERE.parent))
from common import geo  # noqa: E402

LUCI = {'lava': ('#ff5a14', 3.2), 'ghiaccio': ('#7fe3ff', 1.1), 'verde': ('#a8ff5e', 1.8), 'sole': ('#ffc94d', 2.2), 'vento': ('#d8fff6', 1.6)}


def _colore():
    m = bpy.data.materials.get('colore')
    if m:
        return m
    m = bpy.data.materials.new('colore')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.82
    c = nt.nodes.new('ShaderNodeVertexColor')
    c.layer_name = 'Col'
    nt.links.new(c.outputs['Color'], b.inputs['Base Color'])
    return m


def _luce(nome):
    m = bpy.data.materials.get('luce_' + nome)
    if m:
        return m
    hexc, forza = LUCI[nome]
    m = geo.make_material('luce_' + nome, hexc, 0.4)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Emission Color'].default_value = geo.hex_rgba(hexc)
    b.inputs['Emission Strength'].default_value = forza
    return m


class Pezzo:
    """Un modello dell'isola: forme colorate e, a parte, poche scatole di collisione."""

    def __init__(self, nome, categoria='pietra', seme=1, ombra=0.7, var=0.07):
        self.name, self.category = nome, categoria
        self.parts, self.colliders = [], []
        self.rnd = random.Random(seme * 7919 + len(nome))
        self.ombra, self.var = ombra, var

    # --- forme
    def add(self, bm, colore, osso=None, var=None):
        self.parts.append((bm, colore, osso, self.var if var is None else var))
        return self

    def box(self, x0, x1, y0, y1, z0, z1, colore, bevel=0.04, solido=False, rot=None, taper=None):
        c, s = ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0)
        self.add(geo.box(c, s, min(bevel, min(s) * 0.4), taper, rot), colore)
        if solido:
            self.collider(c, s, rot or (0, 0, 0))

    def roccia(self, centro, raggio, colore, seme=0, schiaccia=(1, 1, 1), ruvido=0.32, suddiv=2):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=suddiv, radius=1)
        for v in bm.verts:
            n = noise.noise(v.co * 1.35 + Vector((seme * 3.7, seme * 1.9, seme)))
            v.co *= 1 + n * ruvido * 2
            v.co = Vector((v.co.x * raggio * schiaccia[0], v.co.y * raggio * schiaccia[1], v.co.z * raggio * schiaccia[2])) + Vector(centro)
        self.add(bm, colore)

    # --- collisioni (coordinate Blender)
    def ottagono(self, z, r, h):
        """Collisione di un piano rotondo: quattro assi incrociate fanno un ottagono pieno."""
        for k in range(4):
            self.collider((0, 0, z), (2 * r, 2 * r * math.tan(math.pi / 8), h), (0, 0, 45 * k))

    def collider(self, c, s, rot=(0, 0, 0)):
        self.colliders.append((tuple(c), tuple(s), tuple(rot)))

    # --- costruzione
    def build(self):
        verts, faces, cols, mats, ossa, names = [], [], [], [], [], ['colore']
        zmin = min((v.co.z for bm, *_ in self.parts for v in bm.verts), default=0)
        for bm, colore, osso, var in self.parts:
            bm.verts.index_update()
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            off = len(verts)
            verts += [v.co.copy() for v in bm.verts]
            ossa += [osso] * len(bm.verts)
            glow = colore[1:] if colore.startswith('*') else None
            if glow and 'luce_' + glow not in names:
                names.append('luce_' + glow)
            mi = names.index('luce_' + glow) if glow else 0
            base = geo.hex_rgba(LUCI[glow][0] if glow else colore)
            for f in bm.faces:
                faces.append([v.index + off for v in f.verts])
                mats.append(mi)
                k = 1 + (self.rnd.random() - 0.5) * 2 * var
                # le facce rivolte in basso sono più scure: finta luce del cielo
                k *= 0.86 + 0.14 * max(0, f.normal.z * 0.5 + 0.5)
                cols.append([(base[i] * k) for i in range(3)])
            bm.free()
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in verts], [], faces)
        for n in names:
            me.materials.append(_colore() if n == 'colore' else _luce(n[5:]))
        me.polygons.foreach_set('material_index', mats)
        me.update()
        at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        for p, c in zip(me.polygons, cols):
            for li in p.loop_indices:
                z = me.vertices[me.loops[li].vertex_index].co.z
                g = self.ombra + (1 - self.ombra) * min(1, max(0, (z - zmin) / 1.3))
                at.data[li].color = (c[0] * g, c[1] * g, c[2] * g, 1)
        me.color_attributes.active_color = at
        ob = bpy.data.objects.new(self.name, me)
        bpy.context.scene.collection.objects.link(ob)
        gruppi = {}
        for i, b in enumerate(ossa):
            if b:
                gruppi.setdefault(b, []).append(i)
        for b, idx in gruppi.items():
            ob.vertex_groups.new(name=b).add(idx, 1.0, 'REPLACE')
        return ob

    def colliders_threejs(self):
        out = []
        for c, s, r in self.colliders:
            q = Euler([math.radians(a) for a in r], 'XYZ').to_quaternion()
            out.append({'c': [round(c[0], 3), round(c[2], 3), round(-c[1], 3)], 's': [round(s[0], 3), round(s[2], 3), round(s[1], 3)],
                        'q': [round(q.x, 5), round(q.z, 5), round(-q.y, 5), round(q.w, 5)]})
        return out


def ruota(bm, gradi, attorno=(0, 0, 0)):
    m = Matrix.Translation(Vector(attorno)) @ geo.rot_matrix(gradi) @ Matrix.Translation(-Vector(attorno))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def lastra(punti, z0, z1):
    """Poligono (visto dall'alto) con uno spessore."""
    bm = bmesh.new()
    a = [bm.verts.new((x, y, z0)) for x, y in punti]
    b = [bm.verts.new((x, y, z1)) for x, y in punti]
    bm.faces.new(list(reversed(a)))
    bm.faces.new(b)
    n = len(punti)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    return bm


def foglia(p0, direzione, lungo, largo, cade=0.5, pieghe=4, spess=0.02):
    """Foglia arcuata: parte da p0, va lungo `direzione` (x, y, z) e si piega verso il basso."""
    bm = bmesh.new()
    d = Vector(direzione).normalized()
    side = d.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
    rows = []
    p, v = Vector(p0), d.copy()
    for i in range(pieghe + 1):
        t = i / pieghe
        w = largo * math.sin(math.pi * min(0.97, 0.12 + t * 0.86)) * 0.5
        c = p + Vector((0, 0, w * 0.35))
        rows.append((bm.verts.new(p - side * w), bm.verts.new(c), bm.verts.new(p + side * w)))
        p = p + v * (lungo / pieghe)
        v = (v + Vector((0, 0, -cade / pieghe * 1.6))).normalized()
    for a, b in zip(rows, rows[1:]):
        bm.faces.new((a[0], a[1], b[1], b[0]))
        bm.faces.new((a[1], a[2], b[2], b[1]))
    r = bmesh.ops.solidify(bm, geom=list(bm.faces), thickness=spess)
    del r
    return bm
