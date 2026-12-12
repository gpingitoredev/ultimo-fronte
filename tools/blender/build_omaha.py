"""
Spiaggia di Dog Green, 6 giugno 1944: pezzi nuovi e anteprime della mappa intera.

Uso (dalla cartella del progetto):
  … build_omaha.py -- --esporta        pezzi per il gioco (modello e collisioni)
  pnpm --filter @uf/server exec tsx "$PWD/tools/blender/dump_omaha.ts" /tmp/omaha.json
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
      -P tools/blender/build_omaha.py -- /tmp/omaha.json [--pezzi] [--viste nome,nome] [--blend]

La disposizione arriva dal gioco (shared/src/maps/omaha/layout.ts): quello che si vede qui è la mappa vera.
Output: docs/previews/omaha_*.png
"""
import json
import math
import random
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from borgo import kit, normandy, omaha, props  # noqa: E402
from common import geo, render  # noqa: E402

OUT = ROOT / 'docs' / 'previews'
TEX = ROOT / 'client' / 'public' / 'textures'
ARGS = sys.argv[sys.argv.index('--') + 1:]
sc = None


def textures():
    out = {}
    for p in TEX.glob('*.png'):
        if not p.stem.endswith('_n'):
            n = TEX / f'{p.stem}_n.png'
            out[p.stem] = (p, n if n.exists() else None)
    return out


def modules():
    by = {}
    for fn in omaha.ALL + normandy.ALL + [props.rubble_small, props.low_wall]:
        o = fn().build()
        o.hide_render = True
        by[o.name] = o
    return by


def pezzi(by):
    """Foglio con i pezzi nuovi, uno per riquadro."""
    render.setup_scene((440, 400))
    shots = []
    names = [f.__name__ for f in omaha.ALL]
    for name in names:
        o = by[name]
        o.hide_render = False
        bpy.context.view_layer.update()
        pts = [Vector(c) for c in o.bound_box]
        lo, hi = Vector(map(min, zip(*pts))), Vector(map(max, zip(*pts)))
        c, r = (lo + hi) / 2, max((hi - lo).length / 2, 0.5)
        # muri e filo hanno il lato bello a +Y
        d = Vector((0.8, 1.2, 0.5) if name in ('masonry_wall', 'timber_wall', 'element_c') else (0.8, -1.2, 0.62)).normalized()
        cam = render.camera(c + d * r * 2.7, c, 42, f'c_{name}')
        cu = bpy.data.curves.new('l', 'FONT')
        cu.body, cu.size, cu.align_x = name, 0.045, 'CENTER'
        lab = bpy.data.objects.new('l', cu)
        sc_ = bpy.context.scene.collection.objects
        sc_.link(lab)
        lab.parent, lab.location = cam, (0, -0.35, -1.0)
        lab.data.materials.append(geo.make_material('label_mat', '#1c1814', 1.0))
        p = OUT / f'_o_{name}.png'
        render.render(p)
        shots.append(p)
        o.hide_render = lab.hide_render = True
    render.contact_sheet(shots, OUT / 'omaha_pezzi.png', cols=5)
    for p in shots:
        p.unlink()


def esporta():
    """Pezzi nuovi nel gioco: un nodo per pezzo, senza immagini (stanno in /textures), più le scatole di collisione."""
    mods = [fn() for fn in omaha.ALL]
    info = {m.name: {'category': m.category, 'colliders': m.colliders_threejs()} for m in mods}
    for o in bpy.data.objects:
        o.select_set(False)
    for m in mods:
        m.build().select_set(True)
    glb = ROOT / 'client/public/models/omaha/pezzi.glb'
    glb.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(glb), use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_animations=False, export_image_format='NONE')
    (ROOT / 'shared/src/maps/omaha/pezzi.colliders.json').write_text(json.dumps(info, separators=(',', ':')))
    print(f'[esporta] {glb.stat().st_size // 1024} KB, {len(info)} pezzi')


# ------------------------------------------------------------------ scena

def node(nt, kind, **inputs):
    n = nt.nodes.new(kind)
    for k, v in inputs.items():
        n.inputs[k].default_value = v
    return n


