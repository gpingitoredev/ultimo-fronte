"""
Converte le armi del pacchetto Quaternius "Ultimate Gun Pack" (CC0) in .glb pronti per il gioco.

Per ogni arma:
  1. orienta la canna in avanti (-Z in Three.js) e scala a dimensioni reali (per classe);
  2. trova automaticamente i punti chiave analizzando il profilo della mesh:
       impugnatura (mano destra), appoggio (mano sinistra), volata, mirino o cannocchiale,
       caricatore, finestra di espulsione;
  3. sposta l'origine sull'impugnatura ed esporta;
  4. scrive i punti in client/src/weapons/weapons.meta.json.

Le correzioni manuali (quando l'analisi automatica sbaglia) sono in OVERRIDES.

Uso:
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P tools/blender/build_weapons.py -- \
      --src ~/Downloads/Blends [--no-preview]
"""
import argparse
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))

from common import geo, render  # noqa: E402

OUT_GLB = ROOT / 'client' / 'public' / 'models' / 'weapons'
OUT_META = ROOT / 'client' / 'src' / 'weapons' / 'weapons.meta.json'
OUT_PREVIEW = ROOT / 'docs' / 'previews'

# lunghezza reale (m) del modello "tipico" di ogni famiglia: le altre armi della
# famiglia vengono scalate con lo stesso fattore, così restano le differenze di taglia
CLASS_LENGTH = {
    'Pistol': (0.215, 1.83),
    'Revolver': (0.285, 1.98),
    'SubmachineGun': (0.78, 4.0),
    'AssaultRifle': (1.0, 5.42),
    'AssaultRifle2': (0.92, 4.83),
    'Bullpup': (0.74, 4.31),
    'Shotgun': (1.05, 5.45),
    'SniperRifle': (1.18, 7.24),
}

# correzioni manuali dei punti (coordinate Blender dopo la normalizzazione: Y avanti, Z su)
OVERRIDES = {}

MAT_TUNING = {
    'metal': (0.35, 0.85), 'lightmetal': (0.3, 0.85), 'darkmetal': (0.45, 0.75), 'black': (0.55, 0.3),
    'black2': (0.55, 0.3), 'grey': (0.5, 0.4), 'wood': (0.6, 0.0), 'darkwood': (0.6, 0.0),
    'glass': (0.05, 0.2), 'green': (0.7, 0.1), 'main': (0.6, 0.15), 'maindark': (0.6, 0.2), 'mainlight': (0.6, 0.15),
}


def family(name):
    for key in sorted(CLASS_LENGTH, key=len, reverse=True):
        if name.startswith(key + '_') or name.startswith(key):
            return key
    raise ValueError(name)


def load_weapon(path):
    with bpy.data.libraries.load(str(path)) as (src, dst):
        dst.objects = list(src.objects)
    meshes = [o for o in dst.objects if o and o.type == 'MESH']
    for o in meshes:
        bpy.context.scene.collection.objects.link(o)
        o.hide_render = False
        o.hide_viewport = False
    bpy.context.view_layer.update()
    # unisce tutto in un'unica mesh e applica le trasformazioni
    for o in meshes:
        o.data = o.data.copy()
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        o.parent = None
    base = meshes[0]
    if len(meshes) > 1:
        with bpy.context.temp_override(active_object=base, selected_editable_objects=meshes, selected_objects=meshes):
            bpy.ops.object.join()
    return base


