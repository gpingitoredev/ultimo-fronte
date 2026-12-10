"""
Forme di base (scatole, cilindri, sfere, solidi di rotazione) costruite con bmesh
e un "Builder" che le unisce in un'unica mesh con materiali e gruppi di vertici.

Convenzione degli assi (spazio del personaggio, Blender):
  +X = sinistra del soldato, -Y = davanti, +Z = su.  Unità: metri.
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector


# ---------------------------------------------------------------- materiali

def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(h):
    h = h.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    return (srgb_to_linear(r), srgb_to_linear(g), srgb_to_linear(b), 1.0)


def make_material(name, color_hex, roughness=0.85, metallic=0.0):
    """Materiale PBR semplice (esportato in glTF come metallic-roughness)."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = hex_rgba(color_hex)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    mat.diffuse_color = hex_rgba(color_hex)
    return mat


# ---------------------------------------------------------------- primitive

def _bevel(bm, amount):
    if amount <= 0:
        return
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=amount, segments=1,
                    affect='EDGES', clamp_overlap=True, profile=0.5)


def box(center, size, bevel=0.008, taper=None, rot=None):
    """Scatola. `taper=(sx, sy)` scala la faccia superiore (forme a tronco)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        if taper and v.co.z > 0:
            v.co.x *= taper[0]
            v.co.y *= taper[1]
        v.co.x *= size[0]
        v.co.y *= size[1]
        v.co.z *= size[2]
    _bevel(bm, bevel)
    m = Matrix.Translation(Vector(center))
    if rot:
        m = m @ rot_matrix(rot)
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def rot_matrix(deg_xyz):
    from mathutils import Euler
    return Euler([math.radians(a) for a in deg_xyz], 'XYZ').to_matrix().to_4x4()


def cyl(p0, p1, r0, r1=None, segs=8, cap=True):
    """Cilindro (o tronco di cono) dal punto p0 al punto p1."""
    r1 = r0 if r1 is None else r1
    p0, p1 = Vector(p0), Vector(p1)
    d = p1 - p0
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, cap_tris=False, segments=segs,
                          radius1=r0, radius2=r1, depth=d.length)
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    m = Matrix.Translation((p0 + p1) / 2) @ q.to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def prism(points_xz, y0, y1, offset=(0, 0, 0)):
    """Poligono convesso nel piano XZ estruso lungo Y da y0 a y1 (es. timpani)."""
    bm = bmesh.new()
    ox, oy, oz = offset
    front = [bm.verts.new((x + ox, y0 + oy, z + oz)) for x, z in points_xz]
    back = [bm.verts.new((x + ox, y1 + oy, z + oz)) for x, z in points_xz]
    n = len(points_xz)
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], back[i], back[j], front[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def sphere(center, radii, segs=10, rings=7):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=1.0)
    m = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((*radii, 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def torus(center, major, minor, rot=(0, 0, 0), seg_major=16, seg_minor=6, scale=(1, 1, 1)):
    """Anello (es. il cappotto arrotolato a tracolla dei russi)."""
    bm = bmesh.new()
    rows = []
    for i in range(seg_major):
        a = 2 * math.pi * i / seg_major
        ca, sa = math.cos(a), math.sin(a)
        row = []
        for j in range(seg_minor):
            b = 2 * math.pi * j / seg_minor
            r = major + minor * math.cos(b)
            row.append(bm.verts.new((r * ca, r * sa, minor * math.sin(b))))
        rows.append(row)
    for i in range(seg_major):
        for j in range(seg_minor):
            a, b = rows[i][j], rows[(i + 1) % seg_major][j]
            c, d = rows[(i + 1) % seg_major][(j + 1) % seg_minor], rows[i][(j + 1) % seg_minor]
            bm.faces.new((a, b, c, d))
    m = Matrix.Translation(Vector(center)) @ rot_matrix(rot) @ Matrix.Diagonal((*scale, 1.0))
    bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
    return bm


def revolve(profile_fn, segs=24, thickness=0.006, center=(0, 0, 0)):
    """
    Solido di rotazione con spessore (per gli elmetti).
    profile_fn(theta) -> lista di (r, z) dall'alto verso il bordo.
    theta = 0 davanti (-Y), cresce verso la sinistra del soldato.
    Il primo punto deve avere r == 0 (la sommità).
    """
    bm = bmesh.new()
    cx, cy, cz = center
    outer, inner = [], []
    for i in range(segs):
        th = 2 * math.pi * i / segs
        dx, dy = math.sin(th), -math.cos(th)
        prof = profile_fn(th)
        o_row, i_row = [], []
        for k, (r, z) in enumerate(prof[1:], start=1):
            o_row.append(bm.verts.new((cx + dx * r, cy + dy * r, cz + z)))
            ri = max(0.0, r - thickness)
            zi = z - (thickness if k < len(prof) - 1 else 0.0)
            i_row.append(bm.verts.new((cx + dx * ri, cy + dy * ri, cz + zi)))
        outer.append(o_row)
        inner.append(i_row)
    top_z = profile_fn(0.0)[0][1]
    top_o = bm.verts.new((cx, cy, cz + top_z))
    top_i = bm.verts.new((cx, cy, cz + top_z - thickness))
    n = len(outer[0])
    for i in range(segs):
        j = (i + 1) % segs
        bm.faces.new((top_o, outer[j][0], outer[i][0]))
        bm.faces.new((top_i, inner[i][0], inner[j][0]))
        for k in range(n - 1):
            bm.faces.new((outer[i][k], outer[j][k], outer[j][k + 1], outer[i][k + 1]))
            bm.faces.new((inner[i][k], inner[i][k + 1], inner[j][k + 1], inner[j][k]))
        # bordo che unisce guscio esterno e interno
        bm.faces.new((outer[i][n - 1], outer[j][n - 1], inner[j][n - 1], inner[i][n - 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


# ---------------------------------------------------------------- builder

class Builder:
    """Accumula parti (bmesh) e crea un unico oggetto mesh con materiali e pesi."""

    def __init__(self):
        self.verts, self.faces, self.face_mat, self.face_smooth, self.vert_bone = [], [], [], [], []
        self.materials = []

    def add(self, bm, material, bone=None, smooth=False):
        if material not in self.materials:
            self.materials.append(material)
        mi = self.materials.index(material)
        bm.verts.index_update()
        off = len(self.verts)
        for v in bm.verts:
            self.verts.append(v.co.copy())
            self.vert_bone.append(bone)
        for f in bm.faces:
            self.faces.append([v.index + off for v in f.verts])
            self.face_mat.append(mi)
            self.face_smooth.append(smooth)
        bm.free()

    def build(self, name, uv_tiles=None):
        """
        Crea l'oggetto. Se `uv_tiles` è dato ({nome materiale: metri per ripetizione}),
        genera UV a proiezione "a scatola": la texture si ripete ogni N metri.
        """
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for m in self.materials:
            mesh.materials.append(m)
        mesh.polygons.foreach_set('material_index', self.face_mat)
        mesh.polygons.foreach_set('use_smooth', self.face_smooth)
        mesh.update()
        if uv_tiles is not None:
            box_uv(mesh, [1.0 / uv_tiles.get(m.name, 2.0) for m in self.materials])
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        groups = {}
        for i, b in enumerate(self.vert_bone):
            if b is not None:
                groups.setdefault(b, []).append(i)
        for b, idx in groups.items():
            obj.vertex_groups.new(name=b).add(idx, 1.0, 'REPLACE')
        return obj


def box_uv(mesh, scale_per_material):
    """UV a proiezione cubica: per ogni faccia si usa l'asse principale della normale."""
    uv = mesh.uv_layers.new(name='UVMap')
    verts = mesh.vertices
    loops = mesh.loops
    for poly in mesh.polygons:
        n = poly.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        s = scale_per_material[poly.material_index]
        for li in poly.loop_indices:
            co = verts[loops[li].vertex_index].co
            if ax == 0:
                u, v = (-co.y if n.x > 0 else co.y), co.z
            elif ax == 1:
                u, v = (co.x if n.y < 0 else -co.x), co.z
            else:
                u, v = co.x, (co.y if n.z > 0 else -co.y)
            uv.data[li].uv = (u * s, v * s)


def textured_material(name, color_png, roughness=0.9, normal_png=None, normal_strength=1.0, metallic=0.0):
    """Materiale PBR con texture di colore (e normal map opzionale), esportabile in glTF."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.image = bpy.data.images.load(str(color_png), check_existing=True)
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if normal_png:
        ntex = nt.nodes.new('ShaderNodeTexImage')
        ntex.image = bpy.data.images.load(str(normal_png), check_existing=True)
        ntex.image.colorspace_settings.name = 'Non-Color'
        nmap = nt.nodes.new('ShaderNodeNormalMap')
        nmap.inputs['Strength'].default_value = normal_strength
        nt.links.new(ntex.outputs['Color'], nmap.inputs['Color'])
        nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])
    return mat
