"""
Genera il cielo HDRI di tardo pomeriggio (equirettangolare, .hdr) con il cielo fisico di Blender.

Uso:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_sky.py

Output:
  client/public/env/sky.hdr     panorama HDR 2048x1024 (cielo + luce ambiente nel gioco)
  client/public/env/sky.json    posizione del sole nell'immagine (u, v), così la luce
                                del gioco coincide esattamente con il sole del cielo
  docs/previews/sky.png         anteprima
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from borgo.textures import save_png  # noqa: E402

OUT = ROOT / 'client' / 'public' / 'env'
W, H = 2048, 1024
SUN_ELEVATION = 8.0   # gradi sopra l'orizzonte: tardo pomeriggio
SUN_ROTATION = 230.0   # gradi


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 8
    sc.cycles.use_denoising = False
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100

    world = bpy.data.worlds.new('Sky')
    world.use_nodes = True
    nt = world.node_tree
    bg = next(n for n in nt.nodes if n.type == 'BACKGROUND')
    sky = nt.nodes.new('ShaderNodeTexSky')
    sky.sky_type = 'MULTIPLE_SCATTERING'
    sky.sun_elevation = math.radians(SUN_ELEVATION)
    sky.sun_rotation = math.radians(SUN_ROTATION)
    sky.sun_size = math.radians(1.2)
    sky.sun_intensity = 0.6
    sky.altitude = 300
    sky.air_density = 2.2
    sky.aerosol_density = 6.0   # foschia calda
    sky.ozone_density = 1.0
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.35
    sc.world = world

    cam_data = bpy.data.cameras.new('Pano')
    cam_data.type = 'PANO'
    cam_data.panorama_type = 'EQUIRECTANGULAR'
    cam = bpy.data.objects.new('Pano', cam_data)
    sc.collection.objects.link(cam)
    cam.rotation_euler = (math.radians(90), 0, 0)
    sc.camera = cam

    sc.render.image_settings.file_format = 'HDR'
    path = OUT / 'sky.hdr'
    sc.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)

    # posizione del sole: il pixel più luminoso
    img = bpy.data.images.load(str(path))
    px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)[..., :3]
    lum = px @ np.array([0.2126, 0.7152, 0.0722])
    y, x = np.unravel_index(np.argmax(lum), lum.shape)
    u, v = (x + 0.5) / W, (y + 0.5) / H   # v: 0 in basso
    (OUT / 'sky.json').write_text(json.dumps({'sunU': round(u, 5), 'sunV': round(v, 5),
                                              'sunElevationDeg': SUN_ELEVATION}, indent=1))
    print(f'[sky] sole a u={u:.3f} v={v:.3f}')

    # anteprima con tone mapping semplice
    exposure = 0.8 / float(np.percentile(px.mean(axis=-1), 85))  # esposizione automatica
    t = 1 - np.exp(-px * exposure)
    t = np.where(t <= 0.0031308, t * 12.92, 1.055 * np.power(np.clip(t, 0, 1), 1 / 2.4) - 0.055)
    save_png(ROOT / 'docs' / 'previews' / 'sky.png', t[::2, ::2])


if __name__ == '__main__':
    main()
