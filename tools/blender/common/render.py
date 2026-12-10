"""Scena e luci per le anteprime renderizzate (non fanno parte del gioco)."""
import math

import bpy
from mathutils import Vector

from . import geo


def setup_scene(res=(1600, 900)):
    sc = bpy.context.scene
    for engine in ('BLENDER_EEVEE_NEXT', 'BLENDER_EEVEE'):
        try:
            sc.render.engine = engine
            break
        except TypeError:
            continue
    try:
        sc.eevee.taa_render_samples = 32
    except AttributeError:
        pass
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.film_transparent = False
    sc.render.image_settings.file_format = 'PNG'

    world = bpy.data.worlds.new('PreviewWorld')
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = geo.hex_rgba('#c9b79a')
    bg.inputs['Strength'].default_value = 0.9
    sc.world = world

    # sole caldo di tardo pomeriggio + luce di riempimento fredda
    sun = bpy.data.lights.new('Sun', 'SUN')
    sun.energy = 3.5
    sun.color = (1.0, 0.86, 0.68)
    sun.angle = math.radians(4)
    so = bpy.data.objects.new('Sun', sun)
    so.rotation_euler = (math.radians(50), 0, math.radians(-35))
    sc.collection.objects.link(so)
    fill = bpy.data.lights.new('Fill', 'SUN')
    fill.energy = 0.8
    fill.color = (0.75, 0.85, 1.0)
    fo = bpy.data.objects.new('Fill', fill)
    fo.rotation_euler = (math.radians(60), 0, math.radians(150))
    sc.collection.objects.link(fo)

    ground_mat = geo.make_material('preview_ground', '#9c8a6e', 0.95)
    bpy.ops.mesh.primitive_plane_add(size=40)
    g = bpy.context.active_object
    g.data.materials.append(ground_mat)
    return sc


def camera(loc, target, lens=50, name='Cam'):
    cam = bpy.data.cameras.new(name)
    cam.lens = lens
    obj = bpy.data.objects.new(name, cam)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = Vector(loc)
    d = Vector(target) - Vector(loc)
    obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = obj
    return obj


def render(path):
    bpy.context.scene.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def contact_sheet(paths, out, cols=4):
    """Unisce più immagini della stessa dimensione in una griglia."""
    import numpy as np
    imgs = []
    for p in paths:
        im = bpy.data.images.load(str(p))
        w, h = im.size
        a = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)
        imgs.append(a)
        bpy.data.images.remove(im)
    h, w = imgs[0].shape[:2]
    rows = (len(imgs) + cols - 1) // cols
    sheet = np.ones((rows * h, cols * w, 4), dtype=np.float32)
    for i, a in enumerate(imgs):
        r, c = divmod(i, cols)
        # le righe dei pixel di Blender partono dal basso
        y0 = (rows - 1 - r) * h
        sheet[y0:y0 + h, c * w:(c + 1) * w] = a
    img = bpy.data.images.new('sheet', cols * w, rows * h, alpha=True)
    img.pixels = sheet.ravel()
    img.filepath_raw = str(out)
    img.file_format = 'PNG'
    img.save()
