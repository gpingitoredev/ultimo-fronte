"""
I quattro corridori del vento. Stesso scheletro (19 ossa) e stesse 12 animazioni dei soldati di
Ultimo Fronte, corpi nuovi: proporzioni da giocattolo, mani e stivali grandi, una maschera che si
riconosce da lontano. Ogni parte segue un solo osso.

  Brina   Tramontana  parka, cappuccio di pelo, occhialoni
  Duna    Scirocco    turbante, mantella corta, visiera d'ottone
  Fronda  Ponente     spirito del bosco: corteccia, muschio e criniera di foglie
  Brace   Levante     fabbro del vulcano: maschera da saldatore, corazza, cresta di fuoco
"""
import math
from pathlib import Path

import bpy

from . import base
from .base import Pezzo, Vector, foglia, geo, ruota

from soldier import anims, rig  # noqa: E402

LATI = ((1, 'L'), (-1, 'R'))


def _gambe(p, c, largo=1.0):
    for s, k in LATI:
        th, sh, ft = f'thigh.{k}', f'shin.{k}', f'foot.{k}'
        p.add(geo.cyl((0.1 * s, 0, 0.95), (0.105 * s, 0, 0.5), 0.115 * largo, 0.095 * largo, 8), c['calzoni'], th)
        p.add(geo.sphere((0.103 * s, -0.005, 0.51), (0.1 * largo, 0.1 * largo, 0.095), 8, 6), c['calzoni'], sh)
        p.add(geo.box((0.103 * s, -0.085 * largo, 0.52), (0.13, 0.06, 0.15), 0.025), c['duro'], sh)
        p.add(geo.cyl((0.103 * s, 0, 0.5), (0.103 * s, 0.015, 0.3), 0.09 * largo, 0.085 * largo, 8), c['calzoni'], sh)
        p.add(geo.cyl((0.103 * s, 0.01, 0.34), (0.103 * s, 0.015, 0.08), 0.105 * largo, 0.095 * largo, 8), c['stivali'], sh)
        p.add(geo.cyl((0.103 * s, 0.01, 0.3), (0.103 * s, 0.01, 0.37), 0.118 * largo, None, 8), c['bordo'], sh)
        p.add(geo.box((0.105 * s, -0.05, 0.075), (0.175, 0.34, 0.15), 0.045, taper=(0.86, 0.8)), c['stivali'], ft)
        p.add(geo.box((0.105 * s, -0.05, 0.02), (0.19, 0.36, 0.04), 0.012), c['suola'], ft)


def _braccia(p, c, largo=1.0, spalla=0.105):
    for s, k in LATI:
        ua, fa, ha = f'upper_arm.{k}', f'forearm.{k}', f'hand.{k}'
        p.add(geo.sphere((0.205 * s, 0.01, 1.4), (spalla, spalla, spalla), 9, 7), c['maniche'], ua)
        p.add(geo.cyl((0.2 * s, 0.01, 1.39), (0.225 * s, 0.02, 1.13), 0.085 * largo, 0.075 * largo, 8), c['maniche'], ua)
        p.add(geo.sphere((0.225 * s, 0.02, 1.13), (0.078 * largo, 0.078 * largo, 0.078), 8, 6), c['maniche'], fa)
        p.add(geo.cyl((0.225 * s, 0.02, 1.13), (0.24 * s, 0.0, 0.95), 0.074 * largo, 0.07 * largo, 8), c['maniche'], fa)
        p.add(geo.cyl((0.234 * s, 0.006, 1.02), (0.24 * s, 0, 0.9), 0.088 * largo, 0.074 * largo, 8), c['guanti'], fa)
        p.add(geo.cyl((0.232 * s, 0.008, 1.0), (0.233 * s, 0.007, 1.035), 0.096 * largo, None, 8), c['bordo'], fa)
        # pugno grande, attorno all'impugnatura
        p.add(geo.box((0.232 * s, -0.045, 0.85), (0.085, 0.135, 0.12), 0.035), c['guanti'], ha)
        p.add(geo.box((0.2 * s, -0.075, 0.885), (0.05, 0.075, 0.05), 0.018), c['guanti'], ha)


