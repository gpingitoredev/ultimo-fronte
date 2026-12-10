"""
Soldato "realistico": corpo continuo (non a pezzi rigidi) che si piega bene alle articolazioni.

Come è fatto:
  1. uno "scheletro di vertici" (grafo) con un raggio per ogni punto: il modificatore Skin
     di Blender ci costruisce sopra una superficie, la suddivisione la rende morbida;
  2. testa, mani con le dita e scarponi sono modellati a parte e uniti;
  3. i pesi per le ossa sono calcolati automaticamente (heat weighting) per il corpo;
     equipaggiamento ed elmetto sono rigidi sull'osso giusto;
  4. i materiali dell'uniforme vengono assegnati per zona (giubba, pantaloni, ghette, scarponi, pelle).

Proporzioni da adulto alto 1.80 m (testa ≈ 1/7.5 dell'altezza).
"""
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from common import geo

from . import body as old
from .body import FACTIONS, materials


# ------------------------------------------------------------------ corpo con il modificatore Skin

# nome: (posizione, raggio laterale, raggio frontale)
NODES = {
    'pelvis': ((0, 0.005, 0.96), 0.165, 0.115),
    'belly': ((0, 0.0, 1.08), 0.152, 0.11),
    'chest': ((0, -0.005, 1.25), 0.172, 0.12),
    'uchest': ((0, 0.0, 1.395), 0.178, 0.112),
    'neck0': ((0, 0.012, 1.48), 0.066, 0.064),
    'neck1': ((0, 0.008, 1.6), 0.057, 0.058),
}
for s, side in ((1, 'L'), (-1, 'R')):
    NODES.update({
        f'hip.{side}': ((0.094 * s, 0.0, 0.88), 0.104, 0.108),
        f'thigh.{side}': ((0.098 * s, -0.005, 0.72), 0.086, 0.09),
        f'knee.{side}': ((0.1 * s, -0.008, 0.51), 0.064, 0.068),
        f'calf.{side}': ((0.1 * s, 0.012, 0.36), 0.062, 0.068),
        f'ankle.{side}': ((0.1 * s, 0.022, 0.11), 0.042, 0.044),
        f'shoulder.{side}': ((0.185 * s, 0.012, 1.44), 0.074, 0.072),
        f'arm.{side}': ((0.205 * s, 0.018, 1.28), 0.058, 0.06),
        f'elbow.{side}': ((0.225 * s, 0.02, 1.13), 0.046, 0.048),
        f'forearm.{side}': ((0.233 * s, 0.012, 1.01), 0.045, 0.042),
        f'wrist.{side}': ((0.24 * s, 0.0, 0.9), 0.034, 0.026),
    })

EDGES = [('pelvis', 'belly'), ('belly', 'chest'), ('chest', 'uchest'), ('uchest', 'neck0'), ('neck0', 'neck1')]
for side in ('L', 'R'):
    EDGES += [
        ('pelvis', f'hip.{side}'), (f'hip.{side}', f'thigh.{side}'), (f'thigh.{side}', f'knee.{side}'),
        (f'knee.{side}', f'calf.{side}'), (f'calf.{side}', f'ankle.{side}'),
        ('uchest', f'shoulder.{side}'), (f'shoulder.{side}', f'arm.{side}'), (f'arm.{side}', f'elbow.{side}'),
        (f'elbow.{side}', f'forearm.{side}'), (f'forearm.{side}', f'wrist.{side}'),
    ]


def skin_mesh(nodes, edges, name, root, subdiv=2):
    """Costruisce una superficie morbida attorno a un grafo di punti con raggi."""
    keys = list(nodes)
    me = bpy.data.meshes.new(name)
    me.from_pydata([nodes[k][0] for k in keys], [(keys.index(a), keys.index(b)) for a, b in edges], [])
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    skin = obj.modifiers.new('Skin', 'SKIN')
    skin.use_smooth_shade = True
    skin.branch_smoothing = 0.6
    sv = me.skin_vertices[0].data
    for i, k in enumerate(keys):
        sv[i].radius = (nodes[k][1], nodes[k][2])
        sv[i].use_root = k == root
    if subdiv:
        sub = obj.modifiers.new('Sub', 'SUBSURF')
        sub.levels = subdiv
        sub.render_levels = subdiv
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    new = bpy.data.meshes.new_from_object(ev)
    bpy.data.objects.remove(obj)
    out = bpy.data.objects.new(name, new)
    bpy.context.scene.collection.objects.link(out)
    for p in new.polygons:
        p.use_smooth = True
    return out


