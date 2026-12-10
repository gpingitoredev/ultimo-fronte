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
    'uchest': ((0, 0.0, 1.38), 0.165, 0.11),
    'neck0': ((0, 0.012, 1.47), 0.058, 0.06),
    'neck1': ((0, 0.008, 1.6), 0.05, 0.052),
}
for s, side in ((1, 'L'), (-1, 'R')):
    NODES.update({
        f'hip.{side}': ((0.094 * s, 0.0, 0.88), 0.104, 0.108),
        f'thigh.{side}': ((0.098 * s, -0.005, 0.72), 0.086, 0.09),
        f'knee.{side}': ((0.1 * s, -0.008, 0.51), 0.064, 0.068),
        f'calf.{side}': ((0.1 * s, 0.012, 0.36), 0.062, 0.068),
        f'ankle.{side}': ((0.1 * s, 0.022, 0.11), 0.042, 0.044),
        f'shoulder.{side}': ((0.175 * s, 0.012, 1.425), 0.07, 0.07),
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

def build_head(b, m):
    """Testa: cranio, mascella, naso, orecchie, occhi, sopracciglia, bocca."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=20, v_segments=14, radius=1.0)
    for v in bm.verts:
        x, y, z = v.co
        # forma: un po' più lunga che larga, mento stretto, nuca piena
        sx, sy, sz = 0.08, 0.097, 0.11
        if z < 0:
            k = 1 + z * 0.16  # la mascella si stringe poco: viso da adulto, non a uovo
            sx *= k
            sy *= 0.96 + 0.04 * k
            if z < -0.55 and y < -0.2:  # mento squadrato in avanti
                sy *= 1.06
        if y > 0.3:  # nuca piena
            sy *= 1.04
        if y < -0.5 and -0.35 < z < 0.2 and abs(x) > 0.45:  # zigomi
            sx *= 1.04
        v.co = Vector((x * sx, y * sy, z * sz))
    bmesh.ops.transform(bm, matrix=Matrix.Translation((0, -0.008, 1.655)), verts=bm.verts)
    b.add(bm, m['skin'], 'head', smooth=True)
    # naso (dorso + punta), arcata sopraccigliare
    b.add(geo.box((0, -0.1, 1.645), (0.017, 0.026, 0.042), 0.007, taper=(0.75, 0.55), rot=(-14, 0, 0)), m['skin'], 'head', smooth=True)
    b.add(geo.sphere((0, -0.108, 1.626), (0.011, 0.01, 0.009), 8, 6), m['skin'], 'head', smooth=True)
    b.add(geo.box((0, -0.089, 1.682), (0.07, 0.012, 0.01), 0.004), m['skin'], 'head', smooth=True)
    for s in (1, -1):
        # orecchie
        b.add(geo.sphere((0.08 * s, 0.008, 1.648), (0.01, 0.02, 0.029), 8, 6), m['skin'], 'head', smooth=True)
        # occhi (bianco + iride scura) infossati sotto l'arcata, sopracciglia
        b.add(geo.sphere((0.03 * s, -0.0905, 1.668), (0.0105, 0.005, 0.0065), 8, 6), geo.make_material('eye_white', '#d9d2c4', 0.4), 'head', smooth=True)
        b.add(geo.sphere((0.03 * s, -0.0948, 1.668), (0.0052, 0.002, 0.0052), 6, 4), m['eye'], 'head', smooth=True)
        b.add(geo.box((0.03 * s, -0.0975, 1.683), (0.028, 0.006, 0.006), 0.002, rot=(0, -6 * s, 0)), m['hair'], 'head')
    # bocca e mento
    b.add(geo.box((0, -0.093, 1.598), (0.034, 0.006, 0.005), 0.001), geo.make_material('lips', '#9a5a48', 0.6), 'head')
    # capelli corti sulla nuca e ai lati (sotto l'elmetto)
    hb = bmesh.new()
    bmesh.ops.create_uvsphere(hb, u_segments=16, v_segments=10, radius=1.0)
    for v in list(hb.verts):
        if v.co.y < -0.2 or v.co.z < -0.55:
            hb.verts.remove(v)
    for v in hb.verts:
        v.co = Vector((v.co.x * 0.085, v.co.y * 0.1, v.co.z * 0.118)) + Vector((0, -0.006, 1.66))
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


# ------------------------------------------------------------------ scarponi

def build_boot(b, m, s, side, tall=False):
    """Scarpone con suola, tacco e puntale; `tall` = stivale alto fino al ginocchio."""
    x = 0.1 * s
    foot = f'foot.{side}'
    b.add(geo.box((x, -0.045, 0.065), (0.098, 0.24, 0.1), 0.03, taper=(0.92, 0.78)), m['boots'], foot, smooth=True)
    b.add(geo.sphere((x, -0.148, 0.048), (0.048, 0.055, 0.036), 10, 6), m['boots'], foot, smooth=True)
    b.add(geo.box((x, -0.05, 0.011), (0.106, 0.285, 0.022), 0.006), m['sole'], foot)
    b.add(geo.box((x, 0.048, 0.03), (0.088, 0.062, 0.022), 0.004), m['sole'], foot)
    # lacci
    for k in range(4):
        b.add(geo.box((x, -0.085 + k * 0.03, 0.118 - k * 0.006), (0.05, 0.006, 0.006), 0.0), m['sole'], foot)
    # gambale attorno alla caviglia
    b.add(geo.cyl((x, 0.02, 0.06), (x, 0.02, 0.17), 0.05, 0.047, 14), m['boots'], f'shin.{side}', smooth=True)
    if tall:
        b.add(geo.cyl((x, 0.018, 0.16), (x, 0.004, 0.47), 0.057, 0.066, 16), m['boots'], f'shin.{side}', smooth=True)


# ------------------------------------------------------------------ materiali per zona

def zone_material(co, m, f):
    """Quale materiale per un punto della superficie del corpo."""
    x, y, z = co
    arm = abs(x) > 0.19 and z > 0.85
    if z > 1.5 and abs(x) < 0.07:
        return m['skin']  # collo
    if arm:
        return m['tunic_dark'] if z < 0.95 else m['tunic']  # polsino
    if z > 0.94:
        return m['tunic']
    if z > 0.84:
        return m['tunic']  # la giubba scende sui fianchi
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

    # parti rigide: testa, mani, scarponi, equipaggiamento, elmetto
    b = geo.Builder()
    build_head(b, m)
    for s, side in ((1, 'L'), (-1, 'R')):
        build_hand(b, m, s, side)
        build_boot(b, m, s, side, tall=faction == 'de')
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
    b.add(geo.cyl((0, 0.012, 1.44), (0, 0.012, 1.51), 0.07, 0.062, 14), m['tunic_dark'], 'chest', smooth=True)
    for s in (1, -1):
        b.add(geo.box((0.083 * s, -0.122, 1.31), (0.095, 0.014, 0.1), 0.006), m['tunic_dark'], 'chest')
        b.add(geo.box((0.083 * s, -0.128, 1.355), (0.1, 0.012, 0.03), 0.004), m['tunic'], 'chest')
    for k in range(4):
        b.add(geo.cyl((0, -0.12, 1.42 - 0.09 * k), (0, -0.128, 1.42 - 0.09 * k), 0.009, None, 8), m['metal'], 'chest' if k < 2 else 'spine')
    {'us': old._gear_us, 'de': old._gear_de, 'ru': old._gear_ru}[f](b, m)
    helmets.build_helmet(b, FACTIONS[f]['helmet'], m['helmet'], m['strap'], m['metal'])
