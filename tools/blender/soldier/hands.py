"""
Mani che impugnano un'arma, modellate con il modificatore Skin (dita a tre falangi).

Le coordinate sono quelle "dell'arma" (Blender): +Y = verso la volata, +X = destra di chi
impugna, +Z = su.  In Three.js diventano: -Z avanti, +X destra, +Y su.

  grip_right():  origine = centro dell'impugnatura a pistola. Medio, anulare e mignolo avvolgono
                 l'impugnatura, l'indice è sul grilletto, il pollice gira dietro e passa a sinistra.
  grip_left():   origine = punto d'appoggio sotto il paramano. Palmo sotto, dita che salgono sul
                 fianco destro, pollice sul fianco sinistro.

Ogni funzione restituisce (bmesh, posizione del polso) nelle coordinate dell'arma: il polso
serve per attaccarci l'avambraccio.
"""
import bmesh
import bpy
import math

from mathutils import Matrix, Vector

from .body_real import skin_mesh

V = Vector

# polso rispetto all'origine di ciascuna mano (coordinate dell'arma)
# le impugnature sono inclinate all'indietro: la mano destra è ruotata di GRIP_RAKE gradi
GRIP_RAKE = -15.0
_WRIST_R0 = V((0.016, -0.08, 0.006))
WRIST_R = Matrix.Rotation(math.radians(GRIP_RAKE), 3, 'X') @ _WRIST_R0
WRIST_L = V((-0.04, -0.045, -0.062))
# appoggio medio della mano sinistra rispetto all'impugnatura, per i soldati in terza persona
SUPPORT_3P = V((0.0, 0.31, 0.06))


def _chain(nodes, edges, name, start, pts, r0, taper=0.12):
    """Aggiunge un dito: una catena di punti con raggio che si assottiglia."""
    prev = start
    for i, p in enumerate(pts):
        k = f'{name}{i}'
        r = r0 * (1 - taper * i)
        nodes[k] = (tuple(p), r, r)
        edges.append((prev, k))
        prev = k


def _bm(nodes, edges, name, root, subdiv=2):
    obj = skin_mesh(nodes, edges, name, root, subdiv=subdiv)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bpy.data.objects.remove(obj)
    return bm


def grip_right(subdiv=2):
    nodes = {
        'w': (tuple(_WRIST_R0), 0.027, 0.021),
        'pa': ((0.024, -0.05, 0.004), 0.022, 0.017),
        # palmo sul lato destro dell'impugnatura: parte alta (indice, medio) e bassa (anulare, mignolo)
        'ph': ((0.031, -0.022, 0.006), 0.014, 0.016),
        'pl': ((0.03, -0.022, -0.025), 0.015, 0.017),
    }
    edges = [('w', 'pa'), ('pa', 'ph'), ('pa', 'pl'), ('ph', 'pl')]
    # nocche (davanti-destra) e dita che girano attorno al davanti dell'impugnatura
    for name, z, r, par in (('m', -0.002, 0.0108, 'ph'), ('a', -0.022, 0.0104, 'pl'), ('p', -0.04, 0.0092, 'pl')):
        k = f'k{name}'
        nodes[k] = ((0.031, 0.004, z), r * 1.1, r * 1.1)
        edges.append((par, k))
        L = r / 0.0098
        _chain(nodes, edges, name, k, [
            V((0.022, 0.026 * L + 0.004, z - 0.002)),
            V((0.001, 0.033 * L, z - 0.004)),
            V((-0.019, 0.02 * L, z - 0.005)),
        ], r)
    # indice: lungo il fianco destro, poi piega sul grilletto
    nodes['ki'] = ((0.031, 0.006, 0.018), 0.011, 0.011)
    edges.append(('ph', 'ki'))
    _chain(nodes, edges, 'i', 'ki', [V((0.024, 0.032, 0.02)), V((0.013, 0.052, 0.016)), V((0.003, 0.058, 0.004))], 0.0102)
    # pollice: dalla base del palmo gira dietro l'impugnatura e appoggia sul lato sinistro
    nodes['tb'] = ((0.012, -0.05, 0.0), 0.016, 0.014)
    edges.append(('pa', 'tb'))
    _chain(nodes, edges, 't', 'tb', [V((-0.008, -0.036, 0.016)), V((-0.024, -0.014, 0.022)), V((-0.027, 0.01, 0.02))], 0.0115, 0.1)
    bm = _bm(nodes, edges, 'grip_r', 'w', subdiv)
    bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Matrix.Rotation(math.radians(GRIP_RAKE), 3, 'X'), verts=bm.verts)
    return bm, WRIST_R.copy()


def grip_left(subdiv=2):
    nodes = {
        'w': (tuple(WRIST_L), 0.026, 0.021),
        'pa': ((-0.018, -0.02, -0.034), 0.024, 0.016),
        'pf': ((0.004, 0.0, -0.022), 0.024, 0.014),
    }
    edges = [('w', 'pa'), ('pa', 'pf')]
    for name, y, r in (('i', 0.027, 0.0104), ('m', 0.008, 0.0108), ('a', -0.011, 0.0103), ('p', -0.028, 0.0092)):
        k = f'k{name}'
        nodes[k] = ((0.02, y, -0.022), r * 1.1, r * 1.1)
        edges.append(('pf', k))
        L = r / 0.0099
        _chain(nodes, edges, name, k, [
            V((0.033, y, -0.006)),
            V((0.035, y + 0.002, 0.016 * L)),
            V((0.025, y + 0.003, 0.033 * L)),
        ], r)
    nodes['tb'] = ((-0.028, -0.01, -0.026), 0.015, 0.013)
    edges.append(('pa', 'tb'))
    _chain(nodes, edges, 't', 'tb', [V((-0.036, 0.01, -0.012)), V((-0.034, 0.03, 0.004)), V((-0.027, 0.045, 0.012))], 0.011, 0.1)
    return _bm(nodes, edges, 'grip_l', 'w', subdiv), WRIST_L.copy()