# ------------------------------------------------------------------ testa

HEAD_C = Vector((0, -0.008, 1.655))  # centro della testa


def _g(v, s):
    return math.exp(-0.5 * (v / s) ** 2)


def _sculpt(x, z, f):
    """
    Spostamento (m) lungo la normale per un punto del viso: x = laterale, z = altezza rispetto al
    centro della testa, f = quanto il punto guarda in avanti (0..1).
    """
    if f <= 0:
        return 0.0
    ax = abs(x)
    d = 0.0
    # naso: dorso che cresce verso la punta, narici più larghe in basso
    if -0.048 < z < 0.03:
        t = min(1.0, max(0.0, (0.022 - z) / 0.052))  # 0 alla radice, 1 alla punta
        h = 0.004 + 0.014 * t ** 1.3
        if z < -0.03:
            h *= max(0.0, 1 - (-0.03 - z) / 0.018) ** 0.6
        sx = 0.0065 + 0.0065 * max(0.0, min(1.0, (-0.012 - z) / 0.02))
        d += h * _g(x, sx) * f ** 3
    # orbite infossate e arcate sopraccigliari
    d -= 0.008 * _g(ax - 0.032, 0.013) * _g(z - 0.014, 0.011) * f
    d += 0.0055 * _g(ax - 0.03, 0.019) * _g(z - 0.035, 0.007) * f
    # zigomi
    d += 0.005 * _g(ax - 0.047, 0.014) * _g(z + 0.008, 0.012) * f
    # guance leggermente scavate sotto gli zigomi
    d -= 0.003 * _g(ax - 0.045, 0.012) * _g(z + 0.04, 0.012) * f
    # labbra (superiore e inferiore) e taglio della bocca
    d += 0.0045 * _g(x, 0.017) * _g(z + 0.047, 0.0055) * f ** 2
    d += 0.004 * _g(x, 0.015) * _g(z + 0.059, 0.006) * f ** 2
    d -= 0.0025 * _g(x, 0.019) * _g(z + 0.053, 0.0018) * f ** 2
    # mento
    d += 0.004 * _g(x, 0.024) * _g(z + 0.084, 0.012) * f ** 2
    return d


def _surf_y(x, z):
    """Profondità (y) della superficie del viso nel punto (x, z) relativo al centro della testa."""
    sx, sy = 0.077, 0.098
    if z < 0:
        sx *= 1 + z / 0.113 * 0.14
        sy *= 1 + z / 0.113 * 0.06
    k = max(0.0, 1 - (x / sx) ** 2 - (z / 0.113) ** 2)
    f = math.sqrt(k)
    return -sy * f - _sculpt(x, z, f) * f + HEAD_C.y


