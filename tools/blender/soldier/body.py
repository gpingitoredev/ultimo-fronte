"""
Corpo del soldato e equipaggiamento delle tre fazioni.

Ogni parte è "rigida": appartiene a un solo osso. Le giunture (spalle,
gomiti, ginocchia) sono coperte da sfere che si sovrappongono, come nei
personaggi low-poly classici.
"""
import bmesh
from mathutils import Vector

from common import geo

from . import helmets
from .rig import BONES

HEAD = {b[0]: Vector(b[2]) for b in BONES}
TAIL = {b[0]: Vector(b[3]) for b in BONES}

# ------------------------------------------------------------------ fazioni
# Colori in sRGB. Niente insegne, gradi o simboli.
FACTIONS = {
    'us': dict(
        label='Stati Uniti',
        helmet='m1',
        colors=dict(
            tunic='#6f6a4a', tunic_dark='#5f5a3d', trousers='#635d42', webbing='#a99b72',
            lower_leg='#b3a57c', boots='#5b3d27', helmet='#4f5536', strap='#8f845e',
            pack='#9c8f63', metal='#3b3b37', skin='#d8a684', hair='#4a3424', roll='#7d7a5c',
        ),
    ),
    'de': dict(
        label='Germania',
        helmet='stahlhelm',
        colors=dict(
            tunic='#5d6352', tunic_dark='#4d5345', trousers='#5a5d53', webbing='#25221e',
            lower_leg='#1d1b19', boots='#1d1b19', helmet='#4b5048', strap='#2a2622',
            pack='#6d6851', metal='#3d4038', skin='#dcae8c', hair='#8a6a42', roll='#55594a',
        ),
    ),
    'ru': dict(
        label='Unione Sovietica',
        helmet='ssh40',
        colors=dict(
            tunic='#8e8257', tunic_dark='#7b7049', trousers='#6c6546', webbing='#5c4129',
            lower_leg='#7a7360', boots='#33271d', helmet='#45502f', strap='#5c4129',
            pack='#8a7e5e', metal='#3a3a34', skin='#d4a283', hair='#3b2c20', roll='#6b5f4b',
        ),
    ),
}


def materials(faction):
    c = FACTIONS[faction]['colors']
    m = {}
    rough = dict(metal=0.5, helmet=0.62, boots=0.55, skin=0.7, webbing=0.75)
    for key, hexc in c.items():
        metallic = 0.35 if key == 'metal' else (0.15 if key == 'helmet' else 0.0)
        m[key] = geo.make_material(f'{faction}_{key}', hexc, rough.get(key, 0.9), metallic)
    m['eye'] = geo.make_material('eye', '#1a1512', 0.4)
    return m


# ------------------------------------------------------------------ corpo

def _legs(b, m, f):
    for s, side in ((1, 'L'), (-1, 'R')):
        hip, knee, ankle = HEAD[f'thigh.{side}'], HEAD[f'shin.{side}'], HEAD[f'foot.{side}']
        b.add(geo.cyl(hip + Vector((0, 0, 0.03)), knee, 0.088, 0.066), m['trousers'], f'thigh.{side}')
        b.add(geo.sphere(knee, (0.064, 0.066, 0.064), 8, 6), m['trousers'], f'shin.{side}', smooth=True)
        if f == 'us':
            # pantaloni fino a metà polpaccio, ghette di tela, scarponcini marroni
            mid = knee.lerp(ankle, 0.42)
            b.add(geo.cyl(knee, mid, 0.062, 0.058), m['trousers'], f'shin.{side}')
            b.add(geo.cyl(mid + Vector((0, 0, 0.01)), ankle + Vector((0, 0, -0.01)), 0.06, 0.054), m['lower_leg'], f'shin.{side}')
            for k in range(3):  # fibbie delle ghette
                p = mid.lerp(ankle, 0.2 + 0.3 * k) + Vector((0.055 * s, 0, 0))
                b.add(geo.box(p, (0.012, 0.02, 0.012), 0.0), m['metal'], f'shin.{side}')
        elif f == 'de':
            # stivali alti di cuoio nero
            top = knee.lerp(ankle, 0.15)
            b.add(geo.cyl(knee, top, 0.062, 0.062), m['trousers'], f'shin.{side}')
            b.add(geo.cyl(top + Vector((0, 0, 0.015)), ankle + Vector((0, 0, -0.02)), 0.067, 0.056), m['boots'], f'shin.{side}')
        else:
            # pantaloni sbuffanti, fasce mollettiere grigie
            top = knee.lerp(ankle, 0.35)
            b.add(geo.cyl(knee, top, 0.07, 0.06), m['trousers'], f'shin.{side}')
            b.add(geo.cyl(top, ankle + Vector((0, 0, -0.015)), 0.058, 0.052), m['lower_leg'], f'shin.{side}')
            for k in range(4):  # spire delle fasce
                p = top.lerp(ankle, 0.12 + 0.24 * k)
                b.add(geo.cyl(p, p + Vector((0, 0, 0.012)), 0.06 - 0.002 * k), m['tunic_dark'], f'shin.{side}')
        # scarpone
        b.add(geo.box((0.1 * s, -0.035, 0.05), (0.105, 0.27, 0.1), 0.015, taper=(0.95, 0.85)), m['boots'], f'foot.{side}')
        b.add(geo.box((0.1 * s, -0.035, 0.008), (0.11, 0.28, 0.016), 0.0), m['webbing' if f == 'de' else 'boots'], f'foot.{side}')