def _busto(p, c, sx=1.0, sy=1.0):
    p.add(geo.box((0, 0, 0.95), (0.34 * sx, 0.23 * sy, 0.17), 0.05), c['calzoni'], 'hips')
    p.add(geo.box((0, 0, 1.03), (0.37 * sx, 0.26 * sy, 0.075), 0.02), c['cintura'], 'hips')
    p.add(geo.box((0, -0.135 * sy, 1.03), (0.09, 0.03, 0.09), 0.012), c['oro'], 'hips')
    p.add(geo.box((0, 0, 1.15), (0.36 * sx, 0.25 * sy, 0.2), 0.045, taper=(1.06, 1.04)), c['corpo'], 'spine')
    p.add(geo.box((0, 0, 1.34), (0.4 * sx, 0.27 * sy, 0.25), 0.06, taper=(0.9, 0.92)), c['corpo'], 'chest')


def _viso(p, pelle, alto=1.64):
    p.add(geo.cyl((0, 0.005, 1.43), (0, 0.005, 1.58), 0.075, 0.07, 8), pelle, 'neck')
    p.add(geo.box((0, -0.005, alto), (0.225, 0.235, 0.255), 0.07), pelle, 'head')


def brina():
    p = Pezzo('brina', 'corpo', 71, ombra=1, var=0.045)
    B, G, A, S = '#f4f8fb', '#cfe0ea', '#2f8fd0', '#1f4e79'
    c = dict(calzoni=S, duro=G, stivali='#7a5238', bordo=B, suola='#3a2a20', maniche=A, guanti='#e8a13a', cintura='#7a5238', oro='#f2b632', corpo=A)
    _gambe(p, c, 1.08); _braccia(p, c, 1.12, 0.12); _busto(p, c, 1.08, 1.16)
    # parka: falda imbottita, bordo di pelo, alamari
    p.add(geo.cyl((0, 0, 0.82), (0, 0, 1.02), 0.255, 0.2, 10), A, 'hips'); p.add(geo.torus((0, 0, 0.83), 0.235, 0.05, seg_major=12, seg_minor=6), B, 'hips')
    p.add(geo.box((0, -0.155, 1.24), (0.075, 0.03, 0.4), 0.012), B, 'chest')
    for z in (1.12, 1.23, 1.34):
        p.add(geo.box((0, -0.175, z), (0.16, 0.02, 0.025), 0.006), '#7a5238', 'chest' if z > 1.2 else 'spine')
    p.add(geo.torus((0, 0.0, 1.475), 0.14, 0.062, seg_major=12, seg_minor=6), B, 'chest')
    # testa: cappuccio, corona di pelo, occhialoni
    _viso(p, '#e9b594')
    p.add(geo.sphere((0, 0.045, 1.68), (0.185, 0.185, 0.19), 12, 9), A, 'head')
    p.add(ruota(geo.torus((0, 0, 0), 0.158, 0.05, seg_major=14, seg_minor=6), (90, 0, 0)), B, 'head') if False else None
    for k in range(13):
        a = k * 2 * math.pi / 13
        p.add(geo.sphere((math.cos(a) * 0.158, -0.085, 1.665 + math.sin(a) * 0.168), (0.052, 0.05, 0.052), 6, 5), B if k % 2 else G, 'head')
    p.add(geo.box((0, -0.125, 1.69), (0.235, 0.07, 0.1), 0.03), '#e8a13a', 'head'); p.add(geo.box((0, -0.162, 1.69), (0.195, 0.02, 0.066), 0.008), '*ghiaccio', 'head')
    p.add(geo.box((0, -0.12, 1.575), (0.15, 0.05, 0.08), 0.022), '#d6463c', 'head')
    p.add(geo.sphere((0, 0.1, 1.885), (0.062, 0.062, 0.062), 8, 6), B, 'head')
    # zaino e coperta
    p.add(geo.box((0, 0.225, 1.27), (0.31, 0.16, 0.36), 0.05), '#7a5238', 'chest'); p.add(geo.cyl((-0.2, 0.225, 1.5), (0.2, 0.225, 1.5), 0.075, None, 9), '#d6463c', 'chest')
    for s in (-1, 1):
        p.add(geo.box((s * 0.125, -0.158, 1.33), (0.04, 0.02, 0.27), 0.006), '#7a5238', 'chest')
    return p


