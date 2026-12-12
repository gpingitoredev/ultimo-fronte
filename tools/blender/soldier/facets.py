"""Superfici piane dipinte per vertice. Unità di disegno in millimetri, fronte verso -Y."""
import math
from mathutils import Vector
from common import geo
from . import rig


def tint(color, factor):
    return '#' + ''.join(f'{min(255,round(int(color[k:k+2],16)*factor)):02x}' for k in (1, 3, 5))


def mix(a, b, t):
    return '#' + ''.join(f'{round(int(a[k:k+2],16)*(1-t)+int(b[k:k+2],16)*t):02x}' for k in (1, 3, 5))


class Model:
    """Builder con colori agli angoli, tre finiture PBR e pesi espliciti per ogni anello."""
    def __init__(self):
        self.b = geo.Builder()
        self.colors = []
        self.weights = []
        self.b.materials = [geo.make_material('UF_' + n, '#ffffff', r, metal) for n, r, metal in
                            [('Cotone', .88, 0), ('Smalto', .55, .28), ('Incarnato', .71, 0)]]
        for mat in self.b.materials:
            nt = mat.node_tree
            bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
            vc = next((n for n in nt.nodes if n.type == 'VERTEX_COLOR'), None) or nt.nodes.new('ShaderNodeVertexColor')
            vc.layer_name = 'Tinta'
            vc.location = (-400, 200)
            if not bsdf.inputs['Base Color'].is_linked:
                nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color'])

    def vertex(self, xyz, bone):
        self.b.verts.append(Vector(xyz) * .001)
        self.b.vert_bone.append(bone if isinstance(bone, str) else None)
        self.weights.append(None if isinstance(bone, str) else bone)
        return len(self.b.verts) - 1

    def face(self, ids, color, mat=0):
        self.b.faces.append(ids)
        self.b.face_mat.append(mat)
        self.b.face_smooth.append(False)
        self.colors.extend([color] * len(ids) if isinstance(color, str) else color)

    def mesh(self, bm, bone, color, mat=0, smooth=False):
        first = len(self.b.faces)
        self.weights.extend([None] * len(bm.verts))
        self.b.add(bm, self.b.materials[mat], bone, smooth)
        self.colors.extend([color] * sum(map(len, self.b.faces[first:])))

    def box(self, pos, size, bone, color, bevel=0, rot=None, mat=0, taper=None):
        self.mesh(geo.box(Vector(pos)*.001, Vector(size)*.001, bevel*.001, taper, rot), bone, color, mat)

    def ball(self, pos, size, bone, color, mat=0, seg=8, rings=5):
        self.mesh(geo.sphere(Vector(pos)*.001, Vector(size)*.001, seg, rings), bone, color, mat)

    def rod(self, a, b, r, bone, color, mat=0, seg=8):
        self.mesh(geo.cyl(Vector(a)*.001, Vector(b)*.001, r*.001, None, seg), bone, color, mat)

    def loft(self, rows, bones, colors, mat=0, caps=True):
        """Anelli in senso antiorario guardando dall'alto, ordinati dalla base."""
        rings = [[self.vertex(v, bones if isinstance(bones, str) else bones[i]) for v in row]
                 for i, row in enumerate(rows)]
        cols = [colors]*(len(rows)-1) if isinstance(colors, str) else colors
        for a,b,col in zip(rings, rings[1:], cols):
            for j in range(len(a)):
                self.face([a[j-1], a[j], b[j], b[j-1]], col, mat)
        if caps:
            self.face(rings[0][::-1], cols[0], mat)
            self.face(rings[-1], cols[-1], mat)
        return rings

    def band(self, points, width, thick, axis, bone, col, mat=0):
        """Nastro continuo con miter smussati sulle svolte."""
        pts = list(map(Vector, points))
        rows = []
        for i,p in enumerate(pts):
            t = (pts[min(len(pts)-1,i+1)] - pts[max(0,i-1)]).normalized()
            n = t.cross(Vector(axis)).normalized()
            w = n.cross(t) * (width*.5)
            n *= thick*.5
            rows.append([p-w-n, p+w-n, p+w+n, p-w+n])
        self.loft(rows, bone, col, mat)

    def finish(self, name, arm):
        obj = self.b.build(name)
        for i,weights in enumerate(self.weights):
            if weights:
                for bone,w in weights:
                    if w > 0:
                        group = obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)
                        group.add([i], w, 'REPLACE')
        attr = obj.data.color_attributes.new(name='Tinta', type='BYTE_COLOR', domain='CORNER')
        palette = {c:geo.hex_rgba(c) for c in set(self.colors)}
        assert len(self.colors) == len(attr.data)
        attr.data.foreach_set('color', [v for c in self.colors for v in palette[c]])
        obj.data.color_attributes.active_color = attr
        rig.bind(obj, arm)
        return obj


def ellipse(x, y, z, rx, ry, n=12, power=1.0, twist=0, tilt=0):
    def curve(t):
        return math.copysign(abs(t)**power, t)
    out = []
    for i in range(n):
        a = 2*math.pi*i/n + twist
        out.append((x + rx*curve(math.sin(a)), y - ry*curve(math.cos(a)), z+tilt*math.sin(a)))
    return out