def _torso(b, m, f):
    # bacino e coda della giacca
    b.add(geo.box((0, 0.0, 0.92), (0.33, 0.2, 0.18), 0.02, taper=(1.05, 1.05)), m['trousers'], 'hips')
    b.add(geo.box((0, 0.0, 0.98), (0.355, 0.225, 0.13), 0.015, taper=(0.98, 0.98)), m['tunic'], 'hips')
    # tronco
    b.add(geo.box((0, 0.0, 1.14), (0.34, 0.21, 0.22), 0.02, taper=(1.04, 1.04)), m['tunic'], 'spine')
    b.add(geo.box((0, 0.0, 1.34), (0.37, 0.225, 0.24), 0.025, taper=(0.92, 0.95)), m['tunic'], 'chest')
    # colletto
    collar = m['tunic_dark']
    b.add(geo.cyl((0, 0.005, 1.44), (0, 0.005, 1.505), 0.068, 0.06, 10), collar, 'chest')
    # tasche sul petto con patta
    for s in (1, -1):
        b.add(geo.box((0.085 * s, -0.115, 1.33), (0.1, 0.014, 0.1), 0.004), m['tunic_dark'], 'chest')
        b.add(geo.box((0.085 * s, -0.121, 1.375), (0.105, 0.012, 0.03), 0.003), m['tunic'], 'chest')
    # bottoni
    for k in range(4):
        b.add(geo.box((0, -0.116, 1.42 - 0.09 * k), (0.016, 0.01, 0.016), 0.0), m['metal'], 'chest' if k < 2 else 'spine')
    # spalle
    for s, side in ((1, 'L'), (-1, 'R')):
        b.add(geo.sphere(HEAD[f'upper_arm.{side}'] + Vector((-0.012 * s, 0, -0.01)), (0.072, 0.075, 0.07), 10, 7), m['tunic'], f'upper_arm.{side}', smooth=True)


def _arms(b, m, f):
    for s, side in ((1, 'L'), (-1, 'R')):
        sh, el, wr, tip = HEAD[f'upper_arm.{side}'], HEAD[f'forearm.{side}'], HEAD[f'hand.{side}'], TAIL[f'hand.{side}']
        b.add(geo.cyl(sh, el, 0.058, 0.05), m['tunic'], f'upper_arm.{side}')
        b.add(geo.sphere(el, (0.05, 0.05, 0.05), 8, 6), m['tunic'], f'forearm.{side}', smooth=True)
        b.add(geo.cyl(el, wr + Vector((0, 0, 0.015)), 0.049, 0.043), m['tunic'], f'forearm.{side}')
        b.add(geo.cyl(wr + Vector((0, 0, 0.045)), wr + Vector((0, 0, 0.012)), 0.047, 0.047), m['tunic_dark'], f'forearm.{side}')
        # mano chiusa a pugno + pollice
        fist = wr.lerp(tip, 0.5)
        b.add(geo.box(fist, (0.055, 0.085, 0.095), 0.014), m['skin'], f'hand.{side}')
        b.add(geo.box(fist + Vector((-0.012 * s, -0.045, 0.012)), (0.025, 0.03, 0.05), 0.008), m['skin'], f'hand.{side}')