def duna():
    p = Pezzo('duna', 'corpo', 72, ombra=1, var=0.045)
    SA, AR, TE, CR = '#efc98a', '#e2622e', '#1f9a97', '#f8ead0'
    c = dict(calzoni=CR, duro='#c98a3c', stivali='#8f4f2c', bordo=AR, suola='#4a2a1a', maniche=CR, guanti='#8f4f2c', cintura=TE, oro='#ffc94d', corpo=CR)
    _gambe(p, c, 1.12); _braccia(p, c, 0.95, 0.1); _busto(p, c, 0.95, 0.98)
    # fascia larga in vita con le code, bandoliera
    p.add(geo.cyl((0, 0, 0.99), (0, 0, 1.13), 0.198, 0.19, 10), AR, 'spine')
    for x, l in ((0.12, 0.34), (0.19, 0.26)):
        p.add(geo.box((x, -0.15, 1.0 - l / 2), (0.075, 0.025, l), 0.008), AR, 'hips')
    p.add(geo.box((0, -0.148, 1.29), (0.06, 0.025, 0.44), 0.008, rot=(0, 38, 0)), '#8f4f2c', 'chest')
    # mantella corta sulle spalle
    p.add(geo.cyl((0, 0.01, 1.22), (0, 0.01, 1.5), 0.285, 0.115, 11), AR, 'chest'); p.add(geo.cyl((0, 0.01, 1.215), (0, 0.01, 1.255), 0.295, 0.28, 11), TE, 'chest')
    p.add(geo.torus((0, 0, 1.495), 0.115, 0.055, seg_major=12, seg_minor=6), SA, 'chest')
    p.add(geo.box((0.1, 0.23, 1.2), (0.13, 0.03, 0.5), 0.01, rot=(-10, 0, 6)), SA, 'chest')
    # testa: bocca coperta, turbante a giri, visiera d'ottone
    _viso(p, '#b87850'); p.add(geo.box((0, -0.02, 1.585), (0.245, 0.255, 0.14), 0.05), SA, 'head')
    for k, (z, r, col) in enumerate(((1.74, 0.172, AR), (1.795, 0.178, SA), (1.85, 0.158, AR))):
        p.add(geo.torus((0, 0.012, z), r - 0.052, 0.055, (6 if k % 2 else -7, 5 - 5 * k, 0), 14, 6), col, 'head')
    p.add(geo.sphere((0, 0.015, 1.84), (0.125, 0.125, 0.085), 10, 6), SA, 'head'); p.add(geo.sphere((0, -0.155, 1.795), (0.036, 0.025, 0.044), 8, 6), TE, 'head')
    p.add(geo.box((0, -0.12, 1.675), (0.25, 0.055, 0.075), 0.02), '#d79b35', 'head')
    for s in (-1, 1):
        p.add(geo.cyl((s * 0.06, -0.14, 1.675), (s * 0.06, -0.165, 1.675), 0.038, 0.034, 9), '*sole', 'head')
    p.add(geo.box((-0.06, 0.19, 1.62), (0.09, 0.03, 0.34), 0.01, rot=(16, 0, 0)), AR, 'head')
    return p