def terrain(d):
    nx, nz, st = d['nx'], d['nz'], d['step']
    h = np.array(d['h'], dtype=np.float32).reshape(nz, nx)
    s = np.array(d['s']).reshape(nz, nx)
    xs = d['x0'] + np.arange(nx) * st
    zs = d['z0'] + np.arange(nz) * st
    gx, gz = np.meshgrid(xs, zs)
    co = np.stack([gx, -gz, h], axis=-1).reshape(-1, 3)
    i = np.arange((nz - 1) * nx).reshape(nz - 1, nx)[:, :-1].ravel()
    faces = np.stack([i, i + nx, i + nx + 1, i + 1], axis=-1)
    me = bpy.data.meshes.new('terreno')
    me.from_pydata(co.tolist(), [], faces.tolist())
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    # pesi delle superfici, sfumati di un paio di metri (la strada resta netta)
    w = np.stack([(s == k).astype(np.float32) for k in range(6)], axis=-1)
    for _ in range(2):
        p = np.pad(w, ((1, 1), (1, 1), (0, 0)), mode='edge')
        w = (p[1:-1, 1:-1] * 2 + p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]) / 6
    flat = w.reshape(-1, 6)
    wet = np.clip(0.3 + (1.15 - h) / 0.75, 0.3, 1).reshape(-1, 1) * np.clip((-9 - gz.reshape(-1, 1)) / 5, 0, 1)
    for name, cols in (('pesi1', flat[:, 0:3]), ('pesi2', flat[:, 3:6]), ('bagnato', np.repeat(wet, 3, axis=1))):
        a = me.color_attributes.new(name, 'FLOAT_COLOR', 'POINT')
        a.data.foreach_set('color', np.concatenate([cols, np.ones((len(cols), 1))], axis=1).astype(np.float32).ravel())
    o = bpy.data.objects.new('terreno', me)
    sc.collection.objects.link(o)
    me.materials.append(ground_material())
    return o


