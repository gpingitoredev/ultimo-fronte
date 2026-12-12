"""
Genera i soldati di Ultimo Fronte, li esporta in .glb e renderizza le anteprime.

Uso (dalla cartella del progetto):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
      -P tools/blender/build_soldiers.py -- [--no-export] [--no-preview] [--static]

  --static      niente animazioni (più veloce, per provare le forme)
  --no-export   non scrive i .glb
  --no-preview  non renderizza le immagini

Output:
  client/public/models/soldiers/{us,de,ru}.glb
  docs/previews/*.png
"""
import argparse
import math
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from common import geo, render  # noqa: E402
from soldier import anims, body, tailored, rig  # noqa: E402

OUT_MODELS = ROOT / 'client' / 'public' / 'models' / 'soldiers'
OUT_PREVIEW = ROOT / 'docs' / 'previews'


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--static', action='store_true')
    ap.add_argument('--no-export', action='store_true')
    ap.add_argument('--no-preview', action='store_true')
    return ap.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_soldier(faction, with_rifle=False):
    arm = rig.create_armature(f'{faction}_rig')
    mesh = tailored.build(faction, arm)
    rifle = None
    if with_rifle:
        rb = geo.Builder()
        body.build_placeholder_rifle(rb)
        rifle = rb.build(f'{faction}_preview_rifle')
        rig.bind(rifle, arm)
    return arm, mesh, rifle


def export_glb(faction, arm, mesh, path):
    bpy.ops.object.select_all(action='DESELECT')
    arm.select_set(True)
    mesh.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.export_scene.gltf(
        filepath=str(path),
        use_selection=True,
        export_format='GLB',
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_animation_mode='ACTIONS',
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_def_bones=False,
        export_materials='EXPORT',
        export_vertex_color='ACTIVE',
        # GLTFLoader ricava le normali di faccia nello shader, senza sdoppiare
        # i vertici agli spigoli. Le superfici restano piatte anche in movimento.
        export_normals=False,
    )
    print(f'[export] {path} ({path.stat().st_size // 1024} KB)')


def main():
    args = parse_args()
    OUT_MODELS.mkdir(parents=True, exist_ok=True)
    OUT_PREVIEW.mkdir(parents=True, exist_ok=True)
    factions = ['us', 'de', 'ru']

    # 1) export: una scena pulita per fazione
    if not args.no_export:
        for f in factions:
            clear_scene()
            arm, mesh, _ = build_soldier(f)
            if not args.static:
                anims.create_all(arm)
            export_glb(f, arm, mesh, OUT_MODELS / f'{f}.glb')

    if args.no_preview:
        return

    # 2) anteprime: tutti e tre insieme
    clear_scene()
    render.setup_scene()
    rigs = {}
    for i, f in enumerate(factions):
        arm, mesh, rifle = build_soldier(f, with_rifle=True)
        arm.location.x = (i - 1) * 0.9
        rigs[f] = arm
        if not args.static:
            anims.create_all(arm)
            anims.set_action(arm, 'idle', 1)

    bpy.context.view_layer.update()
    render.camera((2.6, -5.2, 1.45), (0, 0, 0.95), 50, 'CamLineup')
    render.render(OUT_PREVIEW / 'lineup_front.png')
    render.camera((-2.4, 5.0, 1.6), (0, 0, 0.95), 50, 'CamBack')
    render.render(OUT_PREVIEW / 'lineup_back.png')

    # elmetti di profilo: ruotiamo i soldati di 90° e avviciniamo la camera
    for i, f in enumerate(factions):
        rigs[f].rotation_euler.z = math.radians(90)
        rigs[f].location.x = (i - 1) * 0.42
    bpy.context.view_layer.update()
    render.camera((0, -4.2, 1.72), (0, 0, 1.66), 135, 'CamHelmets')
    render.render(OUT_PREVIEW / 'helmets_side.png')
    for f in factions:
        rigs[f].rotation_euler.z = math.radians(25)
    bpy.context.view_layer.update()
    render.camera((0.4, -4.2, 1.95), (0, 0, 1.68), 120, 'CamHelmets2')
    render.render(OUT_PREVIEW / 'helmets_front.png')

    if args.static:
        return

    # 3) animazioni: un fotogramma significativo di ciascuna, con il soldato americano
    for f in factions:
        rigs[f].rotation_euler.z = 0
        rigs[f].location.x = 50 if f != 'us' else 0
    arm = rigs['us']
    shots = []
    bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 480, 600
    for name, frame in anims.PREVIEW_FRAMES:
        anims.set_action(arm, name, frame)
        bpy.context.view_layer.update()
        render.camera((2.4, -3.4, 1.25), (0, 0, 0.8), 42, f'Cam_{name}_{frame}')
        path = OUT_PREVIEW / f'_anim_{name}_{frame}.png'
        render.render(path)
        shots.append(path)
    render.contact_sheet(shots, OUT_PREVIEW / 'animations.png', cols=5)
    for pth in shots:
        pth.unlink()

if __name__ == '__main__':
    main()