def fronda():
    p = Pezzo('fronda', 'corpo', 73, ombra=1, var=0.06)
    V1, V2, LE, LE2, OR = '#3f9a4b', '#8ccf4d', '#a9784f', '#7a5236', '#f2b632'
    c = dict(calzoni='#4a6b3a', duro=LE, stivali=LE2, bordo=V2, suola='#3a2a1c', maniche='#7a9a4e', guanti='#5a7a3a', cintura=LE2, oro=OR, corpo='#5b7f3f')
    _gambe(p, c, 1.0); _braccia(p, c, 0.95, 0.098); _busto(p, c, 1.0, 1.0)
    # pettorale di corteccia, gonnellino e spalline di foglie
    p.add(geo.box((0, -0.14, 1.33), (0.3, 0.05, 0.24), 0.03, taper=(0.86, 1)), LE, 'chest'); p.add(geo.box((0, -0.17, 1.34), (0.09, 0.03, 0.12), 0.015), '*verde', 'chest')
    for k in range(9):
        a = k * 2 * math.pi / 9
        p.add(foglia((math.sin(a) * 0.17, math.cos(a) * 0.13, 1.02), (math.sin(a) * 0.6, math.cos(a) * 0.6, -0.55), 0.34, 0.15, 0.35, 3, 0.012), V1 if k % 2 else V2, 'hips')
    for s, k in LATI:
        for j in range(4):
            a = -0.9 + j * 0.6
            p.add(foglia((0.17 * s, 0.0, 1.47), (math.cos(a) * s, math.sin(a), 0.25), 0.26, 0.13, 1.1, 3, 0.012), V2 if j % 2 else V1, f'upper_arm.{k}')
        p.add(geo.torus((0.232 * s, 0.01, 1.07), 0.07, 0.02, seg_major=9, seg_minor=5), OR, f'forearm.{k}')
    # volto di corteccia con la criniera di foglie; rametti che spuntano dalle spalle
    for s, k in LATI:
        p.add(geo.cyl((0.2 * s, 0.06, 1.46), (0.3 * s, 0.1, 1.64), 0.022, 0.008, 5), LE2, 'chest')
        p.add(foglia((0.29 * s, 0.1, 1.62), (0.5 * s, 0.1, 0.9), 0.14, 0.07, 0.4, 3, 0.01), V2, 'chest')
    _viso(p, '#5a7a3a')
    p.add(geo.box((0, -0.125, 1.665), (0.27, 0.07, 0.36), 0.05, taper=(1.12, 1)), LE, 'head'); p.add(geo.box((0, -0.165, 1.63), (0.055, 0.05, 0.16), 0.015), LE2, 'head')
    for s in (-1, 1):
        p.add(geo.box((s * 0.075, -0.163, 1.715), (0.082, 0.016, 0.05), 0.006, rot=(0, s * -14, 0)), '#2c1d13', 'head'); p.add(geo.box((s * 0.075, -0.172, 1.715), (0.05, 0.014, 0.024), 0.0, rot=(0, s * -14, 0)), '*verde', 'head')
        p.add(geo.box((s * 0.09, -0.165, 1.6), (0.05, 0.012, 0.022), 0.004), OR, 'head'); p.add(geo.box((s * 0.075, -0.165, 1.79), (0.09, 0.016, 0.022), 0.004, rot=(0, s * -18, 0)), OR, 'head')
    p.add(geo.box((0, -0.165, 1.55), (0.1, 0.014, 0.018), 0.006), '#2c1d13', 'head')
    for z in (1.6, 1.68, 1.76):  # venature della corteccia
        p.add(geo.box((0.118, -0.163, z), (0.012, 0.008, 0.06), 0.0), LE2, 'head'); p.add(geo.box((-0.12, -0.163, z + 0.03), (0.012, 0.008, 0.05), 0.0), LE2, 'head')
    for r in range(3):
        n = 9 - r * 2
        for k in range(n):
            a = math.pi * (0.02 + 0.96 * k / (n - 1))
            p.add(foglia((math.cos(a) * 0.11, -0.05 + r * 0.075, 1.72 + math.sin(a) * 0.09), (math.cos(a), 0.25 + r * 0.3, math.sin(a) * 1.1 + 0.15), 0.3 - r * 0.02, 0.12, 0.55, 3, 0.012), (V1, V2, '#5fb046')[(k + r) % 3], 'head')
    p.add(geo.sphere((0.1, 0.03, 1.92), (0.05, 0.05, 0.045), 7, 5), '#ff5f9e', 'head')
    p.add(geo.cyl((-0.12, 0.17, 1.12), (0.1, 0.17, 1.52), 0.055, 0.065, 8), LE2, 'chest')
    return p