def ground_material():
    m = bpy.data.materials.new('terreno')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    pos = node(nt, 'ShaderNodeNewGeometry')

    def tex(name, tile, tint=None):
        mp = node(nt, 'ShaderNodeMapping', Scale=(1 / tile,) * 3)
        nt.links.new(pos.outputs['Position'], mp.inputs['Vector'])
        t = node(nt, 'ShaderNodeTexImage')
        t.image = bpy.data.images.load(str(TEX / f'{name}.png'), check_existing=True)
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        if not tint:
            return t.outputs['Color']
        mix = node(nt, 'ShaderNodeMixRGB', Fac=1.0, Color2=geo.hex_rgba(tint))
        mix.blend_type = 'MULTIPLY'
        nt.links.new(t.outputs['Color'], mix.inputs['Color1'])
        return mix.outputs['Color']

    def shingle():
        """Ciottoli: celle di Voronoi di una decina di centimetri, ognuna col suo grigio."""
        v = node(nt, 'ShaderNodeTexVoronoi', Scale=12.0)
        nt.links.new(pos.outputs['Position'], v.inputs['Vector'])
        bw = node(nt, 'ShaderNodeRGBToBW')
        nt.links.new(v.outputs['Color'], bw.inputs['Color'])
        r = node(nt, 'ShaderNodeValToRGB')
        r.color_ramp.elements[0].color, r.color_ramp.elements[1].color = geo.hex_rgba('#6f6c66'), geo.hex_rgba('#b3aca0')
        nt.links.new(bw.outputs['Val'], r.inputs['Fac'])
        edge = node(nt, 'ShaderNodeMapRange')
        for k, x in (('From Min', 0.25), ('From Max', 0.75), ('To Min', 1.0), ('To Max', 0.4)):
            edge.inputs[k].default_value = x
        nt.links.new(v.outputs['Distance'], edge.inputs['Value'])
        mul = node(nt, 'ShaderNodeVectorMath')
        mul.operation = 'SCALE'
        nt.links.new(r.outputs['Color'], mul.inputs[0])
        nt.links.new(edge.outputs['Result'], mul.inputs['Scale'])
        return mul.outputs[0]

    noise = node(nt, 'ShaderNodeTexNoise', Scale=0.22, Detail=6.0)
    nt.links.new(pos.outputs['Position'], noise.inputs['Vector'])
    grass = node(nt, 'ShaderNodeMixRGB', Color1=geo.hex_rgba('#5f6444'), Color2=geo.hex_rgba('#8b835c'))
    nt.links.new(noise.outputs['Fac'], grass.inputs['Fac'])
    layers = [tex('sand', 3.2, '#b3b6bb'), shingle(), tex('cobble', 2.4, '#b9b2a6'),
              grass.outputs['Color'], tex('dirt', 3.0, '#a39a74'), tex('dirt', 3.0, '#cfc2ac')]
    total = None
    for a, name in enumerate(('pesi1', 'pesi2')):
        at = node(nt, 'ShaderNodeVertexColor')
        at.layer_name = name
        sep = node(nt, 'ShaderNodeSeparateColor')
        nt.links.new(at.outputs['Color'], sep.inputs['Color'])
        for k in range(3):
            mul = node(nt, 'ShaderNodeVectorMath')
            mul.operation = 'SCALE'
            nt.links.new(layers[a * 3 + k], mul.inputs[0])
            nt.links.new(sep.outputs[k], mul.inputs['Scale'])
            if total is None:
                total = mul.outputs[0]
            else:
                add = node(nt, 'ShaderNodeVectorMath')
                nt.links.new(total, add.inputs[0])
                nt.links.new(mul.outputs[0], add.inputs[1])
                total = add.outputs[0]
    wet = node(nt, 'ShaderNodeVertexColor')
    wet.layer_name = 'bagnato'
    dark = node(nt, 'ShaderNodeMixRGB', Color2=(0.36, 0.35, 0.34, 1))
    dark.blend_type = 'MULTIPLY'
    nt.links.new(wet.outputs['Color'], dark.inputs['Fac'])
    nt.links.new(total, dark.inputs['Color1'])
    nt.links.new(dark.outputs['Color'], bsdf.inputs['Base Color'])
    rough = node(nt, 'ShaderNodeMapRange')
    rough.inputs['To Min'].default_value, rough.inputs['To Max'].default_value = 0.96, 0.3
    nt.links.new(wet.outputs['Color'], rough.inputs['Value'])
    nt.links.new(rough.outputs['Result'], bsdf.inputs['Roughness'])
    bump = node(nt, 'ShaderNodeBump', Strength=0.35, Distance=0.12)
    nb = node(nt, 'ShaderNodeTexNoise', Scale=2.4, Detail=8.0)
    nt.links.new(pos.outputs['Position'], nb.inputs['Vector'])
    nt.links.new(nb.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return m


def sea(d):
    x0, x1, z0 = -900, 900, -1600
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=2, y_subdivisions=2, size=1)
    o = bpy.context.active_object
    o.scale = (x1 - x0, -z0 + 20, 1)
    o.location = (0, (-z0 - 20) / 2 + 20, d['sea'])
    m = bpy.data.materials.new('mare')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 0.13
    pos = node(nt, 'ShaderNodeNewGeometry')
    mp = node(nt, 'ShaderNodeMapping', Scale=(0.16, 0.42, 0.1))
    nt.links.new(pos.outputs['Position'], mp.inputs['Vector'])
    big = node(nt, 'ShaderNodeTexNoise', Scale=1.0, Detail=9.0, Roughness=0.62)
    nt.links.new(mp.outputs['Vector'], big.inputs['Vector'])
    bump = node(nt, 'ShaderNodeBump', Strength=0.6, Distance=0.5)
    nt.links.new(big.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    # creste di schiuma, più fitte vicino a riva
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(pos.outputs['Position'], sep.inputs['Vector'])
    near = node(nt, 'ShaderNodeMapRange')
    for k, v in (('From Min', 215), ('From Max', 138), ('To Min', 0.0), ('To Max', 0.09)):
        near.inputs[k].default_value = v
    nt.links.new(sep.outputs['Y'], near.inputs['Value'])
    add = node(nt, 'ShaderNodeMath')
    nt.links.new(big.outputs['Fac'], add.inputs[0])
    nt.links.new(near.outputs['Result'], add.inputs[1])
    ramp = node(nt, 'ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.4, geo.hex_rgba('#3d504f')
    e[1].position, e[1].color = 0.62, geo.hex_rgba('#62726c')
    f = ramp.color_ramp.elements.new(0.74)
    f.color = geo.hex_rgba('#d9ddd4')
    nt.links.new(add.outputs[0], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    o.data.materials.append(m)


def ships():
    """Flotta all'orizzonte: sagome grigie."""
    g = geo.make_material('nave', '#5d686b', 0.8)
    rng = random.Random(6)
    for i in range(11):
        b = geo.Builder()
        L = rng.choice((70, 95, 130))
        hull = geo.prism([(-L / 2, 5), (L / 2 + 5, 7), (L / 2 - 4, -1), (-L / 2 + 3, -1)], -5, 5)
        b.add(hull, g)
        for x, w, hh in ((-L * 0.1, L * 0.24, 7), (0, L * 0.1, 13), (-L * 0.25, L * 0.07, 11), (L * 0.25, L * 0.1, 5)):
            b.add(geo.box((x, 0, 6 + hh / 2), (w, 7, hh), 0.0), g)
        for x in (-L * 0.05, L * 0.12):
            b.add(geo.cyl((x, 0, 8), (x, 0, 30), 0.5, 0.3, 5), g)
        o = b.build(f'nave{i}')
        o.location = (-620 + i * 125 + rng.uniform(-35, 35), rng.uniform(620, 1250), 0)
        o.rotation_euler.z = rng.uniform(-0.35, 0.35)
        if rng.random() < 0.4:  # pallone di sbarramento
            s = geo.sphere((0, 0, 0), (9, 4, 4), 12, 7)
            bb = geo.Builder()
            bb.add(s, g, None, True)
            q = bb.build(f'pallone{i}')
            q.location = o.location + Vector((20, 0, rng.uniform(120, 190)))


def smoke(points):
    """Fumo volumetrico: colonne inclinate dal vento verso est."""
    def mat(dens, col, scale):
        m = bpy.data.materials.new('fumo')
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        out = node(nt, 'ShaderNodeOutputMaterial')
        v = node(nt, 'ShaderNodeVolumePrincipled', Color=geo.hex_rgba(col), Anisotropy=0.25)
        tc = node(nt, 'ShaderNodeTexCoord')
        pos = node(nt, 'ShaderNodeNewGeometry')
        n = node(nt, 'ShaderNodeTexNoise', Scale=scale, Detail=5.0, Roughness=0.6)
        nt.links.new(pos.outputs['Position'], n.inputs['Vector'])
        ln = node(nt, 'ShaderNodeVectorMath')
        ln.operation = 'LENGTH'
        nt.links.new(tc.outputs['Object'], ln.inputs[0])
        fall = node(nt, 'ShaderNodeMapRange')
        for k, x in (('From Min', 1.0), ('From Max', 0.25), ('To Min', 0.0), ('To Max', 1.0)):
            fall.inputs[k].default_value = x
        nt.links.new(ln.outputs['Value'], fall.inputs['Value'])
        r = node(nt, 'ShaderNodeMapRange')
        for k, x in (('From Min', 0.42), ('From Max', 0.72), ('To Min', 0.0), ('To Max', dens)):
            r.inputs[k].default_value = x
        nt.links.new(n.outputs['Fac'], r.inputs['Value'])
        mul = node(nt, 'ShaderNodeMath')
        mul.operation = 'MULTIPLY'
        nt.links.new(r.outputs['Result'], mul.inputs[0])
        nt.links.new(fall.outputs['Result'], mul.inputs[1])
        nt.links.new(mul.outputs[0], v.inputs['Density'])
        nt.links.new(v.outputs['Volume'], out.inputs['Volume'])
        return m
    grass, oil = mat(0.34, '#c9c4b6', 0.13), mat(1.3, '#35312c', 0.3)
    for p in points:
        bluff = p['z'] > 60
        n = 4 if bluff else 9
        for k in range(n):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=1)
            o = bpy.context.active_object
            if bluff:
                o.scale = (13 + 7 * k, 9 + 3 * k, 5 + 3 * k)
                o.location = (p['x'] + 5 + 13 * k, -p['z'] - 2 * k, p['y'] + 4 + 5 * k)
            else:  # colonna continua: sfere sovrapposte che si allargano e piegano col vento
                r = 1.7 + 1.25 * k
                o.scale = (r * 1.15, r, r * 1.25)
                o.location = (p['x'] + 0.42 * k ** 1.75, -p['z'] + 0.5 * k, p['y'] + 1.5 + 3.1 * k)
            o.data.materials.append(grass if bluff else oil)


def soldiers(d):
    """Soldati del gioco, fermi in posa: danno la scala alle immagini (non fanno parte della mappa)."""
    h, nx = d['h'], d['nx']
    def ground(x, z):
        return h[int(round(z - d['z0'])) * nx + int(round(x - d['x0']))]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(ROOT / 'client/public/models/soldiers/us.glb'))
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    meshes = [o for o in new if o.type == 'MESH' and o.find_armature()]
    def pose(action, frac):
        act = next(a for a in bpy.data.actions if a.name.split('.')[0].startswith(action))
        ad = arm.animation_data or arm.animation_data_create()
        for t in ad.nla_tracks:
            t.mute = True
        ad.action = act
        if hasattr(ad, 'action_slot') and act.slots:
            ad.action_slot = act.slots[0]
        f0, f1 = act.frame_range
        sc.frame_set(int(f0 + (f1 - f0) * frac))
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for m in meshes:
            me = bpy.data.meshes.new_from_object(m.evaluated_get(dg))
            me.transform(m.matrix_world)
            out.append(me)
        return out
    poses = {k: pose(a, f) for k, a, f in (('in piedi', 'idle', 0.2), ('corre', 'run', 0.3), ('corre2', 'run', 0.75), ('basso', 'crouch_idle', 0.3), ('basso2', 'crouch_walk', 0.6))}
    def put(kind, x, z, yaw, y=None):
        for me in poses[kind]:
            o = bpy.data.objects.new('soldato', me)
            o.location = (x, -z, ground(x, z) if y is None else y)
            o.rotation_euler.z = yaw
            sc.collection.objects.link(o)
    rng = random.Random(44)
    boat = next(p for p in d['placements'] if p['m'] == 'lca')
    for row in range(4):
        for k in (-0.42, 0.42):
            z = boat['z'] - 0.1 + row * 1.05 + (0.45 if k > 0 else 0)
            put('in piedi', boat['x'] + k + rng.uniform(-0.06, 0.06), z, rng.uniform(-0.25, 0.25), boat['y'] + 0.2)
    for kind, x, z in (('corre', 19, -70), ('corre2', 26, -64), ('basso', 13.6, -61), ('basso2', 4, -52), ('basso', -3, -47), ('corre2', -14, -60), ('corre', 37, -74), ('basso', 30, -35.2), ('basso2', -20.6, -37),
                       ('basso', 12, -2.6), ('basso2', 15, -2.4), ('basso', 19.5, -2.7), ('basso', 23, -2.5), ('basso2', 29, -2.8), ('basso', 36, -2.6), ('basso', 38, -2.4), ('basso2', 47, -2.7), ('corre', 22, -9),
                       ('basso2', 49, 66), ('basso2', 52, 71), ('corre', 54, 78), ('basso', 53, 87), ('basso2', 50, 95), ('corre2', -58, -50), ('basso', -44, -41), ('corre', 60, -110), ('corre2', 52, -118)):
        put(kind, x, z, (math.pi / 2 if kind == 'basso2' and z > -10 and z < 0 else 0) + rng.uniform(-0.3, 0.3))
    for o in new:
        o.hide_render = True


def light():
    """Mattina coperta: sole basso a est-nordest, velato, e cielo grigio chiaro."""
    for o in [o for o in sc.objects if o.type == 'LIGHT' or o.name.startswith('Plane')]:
        bpy.data.objects.remove(o)
    sun = bpy.data.lights.new('Sole', 'SUN')
    sun.energy, sun.color, sun.angle = 3.1, (1.0, 0.87, 0.72), math.radians(5)
    so = bpy.data.objects.new('Sole', sun)
    so.rotation_euler = (math.radians(64), 0, math.radians(112))
    sc.collection.objects.link(so)
    nt = sc.world.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    tc = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    ramp = node(nt, 'ShaderNodeValToRGB')
    e = ramp.color_ramp.elements
    e[0].position, e[0].color = 0.0, geo.hex_rgba('#b9b7ab')
    e[1].position, e[1].color = 0.55, geo.hex_rgba('#7f8d98')
    nt.links.new(sep.outputs['Z'], ramp.inputs['Fac'])
    clouds = node(nt, 'ShaderNodeTexNoise', Scale=3.2, Detail=8.0, Roughness=0.58)
    mp = node(nt, 'ShaderNodeMapping', Scale=(1, 1, 3.4))
    nt.links.new(tc.outputs['Generated'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], clouds.inputs['Vector'])
    cr = node(nt, 'ShaderNodeValToRGB')
    cr.color_ramp.elements[0].position, cr.color_ramp.elements[0].color = 0.36, (0.72, 0.74, 0.78, 1)
    cr.color_ramp.elements[1].position, cr.color_ramp.elements[1].color = 0.66, (1.16, 1.1, 1.0, 1)
    nt.links.new(clouds.outputs['Fac'], cr.inputs['Fac'])
    mul = node(nt, 'ShaderNodeMixRGB', Fac=1.0)
    mul.blend_type = 'MULTIPLY'
    nt.links.new(ramp.outputs['Color'], mul.inputs['Color1'])
    nt.links.new(cr.outputs['Color'], mul.inputs['Color2'])
    nt.links.new(mul.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.85
    # foschia del mattino: una scatola d'aria appena opaca, i dettagli lontani si velano
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 75))
    box = bpy.context.active_object
    box.scale = (1000, 1000, 160)
    m = bpy.data.materials.new('foschia')
    m.use_nodes = True
    m.node_tree.nodes.clear()
    out = node(m.node_tree, 'ShaderNodeOutputMaterial')
    fog = node(m.node_tree, 'ShaderNodeVolumePrincipled', Color=geo.hex_rgba('#d5d8d6'), Density=0.0012, Anisotropy=0.2)
    m.node_tree.links.new(fog.outputs['Volume'], out.inputs['Volume'])
    box.data.materials.append(m)


