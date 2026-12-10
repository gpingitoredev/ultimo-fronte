"""
Esporta le mani della visuale in prima persona (client/public/models/hands.glb).

Due oggetti: "hand_r" (origine = impugnatura) e "hand_l" (origine = appoggio sotto il paramano),
già nelle coordinate dell'arma, così nel gioco basta metterle a (0,0,0) e nel punto "support".

Uso:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_hands.py
"""
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from common import geo  # noqa: E402
from soldier import hands  # noqa: E402

OUT = ROOT / 'client' / 'public' / 'models' / 'hands.glb'


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    skin = geo.make_material('skin', '#c08a68', 0.62)
    objs = []
    for name, fn in (('hand_r', hands.grip_right), ('hand_l', hands.grip_left)):
        bm, _ = fn()
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(skin)
        for p in me.polygons:
            p.use_smooth = True
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        objs.append(o)
    for o in objs:
        o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), use_selection=True, export_format='GLB', export_yup=True,
                              export_apply=True, export_materials='EXPORT', export_animations=False)
    print(f'[export] {OUT} ({OUT.stat().st_size // 1024} KB)')
    w = lambda v: [round(v.x, 4), round(v.z, 4), round(-v.y, 4)]  # noqa: E731
    print('WRIST_R', w(hands.WRIST_R), 'WRIST_L', w(hands.WRIST_L))


if __name__ == '__main__':
    main()