def build_head(b, m):
    """Testa scolpita: cranio, mascella, orbite, naso, zigomi, labbra, mento; occhi con palpebre."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=40, v_segments=30, radius=1.0)
    lips = geo.make_material('lips', '#a8665a', 0.55)
    for v in bm.verts:
        n = v.co.copy()
        x, y, z = n
        sx, sy, sz = 0.077, 0.098, 0.113
        if z < 0:
            sx *= 1 + z * 0.14  # mascella più stretta del cranio (ma non a punta)
            sy *= 1 + z * 0.06
        if y > 0.2:
            sy *= 1.03          # nuca
        p = Vector((x * sx, y * sy, z * sz))
        f = max(0.0, -y)       # quanto guarda in avanti
        d = _sculpt(p.x, p.z, f)
        nn = Vector((x / sx, y / sy, z / sz)).normalized()
        v.co = p + nn * d + HEAD_C
    bm.normal_update()
    b.add(bm, m['skin'], 'head', smooth=True)
    # occhi: bulbo, iride, pupilla, palpebra superiore
    white = geo.make_material('eye_white', '#e2dccf', 0.25)
    for s in (1, -1):
        c = HEAD_C + Vector((0.032 * s, 0, 0.014))
        # profondità della superficie dell'orbita in quel punto
        c.y = _surf_y(0.032, 0.014) + 0.0045
        r = 0.0118
        b.add(geo.sphere(c, (r, r, r), 14, 10), white, 'head', smooth=True)
        b.add(geo.sphere(c + Vector((0, -r * 0.94, -0.0012)), (0.0056, 0.0018, 0.0056), 12, 6), m['eye'], 'head', smooth=True)
        lid = bmesh.new()
        bmesh.ops.create_uvsphere(lid, u_segments=14, v_segments=10, radius=1.0)
        for v in list(lid.verts):
            if v.co.z < 0.12:
                lid.verts.remove(v)
        for v in lid.verts:
            v.co = Vector((v.co.x * r * 1.12, v.co.y * r * 1.12, v.co.z * r * 1.12)) + c
        b.add(lid, m['skin'], 'head', smooth=True)
        # palpebra inferiore
        low = bmesh.new()
        bmesh.ops.create_uvsphere(low, u_segments=14, v_segments=10, radius=1.0)
        for v in list(low.verts):
            if v.co.z > -0.55:
                low.verts.remove(v)
        for v in low.verts:
            v.co = Vector((v.co.x * r * 1.1, v.co.y * r * 1.1, v.co.z * r * 1.1)) + c
        b.add(low, m['skin'], 'head', smooth=True)
        # sopracciglio: tre tratti che seguono l'arcata
        for k, (dx, dz, rot) in enumerate(((-0.012, 0.031, 6), (0.0, 0.034, 0), (0.013, 0.032, -10))):
            pos = HEAD_C + Vector(((0.032 + dx) * s, 0, dz))
            pos.y = _surf_y(0.032 + dx, dz) - 0.0005
            b.add(geo.box(pos, (0.015, 0.004, 0.0045), 0.0015, rot=(0, rot * s, 0)), m['hair'], 'head')
        # orecchio: padiglione e lobo
        b.add(geo.sphere(HEAD_C + Vector((0.077 * s, 0.012, -0.004)), (0.009, 0.019, 0.03), 10, 8), m['skin'], 'head', smooth=True)
        b.add(geo.sphere(HEAD_C + Vector((0.079 * s, 0.006, -0.03)), (0.006, 0.009, 0.009), 8, 6), m['skin'], 'head', smooth=True)
    # bocca (linea scura sottile) e labbra colorate
    for z, w, h in ((-0.047, 0.017, 0.0045), (-0.059, 0.015, 0.005)):
        c = HEAD_C + Vector((0, 0, z))
        c.y = _surf_y(0, z) + 0.0025
        b.add(geo.sphere(c, (w, 0.004, h), 12, 6), lips, 'head', smooth=True)
    # capelli corti sulla nuca e ai lati (sotto l'elmetto)
    hb = bmesh.new()
    bmesh.ops.create_uvsphere(hb, u_segments=24, v_segments=14, radius=1.0)
    for v in list(hb.verts):
        if v.co.y < -0.25 or v.co.z < -0.5:
            hb.verts.remove(v)
    for v in hb.verts:
        v.co = Vector((v.co.x * 0.081, v.co.y * 0.102, v.co.z * 0.117)) + HEAD_C + Vector((0, 0.002, 0.004))
    b.add(hb, m['hair'], 'head', smooth=True)


# ------------------------------------------------------------------ mani

def build_hand(b, m, s, side):
    """Mano che impugna: palmo e quattro dita chiuse a pugno, pollice sopra."""
    wrist = Vector((0.24 * s, 0.0, 0.9))
    nodes = {
        'w': (tuple(wrist), 0.03, 0.022),
        'p': (tuple(wrist + Vector((0.004 * s, -0.004, -0.05))), 0.038, 0.017),
        'k': (tuple(wrist + Vector((0.006 * s, -0.008, -0.085))), 0.04, 0.016),
    }
    edges = [('w', 'p'), ('p', 'k')]
    # dita: dalla nocca vanno in giù e poi si piegano in avanti/dentro (impugnatura)
    for i, off in enumerate((-0.026, -0.009, 0.008, 0.024)):
        base = wrist + Vector((off * s * 0.9, -0.008, -0.088))
        p1 = base + Vector((0, -0.012, -0.026))
        p2 = p1 + Vector((-0.004 * s, -0.024, -0.004))
        p3 = p2 + Vector((-0.006 * s, -0.008, 0.016))
        r = 0.0095 - i * 0.0004
        nodes.update({f'f{i}0': (tuple(base), r, r), f'f{i}1': (tuple(p1), r, r), f'f{i}2': (tuple(p2), r * 0.92, r * 0.92), f'f{i}3': (tuple(p3), r * 0.8, r * 0.8)})
        edges += [('k', f'f{i}0'), (f'f{i}0', f'f{i}1'), (f'f{i}1', f'f{i}2'), (f'f{i}2', f'f{i}3')]
    t0 = wrist + Vector((-0.022 * s, -0.018, -0.03))
    t1 = t0 + Vector((-0.012 * s, -0.026, -0.022))
    t2 = t1 + Vector((-0.004 * s, -0.02, -0.014))
    nodes.update({'t0': (tuple(t0), 0.014, 0.014), 't1': (tuple(t1), 0.011, 0.011), 't2': (tuple(t2), 0.009, 0.009)})
    edges += [('p', 't0'), ('t0', 't1'), ('t1', 't2')]
    obj = skin_mesh(nodes, edges, f'hand_{side}', 'w', subdiv=1)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bpy.data.objects.remove(obj)
    b.add(bm, m['skin'], f'hand.{side}', smooth=True)


def build_grip_hands(b, m, arm):
    """
    Le mani che impugnano (soldier/hands.py), messe nella posa di riposo in modo che, quando
    le animazioni portano le ossa sull'arma, si chiudano esattamente sull'impugnatura e sul paramano.
    """
    from . import hands
    B = arm.data.bones
    r, _ = hands.grip_right(subdiv=1)
    bmesh.ops.transform(r, matrix=B['weapon'].matrix_local, verts=r.verts)
    b.add(r, m['skin'], 'hand.R', smooth=True)
    l, _ = hands.grip_left(subdiv=1)
    bmesh.ops.transform(l, matrix=B['hand.L'].matrix_local @ Matrix.Translation(-hands.WRIST_L), verts=l.verts)
    b.add(l, m['skin'], 'hand.L', smooth=True)


# ------------------------------------------------------------------ scarponi

def build_boot(b, m, s, side, tall=False):
    """
    Scarpone modellato con il modificatore Skin: tallone, arco, pianta e punta arrotondata,
    suola che segue la forma della scarpa, tacco, lacci sul collo del piede.
    `tall` = stivale alto fino al ginocchio (tedeschi).
    """
    x = 0.1 * s
    foot = f'foot.{side}'
    # tomaia: punti lungo il piede (y avanti = negativo), raggi (laterale, verticale)
    up = {
        'col': ((x, 0.02, 0.175), 0.05, 0.05),
        'ank': ((x, 0.022, 0.1), 0.049, 0.052),
        'heel': ((x, 0.048, 0.05), 0.042, 0.046),
        'inst': ((x, -0.04, 0.068), 0.047, 0.045),
        'ball': ((x, -0.102, 0.044), 0.05, 0.03),
        'toe': ((x, -0.145, 0.037), 0.043, 0.025),
    }
    obj = skin_mesh(up, [('col', 'ank'), ('ank', 'heel'), ('ank', 'inst'), ('inst', 'ball'), ('ball', 'toe')], f'boot_{side}', 'ank', subdiv=1)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bpy.data.objects.remove(obj)
    for v in bm.verts:  # pianta piatta: niente sotto la suola
        if v.co.z < 0.02:
            v.co.z = 0.02
    # suola: la stessa sagoma della scarpa, schiacciata e appena più larga
    sole = bm.copy()
    for v in sole.verts:
        v.co.x = x + (v.co.x - x) * 1.07
        v.co.y = -0.05 + (v.co.y + 0.05) * 1.03
        v.co.z = 0.001 + (min(v.co.z, 0.06) - 0.02) / 0.04 * 0.022
    b.add(bm, m['boots'], foot, smooth=True)
    b.add(sole, m['sole'], foot, smooth=True)
    # lacci incrociati sul collo del piede
    for k in range(5):
        yy, zz = -0.07 + k * 0.022, 0.078 + k * 0.012
        for sg in (1, -1):
            b.add(geo.box((x, yy, zz), (0.034, 0.004, 0.004), 0.001, rot=(-40, 0, 22 * sg)), m['sole'], foot)
    if tall:
        b.add(geo.cyl((x, 0.022, 0.1), (x, 0.004, 0.47), 0.054, 0.064, 18), m['boots'], f'shin.{side}', smooth=True)
        b.add(geo.cyl((x, 0.004, 0.46), (x, 0.003, 0.475), 0.066, 0.066, 18), m['sole'], f'shin.{side}', smooth=True)


# ------------------------------------------------------------------ materiali per zona

def zone_material(co, m, f):
    """Quale materiale per un punto della superficie del corpo."""
    x, y, z = co
    arm = abs(x) > 0.19 and z > 0.85
    if z > 1.5 and abs(x) < 0.07:
        return m['skin']  # collo
    if arm:
        return m['tunic_dark'] if z < 0.95 else m['tunic']  # polsino
    if z > 1.025:
        return m['tunic']  # l'orlo della giubba sta sotto il cinturone
    # gambe
    if f == 'us':
        return m['lower_leg'] if z < 0.33 else m['trousers']
    if f == 'de':
        return m['boots'] if z < 0.45 else m['trousers']
    return m['lower_leg'] if z < 0.36 else m['trousers']


def build(faction, arm):
    """Crea il soldato completo e lo collega allo scheletro `arm`."""
    m = materials(faction)
    m['sole'] = geo.make_material('sole', '#1a1612', 0.8)
    body = skin_mesh(NODES, EDGES, f'{faction}_skin', 'pelvis', subdiv=2)
    me = body.data
    mats = []
    for p in me.polygons:
        c = me.vertices[p.vertices[0]].co.copy()
        for vi in p.vertices[1:]:
            c += me.vertices[vi].co
        c /= len(p.vertices)
        mat = zone_material(c, m, faction)
        if mat.name not in [x.name for x in me.materials]:
            me.materials.append(mat)
        mats.append([x.name for x in me.materials].index(mat.name))
    me.polygons.foreach_set('material_index', mats)

    # pesi automatici del corpo
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    # l'osso dell'arma non deve muovere il corpo
    vg = body.vertex_groups.get('weapon')
    if vg:
        body.vertex_groups.remove(vg)
    # il polso segue l'avambraccio: le mani sono rigide e ruotano in modo indipendente
    for side in ('L', 'R'):
        hg, fg = body.vertex_groups.get(f'hand.{side}'), body.vertex_groups.get(f'forearm.{side}')
        if hg and fg:
            for v in me.vertices:
                for g in v.groups:
                    if g.group == hg.index and g.weight > 0:
                        fg.add([v.index], g.weight, 'ADD')
            body.vertex_groups.remove(hg)

    # parti rigide: testa, mani, scarponi, equipaggiamento, elmetto
    b = geo.Builder()
    build_head(b, m)
    for s, side in ((1, 'L'), (-1, 'R')):
        build_boot(b, m, s, side, tall=faction == 'de')
    build_grip_hands(b, m, arm)
    _equipment(b, m, faction)
    rigid = b.build(f'{faction}_gear')
    rigid.parent = arm
    mod = rigid.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm

    # un'unica mesh: corpo + parti rigide
    bpy.ops.object.select_all(action='DESELECT')
    rigid.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    with bpy.context.temp_override(active_object=body, selected_editable_objects=[body, rigid], selected_objects=[body, rigid]):
        bpy.ops.object.join()
    body.name = f'{faction}_body'
    return body


def _equipment(b, m, f):
    """Cinturone, bretelle, zaino, giberne ed elmetto (dal modello precedente, adattati)."""
    from . import helmets
    # colletto della giubba e tasche sul petto
    b.add(geo.cyl((0, 0.012, 1.45), (0, 0.012, 1.525), 0.077, 0.068, 20), m['tunic_dark'], 'chest', smooth=True)
    for s in (1, -1):
        b.add(geo.box((0.083 * s, -0.122, 1.31), (0.095, 0.014, 0.1), 0.006), m['tunic_dark'], 'chest')
        b.add(geo.box((0.083 * s, -0.128, 1.355), (0.1, 0.012, 0.03), 0.004), m['tunic'], 'chest')
    for k in range(4):
        b.add(geo.cyl((0, -0.12, 1.42 - 0.09 * k), (0, -0.128, 1.42 - 0.09 * k), 0.009, None, 8), m['metal'], 'chest' if k < 2 else 'spine')
    {'us': old._gear_us, 'de': old._gear_de, 'ru': old._gear_ru}[f](b, m)
    helmets.build_helmet(b, FACTIONS[f]['helmet'], m['helmet'], m['strap'], m['metal'])