def _head(b, m, f):
    b.add(geo.cyl((0, 0.005, 1.45), (0, 0.005, 1.6), 0.05, 0.048, 8), m['skin'], 'neck')
    b.add(geo.sphere((0, -0.005, 1.66), (0.087, 0.1, 0.118), 12, 9), m['skin'], 'head', smooth=True)
    # mascella e mento
    b.add(geo.box((0, -0.045, 1.585), (0.115, 0.09, 0.055), 0.018, taper=(1.12, 1.0)), m['skin'], 'head')
    # naso, bocca, orecchie, occhi, sopracciglia
    b.add(geo.box((0, -0.106, 1.638), (0.024, 0.028, 0.04), 0.006, taper=(0.7, 0.45)), m['skin'], 'head')
    b.add(geo.box((0, -0.095, 1.603), (0.04, 0.006, 0.007), 0.0), m['hair'], 'head')
    for s in (1, -1):
        b.add(geo.box((0.089 * s, 0.0, 1.652), (0.018, 0.034, 0.05), 0.006), m['skin'], 'head')
        b.add(geo.box((0.033 * s, -0.094, 1.664), (0.019, 0.012, 0.012), 0.0), m['eye'], 'head')
        b.add(geo.box((0.034 * s, -0.099, 1.681), (0.03, 0.012, 0.008), 0.0), m['hair'], 'head')
    # capelli corti sulla nuca, sotto l'elmetto
    b.add(geo.box((0, 0.075, 1.645), (0.14, 0.035, 0.06), 0.015), m['hair'], 'head')
    helmets.build_helmet(b, FACTIONS[f]['helmet'], m['helmet'], m['strap'], m['metal'])


# ------------------------------------------------------------------ equipaggiamento

def _belt(b, m, f, y_front=-0.122):
    z = 1.03
    # cinturone ellittico che segue il giro vita
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=28, radius1=1.0, radius2=1.0, depth=0.05)
    bmesh.ops.scale(bm, vec=(0.172, 0.126, 1.0), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0.002, z), verts=bm.verts)
    b.add(bm, m['webbing'], 'spine', smooth=True)
    b.add(geo.box((0, y_front - 0.006, z), (0.06, 0.012, 0.055), 0.0), m['metal'], 'spine')


def _gear_us(b, m):
    _belt(b, m, 'us')
    # cinturone a tasche: 5 tasche per lato
    for s in (1, -1):
        for k in range(5):
            x = s * (0.05 + 0.03 * k) if k < 3 else s * 0.17
            y = -0.13 if k < 3 else -0.08 + 0.07 * (k - 3)
            b.add(geo.box((x, y, 1.02), (0.03 if k < 3 else 0.035, 0.03, 0.07), 0.004, rot=(0, 0, 0 if k < 3 else 90)), m['webbing'], 'spine')
    # bretelle
    for s in (1, -1):
        b.add(geo.box((0.075 * s, -0.12, 1.25), (0.035, 0.012, 0.42), 0.0, rot=(4, 0, -6 * s)), m['webbing'], 'chest')
        b.add(geo.box((0.075 * s, 0.12, 1.25), (0.035, 0.012, 0.42), 0.0, rot=(-4, 0, 6 * s)), m['webbing'], 'chest')
    # zaino da combattimento + coperta arrotolata
    b.add(geo.box((0, 0.17, 1.3), (0.26, 0.1, 0.24), 0.02, taper=(0.95, 0.9)), m['pack'], 'chest')
    b.add(geo.box((0, 0.225, 1.29), (0.2, 0.02, 0.1), 0.008), m['webbing'], 'chest')
    b.add(geo.cyl((-0.15, 0.17, 1.46), (0.15, 0.17, 1.46), 0.045, None, 10), m['roll'], 'chest', smooth=True)
    # borraccia e badile
    b.add(geo.cyl((0.13, 0.11, 0.95), (0.13, 0.11, 1.05), 0.045, None, 10), m['webbing'], 'hips', smooth=True)
    b.add(geo.box((-0.12, 0.15, 0.97), (0.11, 0.03, 0.15), 0.01), m['tunic_dark'], 'hips')


