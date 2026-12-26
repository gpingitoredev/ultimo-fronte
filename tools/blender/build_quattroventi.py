"""
QUATTROVENTI: esporta i pezzi dell'isola e i personaggi, o monta la mappa intera in Blender.

  BLENDER -b --factory-startup --python-exit-code 1 -P tools/blender/build_quattroventi.py -- --pezzi --personaggi
  pnpm --filter @uf/server exec tsx "$PWD/tools/blender/dump_quattroventi.ts" /tmp/quattroventi.json
  BLENDER -P tools/blender/build_quattroventi.py -- --mappa /tmp/quattroventi.json [--salva]

--pezzi       client/public/models/quattroventi/pezzi.glb e le collisioni
--personaggi  client/public/models/quattroventi/{brina,duna,fronda,brace}.glb
--mappa       la mappa vera, montata con gli stessi dati del gioco (--salva scrive Quattroventi.blend)
"""
import json
import sys
from pathlib import Path

import bpy

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
from quattroventi import mappa, pezzi  # noqa: E402

MODELLI = ROOT / 'client' / 'public' / 'models' / 'quattroventi'
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def esporta_pezzi():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    coll = {}
    for p in pezzi.TUTTI():
        p.build()
        coll[p.name] = {'category': p.category, 'colliders': p.colliders_threejs()}
    MODELLI.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(MODELLI / 'pezzi.glb'), export_format='GLB', export_yup=True, export_apply=False, export_vertex_color='ACTIVE', export_normals=False, export_animations=False)
    out = ROOT / 'shared' / 'src' / 'maps' / 'quattroventi' / 'pezzi.colliders.json'
    out.write_text(json.dumps(coll, separators=(',', ':')))
    print(f'[pezzi] {len(coll)} pezzi, {(MODELLI / "pezzi.glb").stat().st_size // 1024} KB')


if __name__ == '__main__':
    if '--pezzi' in ARGS:
        esporta_pezzi()
    if '--personaggi' in ARGS:
        from quattroventi import personaggi
        personaggi.esporta(MODELLI)
    if '--mappa' in ARGS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        mappa.monta(json.loads(Path(ARGS[ARGS.index('--mappa') + 1]).read_text()))
        if '--salva' in ARGS:
            bpy.ops.wm.save_as_mainfile(filepath=str(HERE / 'Quattroventi.blend'), compress=True)