def analyse(obj):
    """Punti chiave dell'arma (coordinate Blender, Y = avanti, Z = su)."""
    me = obj.data
    vs = [v.co for v in me.vertices]
    ys = [v.y for v in vs]
    y0, y1 = min(ys), max(ys)
    L = y1 - y0
    n = 80
    top = [-1e9] * n
    bot = [1e9] * n
    for v in vs:
        b = min(n - 1, int((v.y - y0) / L * n))
        top[b] = max(top[b], v.z)
        bot[b] = min(bot[b], v.z)
    for b in range(n):  # riempi eventuali vuoti
        if top[b] < -1e8:
            top[b] = top[b - 1] if b else 0
            bot[b] = bot[b - 1] if b else 0
    yb = lambda b: y0 + (b + 0.5) / n * L  # noqa: E731

    # volata: centro dei vertici più avanzati
    tip = [v for v in vs if v.y > y1 - L * 0.012]
    muzzle = Vector((0, y1, sum(v.z for v in tip) / len(tip)))

    # cannocchiale: vertici di materiale "Glass"
    glass_idx = [i for i, m in enumerate(me.materials) if m and m.name.lower().startswith('glass')]
    scope = None
    if glass_idx:
        gv = set()
        for p in me.polygons:
            if p.material_index in glass_idx:
                gv.update(p.vertices)
        pts = [me.vertices[i].co for i in gv]
        zc = sum(p.z for p in pts) / len(pts)
        yr = min(p.y for p in pts)
        yf = max(p.y for p in pts)
        scope = {'z': zc, 'rear': yr, 'front': yf}

    # sporgenze verso il basso (impugnatura, caricatore, impugnatura anteriore, bipiede):
    # tratti dove il fondo scende sotto quello che c'è sia davanti sia dietro
    fam = obj.name
    is_pistol = fam.startswith('Pistol') or fam.startswith('Revolver')
    W = 7
    depth = [0.0] * n
    for b in range(n):
        back = bot[max(0, b - W):b] or [bot[b]]
        front = bot[b + 1:min(n, b + 1 + W)] or [bot[b]]
        depth[b] = min(max(back), max(front)) - bot[b]
    min_depth = 0.03
    prot = []
    for b in range(int(n * 0.06), int(n * 0.85)):
        if depth[b] > min_depth:
            if prot and b - prot[-1][-1] <= 1:
                prot[-1].append(b)
            else:
                prot.append([b])
    # per ogni sporgenza: il punto più basso
    tips = [min(g, key=lambda b: bot[b]) for g in prot]

    def grip_center(y_hint, z_level, span):
        """Centro del materiale all'altezza z_level vicino a y_hint (l'impugnatura può essere inclinata)."""
        ys_ = sorted(v.y for v in vs if abs(v.z - z_level) < 0.012 and abs(v.y - y_hint) < span)
        if not ys_:
            return y_hint
        clusters = [[ys_[0]]]
        for y in ys_[1:]:
            if y - clusters[-1][-1] > 0.02:
                clusters.append([y])
            else:
                clusters[-1].append(y)
        best = min(clusters, key=lambda c: abs((c[0] + c[-1]) / 2 - y_hint))
        return (best[0] + best[-1]) / 2

    if is_pistol:
        gb = min(range(0, int(n * 0.6)), key=lambda b: bot[b])
        frame = max(bot[int(n * 0.65):n - 1])
        zg = bot[gb] + (frame - bot[gb]) * 0.6
        grip = Vector((0, grip_center(yb(gb) + L * 0.12, zg, L * 0.3), zg))
    else:
        if fam.startswith('Bullpup'):
            # nei bullpup il caricatore è dietro: l'impugnatura è la sporgenza verso metà arma
            # [calciolo], caricatore (dietro), impugnatura, [impugnatura anteriore]
            cand = [t for t in tips if t >= 0.18 * n]
            gb = cand[1] if len(cand) > 1 else int(n * 0.55)
        elif fam.startswith('Shotgun') and not tips:
            gb = int(n * 0.33)
        else:
            # l'impugnatura non è mai in fondo al calcio: scarta le sporgenze del calciolo
            cand = [t for t in tips if 0.18 * n <= t <= 0.55 * n]
            gb = cand[0] if cand else int(n * 0.3)
        recv = min(max(bot[max(0, gb - W):gb] or [bot[gb]]), max(bot[gb + 1:gb + 1 + W] or [bot[gb]]))
        zg = bot[gb] + (recv - bot[gb]) * 0.6
        grip = Vector((0, grip_center(yb(gb), zg, L * 0.08), zg))
    # caricatore: la sporgenza davanti all'impugnatura (dietro, nei bullpup)
    mag = None
    others = [t for t in tips if abs(yb(t) - grip.y) > L * 0.06]
    if others:
        if fam.startswith('Bullpup'):
            cand = [t for t in others if yb(t) < grip.y]
        else:
            cand = [t for t in others if yb(t) > grip.y]
        if cand:
            mb = min(cand, key=lambda t: abs(yb(t) - grip.y))
            mag = Vector((0, yb(mb), bot[mb]))
    foregrip = None
    if fam.startswith('Bullpup'):
        fg = [t for t in tips if yb(t) > grip.y + L * 0.15]
        if fg:
            foregrip = fg[0]

    # appoggio della mano sinistra
    if is_pistol:
        support = grip + Vector((0, -0.01, -0.01))
    elif foregrip is not None:
        support = Vector((0, yb(foregrip), bot[foregrip] + 0.06))
    else:
        sy = grip.y + (muzzle.y - grip.y) * 0.45
        # fondo del paramano vicino alla linea della canna (esclude caricatori e bipiedi che pendono sotto)
        # un raggio dal basso verso l'alto (partendo poco sotto la canna, così salta i caricatori)
        ok, loc, _, _ = obj.ray_cast(Vector((0, sy, muzzle.z - 0.11)), Vector((0, 0, 1)), distance=0.3)
        support = Vector((0, sy, (loc.z if ok else muzzle.z - 0.03) + 0.008))

    # linea di mira (iron sights): sopra il punto più alto della parte anteriore,
    # e sopra qualunque cosa tra l'occhio e la volata
    eye_y = grip.y - 0.12 if not is_pistol else grip.y - 0.25
    if scope:
        sight_z = scope['z']
        eye_y = scope['rear'] - 0.06
    else:
        fb0 = int(n * 0.55)
        front_top = max(top[fb0:n - 1])
        b_eye = max(0, int((max(eye_y, y0) - y0) / L * n))
        b_grip = min(n - 1, int((grip.y - y0) / L * n))
        between = max(top[b_grip:n - 1])
        sight_z = max(front_top, between) + 0.003
    sight = Vector((0, eye_y, sight_z))

    eject = Vector((0.0, grip.y + L * 0.12, top[min(n - 1, int(((grip.y + L * 0.12) - y0) / L * n))] - 0.01))
    return {
        'length': L, 'rear': y0, 'muzzle': muzzle, 'grip': grip, 'support': support, 'sight': sight,
        'scope': scope, 'mag': mag, 'eject': eject, 'pistol': is_pistol,
    }