def _gear_de(b, m):
    _belt(b, m, 'de')
    # 3 giberne di cuoio per lato
    for s in (1, -1):
        b.add(geo.box((0.09 * s, -0.142, 1.02), (0.105, 0.04, 0.07), 0.006), m['webbing'], 'spine')
        for k in range(3):
            b.add(geo.box((0.09 * s + (k - 1) * 0.034, -0.163, 1.045), (0.028, 0.006, 0.03), 0.0), m['webbing'], 'spine')
    # bretelle a Y
    for s in (1, -1):
        b.add(geo.box((0.08 * s, -0.12, 1.25), (0.03, 0.012, 0.42), 0.0, rot=(4, 0, -8 * s)), m['webbing'], 'chest')
    b.add(geo.box((0, 0.12, 1.2), (0.03, 0.012, 0.3), 0.0), m['webbing'], 'chest')
    for s in (1, -1):
        b.add(geo.box((0.06 * s, 0.12, 1.38), (0.03, 0.012, 0.18), 0.0, rot=(0, 0, 25 * s)), m['webbing'], 'chest')
    # telo tenda arrotolato e gavetta sulla schiena (telaio d'assalto)
    b.add(geo.box((0, 0.155, 1.3), (0.2, 0.06, 0.22), 0.015), m['webbing'], 'chest')
    b.add(geo.sphere((0, 0.2, 1.33), (0.08, 0.04, 0.085), 10, 6), m['metal'], 'chest', smooth=True)
    b.add(geo.cyl((-0.13, 0.18, 1.2), (0.13, 0.18, 1.2), 0.04, None, 10), m['roll'], 'chest', smooth=True)
    # tascapane, borraccia, contenitore cilindrico della maschera antigas (scanalato)
    b.add(geo.box((-0.15, 0.08, 0.95), (0.06, 0.18, 0.15), 0.02), m['pack'], 'hips')
    b.add(geo.cyl((-0.15, 0.16, 0.92), (-0.15, 0.16, 1.03), 0.042, None, 10), m['metal'], 'hips', smooth=True)
    can = ((0.05, 0.17, 0.96), (0.05, 0.17, 1.24))
    b.add(geo.cyl(*can, 0.058, None, 12), m['tunic'], 'spine', smooth=True)
    for k in range(5):
        z = 0.98 + 0.06 * k
        b.add(geo.cyl((0.05, 0.17, z), (0.05, 0.17, z + 0.012), 0.061, None, 12), m['tunic_dark'], 'spine')
    b.add(geo.cyl((0.05, 0.17, 1.24), (0.05, 0.17, 1.26), 0.062, None, 12), m['tunic_dark'], 'spine')


def _gear_ru(b, m):
    _belt(b, m, 'ru')
    # due giberne marroni
    for s in (1, -1):
        b.add(geo.box((0.09 * s, -0.138, 1.02), (0.07, 0.035, 0.075), 0.008), m['webbing'], 'spine')
    # cappotto arrotolato a tracolla (dalla spalla sinistra al fianco destro)
    b.add(geo.torus((0.01, 0.0, 1.22), 0.215, 0.05, rot=(0, -32, 0), seg_major=18, scale=(1.0, 0.68, 1.0)), m['roll'], 'chest', smooth=True)
    # sacco (veshmeshok) basso sulla schiena con il cordino
    b.add(geo.sphere((0, 0.18, 1.12), (0.13, 0.075, 0.13), 10, 7), m['pack'], 'spine', smooth=True)
    b.add(geo.cyl((0, 0.18, 1.24), (0, 0.18, 1.29), 0.03, 0.045, 8), m['pack'], 'spine')
    for s in (1, -1):
        b.add(geo.box((0.09 * s, -0.12, 1.28), (0.025, 0.01, 0.36), 0.0, rot=(0, 0, -5 * s)), m['tunic_dark'], 'chest')
    # borraccia e badile
    b.add(geo.cyl((0.14, 0.09, 0.95), (0.14, 0.09, 1.04), 0.043, None, 10), m['metal'], 'hips', smooth=True)
    b.add(geo.box((-0.14, 0.12, 0.96), (0.12, 0.025, 0.16), 0.01), m['webbing'], 'hips')


def build_body(builder, faction):
    m = materials(faction)
    _legs(builder, m, faction)
    _torso(builder, m, faction)
    _arms(builder, m, faction)
    _head(builder, m, faction)
    {'us': _gear_us, 'de': _gear_de, 'ru': _gear_ru}[faction](builder, m)
    return m


def build_placeholder_rifle(builder):
    """Fucile segnaposto SOLO per le anteprime (le armi vere arrivano alla tappa 4)."""
    wood = geo.make_material('preview_wood', '#6a4128', 0.6)
    steel = geo.make_material('preview_steel', '#2d2d2d', 0.4, 0.6)
    g = HEAD['weapon']
    # l'arma punta verso -Y in posa di riposo, impugnatura in g
    builder.add(geo.box(g + Vector((0, 0.17, -0.02)), (0.04, 0.3, 0.09), 0.01), wood, 'weapon')
    builder.add(geo.box(g + Vector((0, -0.2, 0.025)), (0.045, 0.5, 0.05), 0.008), wood, 'weapon')
    builder.add(geo.cyl(g + Vector((0, -0.05, 0.06)), g + Vector((0, -0.72, 0.06)), 0.011, None, 6), steel, 'weapon')
    builder.add(geo.box(g + Vector((0, -0.02, 0.055)), (0.05, 0.16, 0.04), 0.005), steel, 'weapon')
