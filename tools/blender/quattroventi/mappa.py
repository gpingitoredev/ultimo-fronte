"""Monta in Blender la mappa vera del gioco: terreno, pezzi, lava, acqua, luce."""
import math

import bpy

from . import pezzi
from .base import _colore, _luce, geo


def _disco(nome, x, z, r, y, mat, n=40, b=None):
    pts = [(x + math.cos(i * 2 * math.pi / n) * r, z + math.sin(i * 2 * math.pi / n) * r) for i in range(n)]
    if b:  # striscia con le estremità tonde
        a = math.atan2(b[1] - z, b[0] - x)
        pts = [((x, z) if math.pi / 2 < t < 3 * math.pi / 2 else b) for t in [i * 2 * math.pi / n for i in range(n)]]
        pts = [(p[0] + math.cos(a + i * 2 * math.pi / n) * r, p[1] + math.sin(a + i * 2 * math.pi / n) * r) for i, p in enumerate(pts)]
    me = bpy.data.meshes.new(nome)
    me.from_pydata([(px, -pz, y) for px, pz in pts], [], [list(range(len(pts)))[::-1]])
    me.materials.append(mat)
    o = bpy.data.objects.new(nome, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def monta(d, pulisci=True):
    sc = bpy.context.scene
    if pulisci:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
    # terreno: facce piatte, colore per vertice
    p, c = d['terrain']['position'], d['terrain']['color']
    n = len(p) // 3
    me = bpy.data.meshes.new('isola')
    me.from_pydata([(p[i * 3], -p[i * 3 + 2], p[i * 3 + 1]) for i in range(n)], [], [(i, i + 1, i + 2) for i in range(0, n, 3)])
    at = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    at.data.foreach_set('color', [v for i in range(n) for v in (*[geo.srgb_to_linear(c[i * 3 + k]) for k in range(3)], 1.0)])
    me.materials.append(_colore())
    sc.collection.objects.link(bpy.data.objects.new('isola', me))
    # pezzi: una mesh ciascuno, tante copie collegate
    col = bpy.data.collections.new('Pezzi')
    sc.collection.children.link(col)
    base = {}
    for q in pezzi.TUTTI():
        o = q.build()
        base[q.name] = o.data
        bpy.data.objects.remove(o)
    for q in d['placements']:
        o = bpy.data.objects.new(q['m'], base[q['m']])
        o.location, o.rotation_euler.z = (q['x'], -q['z'], q['y']), q['ry']
        col.objects.link(o)
    t = d['arena']['top']
    o = bpy.data.objects.new('segnavento', base['segnavento'])
    o.location = (t['x'], -t['z'], t['y'])
    col.objects.link(o)
    for l in d['arena']['lava']:
        same = l['a'] == l['b']
        _disco('lava', l['a']['x'], l['a']['z'], l['r'], l['y'], _luce('lava'), b=None if same else (l['b']['x'], l['b']['z']))
    acqua = geo.make_material('acqua', '#3fb8b0', 0.08)
    for w in d['arena']['water']:
        _disco('acqua', w['x'], w['z'], w['r'], w['y'], acqua)
    # luce di metà mattina
    w = sc.world or bpy.data.worlds.new('Cielo')
    sc.world = w
    w.use_nodes = True
    b = next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND')
    b.inputs['Color'].default_value, b.inputs['Strength'].default_value = (0.36, 0.6, 0.95, 1), 0.95
    s = bpy.data.lights.new('Sole', 'SUN')
    s.energy, s.color, s.angle = 3.8, (1, 0.9, 0.74), math.radians(1.5)
    so = bpy.data.objects.new('Sole', s)
    so.rotation_euler = (math.radians(50), 0, math.radians(-38))
    sc.collection.objects.link(so)
    sc.view_settings.view_transform = 'AgX'
    try:
        sc.view_settings.look = 'AgX - Punchy'
    except TypeError:
        pass