def to_three(v, origin):
    """Blender (x, y avanti, z su) relativo all'impugnatura → Three.js (x, y su, z indietro)."""
    d = v - origin
    return [round(d.x, 5), round(d.z, 5), round(-d.y, 5)]


def process(path, preview_shots, ads_shots, meta, do_preview):
    name = path.stem
    fam = family(name)
    real, ref = CLASS_LENGTH[fam]
    obj = load_weapon(path)
    obj.name = name
    # canna da +X verso +Y (che in Three.js diventa -Z, "avanti")
    s = real / ref
    obj.data.transform(Matrix.Rotation(math.radians(90), 4, 'Z'))
    obj.data.transform(Matrix.Scale(s, 4))
    # centra di lato
    xs = [v.co.x for v in obj.data.vertices]
    obj.data.transform(Matrix.Translation((-(min(xs) + max(xs)) / 2, 0, 0)))
    obj.data.update()

    pts = analyse(obj)
    for k, v in OVERRIDES.get(name, {}).items():
        pts[k] = Vector(v)
    grip = pts['grip'].copy()

    # materiali "puliti": i file originali hanno due uscite (Principled + Diffuse) e
    # l'esportatore glTF prenderebbe quella senza colore; ricreiamo un Principled semplice
    for i, m in enumerate(obj.data.materials):
        if not m:
            continue
        key = m.name.lower().rstrip('.0123456789')
        bsdf = next((nd for nd in m.node_tree.nodes if nd.type == 'BSDF_PRINCIPLED'), None) if m.use_nodes else None
        col = tuple(bsdf.inputs['Base Color'].default_value) if bsdf else tuple(m.diffuse_color)
        rough, metal = MAT_TUNING.get(key, (0.6, 0.1))
        nm = bpy.data.materials.new(f'{key}')
        nm.use_nodes = True
        nb = next(nd for nd in nm.node_tree.nodes if nd.type == 'BSDF_PRINCIPLED')
        nb.inputs['Base Color'].default_value = col
        nb.inputs['Roughness'].default_value = rough
        nb.inputs['Metallic'].default_value = metal
        nm.diffuse_color = col
        obj.data.materials[i] = nm

    if do_preview:
        markers = []
        for key, col in (('grip', '#ff2020'), ('support', '#2060ff'), ('muzzle', '#ffd000'), ('sight', '#20ff40'), ('eject', '#ff00ff')):
            mk = bpy.data.objects.new(f'mk_{key}', bpy.data.meshes.new('mk'))
            bm = geo.sphere(pts[key], (0.012, 0.012, 0.012), 8, 6)
            bm.to_mesh(mk.data)
            bm.free()
            mk.data.materials.append(geo.make_material(f'mk_{key}', col, 0.5))
            bpy.context.scene.collection.objects.link(mk)
            markers.append(mk)
        c = Vector((0, pts['rear'] + pts['length'] / 2, (pts['sight'].z + pts['grip'].z) / 2))
        r = pts['length'] * 0.62
        render.camera(c + Vector((-1, 0, 0.12)).normalized() * r * 2.2, c, 40, f'cam_side_{name}')
        bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 480, 300
        p = OUT_PREVIEW / f'_w_{name}.png'
        render.render(p)
        preview_shots.append(p)
        for mk in markers:
            bpy.data.objects.remove(mk)
        # vista dal mirino: il centro dell'immagine deve cadere sul mirino / cannocchiale
        eye = pts['sight'].copy()
        cam = render.camera(eye, eye + Vector((0, 10, 0)), 50 if pts['scope'] else 35, f'cam_ads_{name}')
        cam.data.clip_start = 0.01
        bpy.context.scene.render.resolution_x, bpy.context.scene.render.resolution_y = 220, 220
        p2 = OUT_PREVIEW / f'_a_{name}.png'
        render.render(p2)
        ads_shots.append(p2)

    # origine sull'impugnatura, poi esporta
    obj.data.transform(Matrix.Translation(-grip))
    obj.data.update()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    OUT_GLB.mkdir(parents=True, exist_ok=True)
    wid = name.lower()
    bpy.ops.export_scene.gltf(filepath=str(OUT_GLB / f'{wid}.glb'), use_selection=True, export_format='GLB',
                              export_yup=True, export_apply=True, export_materials='EXPORT', export_animations=False)
    meta[wid] = {
        'source': path.name,
        'family': fam,
        'length': round(pts['length'], 4),
        'grip': [0, 0, 0],
        'support': to_three(pts['support'], grip),
        'muzzle': to_three(pts['muzzle'], grip),
        'sight': to_three(pts['sight'], grip),
        'eject': to_three(pts['eject'], grip),
        'mag': to_three(pts['mag'], grip) if pts['mag'] else None,
        'scope': bool(pts['scope']),
    }
    bpy.data.objects.remove(obj)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=str(Path.home() / 'Downloads' / 'Blends'))
    ap.add_argument('--no-preview', action='store_true')
    ap.add_argument('--only', default='')
    args = ap.parse_args(argv)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not args.no_preview:
        render.setup_scene((360, 220))
    files = sorted(Path(args.src).expanduser().glob('*.blend'))
    if args.only:
        files = [f for f in files if args.only in f.stem]
    meta, shots, ads = {}, [], []
    for f in files:
        process(f, shots, ads, meta, not args.no_preview)
        print(f'[arma] {f.stem}')
    OUT_META.parent.mkdir(parents=True, exist_ok=True)
    if not args.only:
        OUT_META.write_text(json.dumps(meta, indent=1))
    if shots:
        render.contact_sheet(shots, OUT_PREVIEW / 'armi_lato.png', cols=5)
        render.contact_sheet(ads, OUT_PREVIEW / 'armi_mira.png', cols=8)
        for p in shots + ads:
            p.unlink()


if __name__ == '__main__':
    main()
