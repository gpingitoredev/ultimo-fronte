"""
Genera il kit modulare del borgo: texture, moduli, collisioni e anteprime.

Uso (dalla cartella del progetto):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      -P tools/blender/build_borgo_modules.py -- [--no-preview]

Output:
  client/public/textures/*.png                    texture (anche per il terreno)
  client/public/models/borgo/modules.glb          tutti i moduli, uno per nodo
  shared/src/maps/borgo/modules.colliders.json    scatole di collisione per modulo
  docs/previews/borgo_*.png                       anteprime
"""
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from borgo import architecture, kit, normandy, props, textures  # noqa: E402
from common import geo, render  # noqa: E402

OUT_TEX = ROOT / 'client' / 'public' / 'textures'
OUT_GLB = ROOT / 'client' / 'public' / 'models' / 'borgo' / 'modules.glb'
OUT_COLL = ROOT / 'shared' / 'src' / 'maps' / 'borgo' / 'modules.colliders.json'
OUT_PREVIEW = ROOT / 'docs' / 'previews'


def build_all():
    tex = textures.generate_all(OUT_TEX)
    kit.setup_materials(tex)
    objs, info = [], {}
    for fn in architecture.ALL + props.ALL + normandy.ALL:
        m = fn()
        obj = m.build()
        objs.append(obj)
        info[m.name] = {'category': m.category, 'colliders': m.colliders_threejs()}
    return objs, info


def export(objs, info):
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=str(OUT_GLB), use_selection=True, export_format='GLB', export_yup=True,
        export_apply=True, export_materials='EXPORT', export_animations=False,
        # niente immagini dentro il .glb: il gioco le carica da /textures (una volta sola, condivise)
        export_image_format='NONE',
    )
    OUT_COLL.write_text(json.dumps(info, indent=1))
    print(f'[export] {OUT_GLB} ({OUT_GLB.stat().st_size // 1024} KB), {len(info)} moduli')


def label(text, cam):
    cu = bpy.data.curves.new('label', 'FONT')
    cu.body = text
    cu.size = 0.05
    cu.align_x = 'CENTER'
    ob = bpy.data.objects.new('label', cu)
    bpy.context.scene.collection.objects.link(ob)
    ob.parent = cam
    ob.location = (0, -0.29, -1.0)
    ob.data.materials.append(geo.make_material('label_mat', '#1c1814', 1.0))
    return ob


def previews(objs):
    render.setup_scene((420, 420))
    sc = bpy.context.scene
    shots = []
    for o in objs:
        o.hide_render = True
    for o in objs:
        o.hide_render = False
        bpy.context.view_layer.update()
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        center = (lo + hi) / 2
        radius = max((hi - lo).length / 2, 0.4)
        d = Vector((0.75, -1.25, 0.65)).normalized()
        cam = render.camera(center + d * radius * 2.9, center, 42, f'cam_{o.name}')
        lab = label(o.name, cam)
        path = OUT_PREVIEW / f'_m_{o.name}.png'
        render.render(path)
        shots.append(path)
        o.hide_render = True
        lab.hide_render = True
    return shots


def place(by_name, name, loc, rot_z=0.0):
    src = by_name[name]
    o = src.copy()
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (0, 0, math.radians(rot_z))
    o.hide_render = False
    return o