def brace():
    p = Pezzo('brace', 'corpo', 74, ombra=1, var=0.045)
    N, F, R, O, AL = '#2f2c38', '#565d6b', '#a8432a', '#ff8a1f', '#ffb020'
    c = dict(calzoni=N, duro=F, stivali='#3d3a45', bordo=O, suola='#1c1a22', maniche='#4a4654', guanti=R, cintura='#7a4a30', oro=AL, corpo=N)
    _gambe(p, c, 1.14); _braccia(p, c, 1.14, 0.115); _busto(p, c, 1.14, 1.16)
    # corazza, grembiule di cuoio, spallacci
    p.add(geo.box((0, -0.03, 1.34), (0.45, 0.31, 0.25), 0.06, taper=(0.88, 0.9)), F, 'chest'); p.add(geo.cyl((0, -0.185, 1.33), (0, -0.2, 1.33), 0.062, None, 10), '*lava', 'chest'); p.add(geo.torus((0, -0.19, 1.33), 0.068, 0.018, (90, 0, 0), 12, 5), AL, 'chest')
    p.add(geo.box((0, -0.16, 0.83), (0.28, 0.035, 0.42), 0.02), R, 'hips'); p.add(geo.box((0, -0.182, 0.66), (0.26, 0.012, 0.04), 0.0), AL, 'hips')
    for s, k in LATI:
        p.add(geo.sphere((0.232 * s, 0.01, 1.425), (0.135, 0.15, 0.115), 9, 6), F, f'upper_arm.{k}'); p.add(geo.cyl((0.31 * s, 0.01, 1.43), (0.375 * s, 0.01, 1.47), 0.036, 0.004, 6), AL, f'upper_arm.{k}')
        p.add(geo.torus((0.234 * s, 0.006, 0.985), 0.088, 0.02, seg_major=9, seg_minor=5), AL, f'forearm.{k}')
    # casco da fabbro: fessura che brilla, prese d'aria, cresta di fuoco
    _viso(p, '#8a5a40')
    p.add(geo.box((0, 0.01, 1.69), (0.31, 0.31, 0.32), 0.075), F, 'head'); p.add(geo.box((0, -0.135, 1.66), (0.27, 0.075, 0.29), 0.045, taper=(1.05, 1)), N, 'head')
    p.add(geo.box((0, -0.176, 1.715), (0.21, 0.018, 0.045), 0.006), '*lava', 'head')
    for k in range(4):
        p.add(geo.box((-0.066 + k * 0.044, -0.174, 1.6), (0.018, 0.014, 0.08), 0.0), AL, 'head')
    for s in (-1, 1):
        p.add(geo.cyl((s * 0.15, 0.01, 1.69), (s * 0.19, 0.01, 1.69), 0.062, 0.05, 9), AL, 'head')
    for k in range(6):
        y = -0.12 + k * 0.062
        h = 0.13 + 0.075 * math.sin(math.pi * (k + 0.6) / 6)
        p.add(ruota(geo.cyl((0, y, 1.83), (0, y + 0.05, 1.83 + h), 0.042, 0.004, 6), (0, 0, 0)), '*lava' if k % 2 else '*sole', 'head')
    # bombola sulla schiena
    p.add(geo.cyl((0.09, 0.24, 1.1), (0.09, 0.24, 1.46), 0.08, None, 10), R, 'chest'); p.add(geo.cyl((-0.09, 0.24, 1.1), (-0.09, 0.24, 1.42), 0.08, None, 10), F, 'chest')
    for x in (0.09, -0.09):
        p.add(geo.sphere((x, 0.24, 1.45), (0.08, 0.08, 0.05), 9, 5), AL, 'chest')
    return p


CAST = {'brina': brina, 'duna': duna, 'fronda': fronda, 'brace': brace}


def crea(nome, animato=False):
    arm = rig.create_armature(f'{nome}_rig')
    ob = CAST[nome]().build()
    rig.bind(ob, arm)
    if animato:
        anims.create_all(arm)
    return arm, ob


def esporta(cartella: Path):
    cartella.mkdir(parents=True, exist_ok=True)
    for nome in CAST:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        arm, ob = crea(nome, True)
        bpy.ops.object.select_all(action='DESELECT')
        arm.select_set(True)
        ob.select_set(True)
        bpy.context.view_layer.objects.active = arm
        f = cartella / f'{nome}.glb'
        bpy.ops.export_scene.gltf(filepath=str(f), use_selection=True, export_format='GLB', export_yup=True, export_apply=False, export_skins=True, export_animations=True,
                                  export_animation_mode='ACTIONS', export_force_sampling=True, export_optimize_animation_size=True, export_def_bones=False, export_vertex_color='ACTIVE', export_normals=False)
        print(f'[personaggi] {nome}: {len(ob.data.polygons)} facce, {f.stat().st_size // 1024} KB')