VISTE = {
    # nome: (posizione xyz del gioco, punto guardato, obiettivo mm)
    'barca': ((8.1, 2.12, -158.6), (4, 7.5, -60), 22),
    'sabbia': ((24, 1.75, -82), (-8, 8, 30), 24),
    'muro': ((7, 4.7, -6.2), (60, 1.6, 0.5), 25),
    'salita': ((47, 6.0, 56), (54, 24, 112), 22),
    'postazione': ((37.6, 33.6, 123.5), (-6, -6, -110), 21),
    'gola': ((-50, 6.6, -14), (-64, 13, 80), 23),
    'alto': ((118, 78, -150), (-12, 4, 8), 27),
}


def main():
    global sc
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.setup_materials(textures())
    if '--esporta' in ARGS:
        esporta()
        return
    by = modules()
    if '--pezzi' in ARGS:
        pezzi(by)
        return
    sc = render.setup_scene((1600, 900))
    d = json.loads(Path(ARGS[0]).read_text())
    light()
    terrain(d)
    sea(d)
    ships()
    missing = set()
    for p in d['placements']:
        src = by.get(p['m'])
        if not src:
            missing.add(p['m'])
            continue
        o = bpy.data.objects.new(p['m'], src.data)
        o.location, o.rotation_euler.z = (p['x'], -p['z'], p['y']), p['ry']
        sc.collection.objects.link(o)
    if missing:
        raise SystemExit(f'pezzi mancanti: {missing}')
    smoke(d['smoke'])
    soldiers(d)
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
    sc.view_settings.exposure = 0.45
    try:
        sc.eevee.use_raytracing = True
        sc.eevee.volumetric_end = 700
        sc.eevee.volumetric_tile_size = '4'
        sc.eevee.volumetric_samples = 96
        sc.eevee.shadow_ray_count = 2
    except (AttributeError, TypeError):
        pass
    if '--blend' in ARGS:
        bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'Omaha_Dog_Green.blend'), compress=True)
    only = ARGS[ARGS.index('--viste') + 1].split(',') if '--viste' in ARGS else list(VISTE)
    for name in only:
        (x, y, z), (tx, ty, tz), lens = VISTE[name]
        cam = render.camera((x, -z, y), (tx, -tz, ty), lens, f'cam_{name}')
        cam.data.clip_end = 4000
        render.render(OUT / f'omaha_{name}.png')


if __name__ == '__main__':
    main()