def demo_house(objs):
    """Casa di prova 2x2 celle, 2 piani, danneggiata: verifica che i moduli combacino."""
    by = {o.name: o for o in objs}
    C, H, T = kit.C, kit.H, kit.T
    # pavimento della strada
    bpy.ops.mesh.primitive_plane_add(size=40, location=(3, 3, 0.001))
    g = bpy.context.active_object
    g.data.materials.append(kit.mat('cobble'))
    while g.data.uv_layers:
        g.data.uv_layers.remove(g.data.uv_layers[0])
    geo.box_uv(g.data, [0.5])
    front = [['wall_door', 'wall_window'], ['wall_window', 'wall_window_b']]
    back = [['wall', 'wall_broken_a'], ['wall_window', 'wall']]
    left = [['wall_window', 'wall'], ['wall_window_b', 'wall']]
    right = [['wall', 'wall_window'], ['wall_broken_b', 'wall_window']]
    for f in range(2):
        z = f * H
        for i in range(2):
            place(by, front[f][i], (i * C, 0, z), 0)
            place(by, back[f][i], ((i + 1) * C, 2 * C, z), 180)
            place(by, left[f][i], (0, (i + 1) * C, z), -90)
            place(by, right[f][i], (2 * C, i * C, z), 90)
        for cx, cy in ((0, 0), (2 * C, 0), (0, 2 * C), (2 * C, 2 * C)):
            place(by, 'corner', (cx, cy, z))
        for i in range(2):
            for j in range(2):
                if f == 1:
                    place(by, 'floor_broken' if (i, j) == (1, 1) else 'floor', (i * C, j * C, z))
    for i in range(2):
        place(by, 'plinth', (i * C, 0, 0))
        place(by, 'cornice', (i * C, 0, 2 * H))
        place(by, 'cornice', ((i + 1) * C, 2 * C, 2 * H), 180)
    place(by, 'stairs', (0, 0, 0))
    # tetto: colmo lungo X
    zt = 2 * H
    place(by, 'roof_eave', (0, -T / 2, zt))
    place(by, 'roof_slope_broken', (C, -T / 2, zt))
    place(by, 'roof_eave', (C, 2 * C + T / 2, zt), 180)
    place(by, 'roof_eave', (2 * C, 2 * C + T / 2, zt), 180)
    for i in range(2):
        place(by, 'roof_ridge', (i * C, C, zt + kit.KIT['roofRisePerCell'] + 0.02))
    for x in (0, 2 * C):
        place(by, 'gable_low', (x, 0, zt), 90)
        place(by, 'gable_low', (x, 2 * C, zt), -90)
    place(by, 'chimney', (4.6, 4.0, zt + 0.8))
    # dintorni
    place(by, 'rubble_pile', (5.0, -2.2, 0))
    place(by, 'sandbags', (-2.5, -3.0, 0), 20)
    place(by, 'truck_burnt', (11.0, 0.0, 0), 75)
    place(by, 'cypress', (-3.0, 5.0, 0))
    place(by, 'crate', (1.0, -1.4, 0), 15)
    place(by, 'barrel', (2.0, -1.6, 0))


def sky_world():
    hdr = ROOT / 'client' / 'public' / 'env' / 'sky.hdr'
    if not hdr.exists():
        return
    sc = bpy.context.scene
    w = sc.world
    nt = w.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = bpy.data.images.load(str(hdr))
    nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.6
    sky = json.loads((hdr.parent / 'sky.json').read_text())
    elev = (sky['sunV'] - 0.5) * math.pi
    for o in sc.objects:
        if o.type == 'LIGHT' and o.name == 'Sun':
            o.rotation_euler = (math.pi / 2 - elev, 0, math.radians(-40))
            o.data.energy = 4.0
            o.data.color = (1.0, 0.78, 0.55)
        elif o.type == 'LIGHT':
            o.data.energy = 0.0


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    objs, info = build_all()
    export(objs, info)
    if '--no-preview' in sys.argv:
        return
    shots = previews(objs)
    n_arch = len(architecture.ALL)
    render.contact_sheet(shots[:n_arch], OUT_PREVIEW / 'borgo_architettura.png', cols=6)
    n_props = len(props.ALL)
    render.contact_sheet(shots[n_arch:n_arch + n_props], OUT_PREVIEW / 'borgo_oggetti.png', cols=6)
    render.contact_sheet(shots[n_arch + n_props:], OUT_PREVIEW / 'normandia_oggetti.png', cols=5)
    for p in shots:
        p.unlink()
    # casa di prova con il cielo HDRI
    for o in list(bpy.context.scene.objects):
        if o.type in ('CAMERA', 'FONT') or (o.type == 'MESH' and o.name.startswith('Plane')):
            bpy.data.objects.remove(o)
    demo_house(objs)
    sky_world()
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 1600, 1000
    render.camera((-9.0, -13.0, 6.5), (4.0, 2.5, 3.2), 32, 'CamDemo')
    render.render(OUT_PREVIEW / 'borgo_casa_prova.png')
    render.camera((10.5, 10.0, 4.2), (3.0, 2.0, 3.0), 30, 'CamDemo2')
    render.render(OUT_PREVIEW / 'borgo_casa_prova_retro.png')


if __name__ == '__main__':
    main()
