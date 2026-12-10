"""
Animazioni del soldato: fermo, corsa, salto, scivolata, sparo, ricarica, morte.

Come funziona:
- ogni animazione è una funzione  pose(t) -> Pose  (t da 0 a 1);
- le gambe, il busto e la testa si muovono "a mano" (FK) con angoli in gradi
  espressi negli assi del personaggio:  X = beccheggio, Y = rollio, Z = imbardata;
- le braccia seguono l'arma con una piccola IK a due ossa: basta dire dove
  sta l'impugnatura e dove punta la canna, le mani si sistemano da sole.

Segni utili (assi del personaggio, guarda verso -Y):
  busto/testa:  +X = piega in avanti        gambe/braccia: -X = verso avanti
  ginocchio:    +X = piega la gamba         -Z = gira verso destra
"""
import math

import bpy
from mathutils import Euler, Matrix, Quaternion, Vector

from . import hands

FPS = 30
CHEST_HEAD = Vector((0, 0, 1.24))
_ACTIONS = {}  # nome armatura -> {nome animazione: action}


# ------------------------------------------------------------------ utilità

def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def seg(t, a, b):
    """0 prima di a, 1 dopo b, morbido in mezzo."""
    return smooth((t - a) / (b - a)) if b > a else float(t >= b)


def lerp(a, b, k):
    return a + (b - a) * k


def vlerp(a, b, k):
    return Vector(a).lerp(Vector(b), k)


class Pose:
    def __init__(self):
        self.rot = {}       # osso -> (x, y, z) gradi negli assi del personaggio
        self.loc = {}       # osso -> (x, y, z) metri
        self.gun = None     # dict(grip, dir, up, left) oppure None
        self.feet = {}      # lato -> (posizione della caviglia, inclinazione del piede in gradi: + punta su)


# ------------------------------------------------------------------ applicazione della posa

def _set_rot(pb, xyz):
    M = pb.bone.matrix_local.to_3x3()
    R = Euler([math.radians(a) for a in xyz], 'XYZ').to_matrix()
    pb.rotation_quaternion = (M.inverted() @ R @ M).to_quaternion()


def _set_loc(pb, xyz):
    M = pb.bone.matrix_local.to_3x3()
    pb.location = M.inverted() @ Vector(xyz)


def _frame_matrix(y_axis, z_hint, origin):
    y = y_axis.normalized()
    z = (z_hint - y * z_hint.dot(y)).normalized()
    x = y.cross(z)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = origin
    return m


def _update():
    bpy.context.view_layer.update()


def _two_bone(arm, side, target, pole):
    P = arm.pose.bones
    up, fo = P[f'upper_arm.{side}'], P[f'forearm.{side}']
    S = up.head.copy()
    L1, L2 = up.bone.length, fo.bone.length
    d = target - S
    dist = min(max(d.length, 1e-4), (L1 + L2) * 0.999)
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)))
    sin_a = math.sqrt(1 - cos_a * cos_a)
    p = pole - dn * pole.dot(dn)
    p.normalize()
    elbow = S + dn * (L1 * cos_a) + p * (L1 * sin_a)
    wrist = S + dn * dist
    # l'asse Z dell'osso (davanti a riposo) è opposto alla direzione del gomito
    up.matrix = _frame_matrix(elbow - S, -p, S)
    _update()
    fo.matrix = _frame_matrix(wrist - elbow, -p, up.tail.copy())
    _update()


def _leg_ik(arm, side, ankle, pitch):
    """Gamba a due ossa verso la caviglia; il ginocchio punta in avanti. Poi orienta il piede."""
    P = arm.pose.bones
    th, sh, ft = P[f'thigh.{side}'], P[f'shin.{side}'], P[f'foot.{side}']
    S = th.head.copy()
    L1, L2 = th.bone.length, sh.bone.length
    d = ankle - S
    dist = min(max(d.length, 1e-4), (L1 + L2) * 0.998)
    dn = d.normalized()
    cos_a = max(-1.0, min(1.0, (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist)))
    sin_a = math.sqrt(1 - cos_a * cos_a)
    pole = Vector((0.12 if side == 'L' else -0.12, -1.0, 0.0))  # ginocchio in avanti e un po' in fuori
    p = pole - dn * pole.dot(dn)
    p.normalize()
    knee = S + dn * (L1 * cos_a) + p * (L1 * sin_a)
    # nelle gambe l'asse Z dell'osso (avanti a riposo) segue il ginocchio
    th.matrix = _frame_matrix(knee - S, p, S)
    _update()
    sh.matrix = _frame_matrix(S + dn * dist - knee, p, th.tail.copy())
    _update()
    # piede: orientamento di riposo ruotato attorno all'asse laterale
    rest = ft.bone.matrix_local.to_3x3()
    R = Matrix.Rotation(math.radians(pitch), 3, 'X')
    m = (R @ rest).to_4x4()
    m.translation = sh.tail.copy()
    ft.matrix = m
    _update()


def _solve_gun(arm, gun):
    P = arm.pose.bones
    B = arm.data.bones
    chest = P['chest']
    C = chest.matrix @ chest.bone.matrix_local.inverted()
    C3 = C.to_3x3()
    grip = C @ (CHEST_HEAD + Vector(gun['grip']))
    d = (C3 @ Vector(gun['dir'])).normalized()
    upv = C3 @ Vector(gun.get('up', (0, 0, 1)))
    G = _frame_matrix(d, upv, grip)
    gx, gz = G.col[0].xyz, G.col[2].xyz

    # mano destra: impugnatura
    H = G @ B['weapon'].matrix_local.inverted() @ B['hand.R'].matrix_local
    pole_r = C3 @ Vector((-0.5, 0.35, -0.75))
    _two_bone(arm, 'R', H.translation.copy(), pole_r)
    Hr = H.copy()
    Hr.translation = P['forearm.R'].tail.copy()
    P['hand.R'].matrix = Hr
    _update()

    # mano sinistra: sotto il paramano, oppure dove dice gun['left']
    if gun.get('left') is not None:
        wrist_l = C @ (CHEST_HEAD + Vector(gun['left']))
        hand_dir = gz * 0.3 + d * 0.2 - gx * 0.0
        pole_l = C3 @ Vector((0.45, 0.25, -0.85))
        _two_bone(arm, 'L', wrist_l, pole_l)
        P['hand.L'].matrix = _frame_matrix(hand_dir, -gx, P['forearm.L'].tail.copy())
        _update()
        return
    # sotto il paramano: la mano modellata (hands.grip_left) è rigida rispetto all'arma
    sup = hands.SUPPORT_3P.copy()
    sup.y = gun.get('support', sup.y)
    Hl = G @ Matrix.Translation(sup + hands.WRIST_L)
    pole_l = C3 @ Vector((0.45, 0.25, -0.85))
    _two_bone(arm, 'L', Hl.translation.copy(), pole_l)
    P['hand.L'].matrix = Hl
    _update()


def apply_pose(arm, pose):
    for pb in arm.pose.bones:
        pb.rotation_quaternion = Quaternion()
        pb.location = Vector()
    for name, xyz in pose.rot.items():
        _set_rot(arm.pose.bones[name], xyz)
    for name, xyz in pose.loc.items():
        _set_loc(arm.pose.bones[name], xyz)
    _update()
    for side, (ankle, pitch) in pose.feet.items():
        _leg_ik(arm, side, Vector(ankle), pitch)
    if pose.gun:
        _solve_gun(arm, pose.gun)


# ------------------------------------------------------------------ pose di base

READY = dict(grip=(-0.13, -0.2, 0.03), dir=(0.14, -1, 0.07), support=0.3)
AIM = dict(grip=(-0.085, -0.25, 0.165), dir=(0.0, -1, 0.0), support=0.32)


def _stance(p, spread=4.0, bend=4.0):
    p.rot['thigh.L'] = (-bend * 0.5, -spread, 0)
    p.rot['thigh.R'] = (-bend * 0.5, spread, 0)
    p.rot['shin.L'] = (bend, 0, 0)
    p.rot['shin.R'] = (bend, 0, 0)
    p.rot['foot.L'] = (-bend * 0.5, spread, 0)
    p.rot['foot.R'] = (-bend * 0.5, -spread, 0)


def _gun(base, grip_off=(0, 0, 0), dir_off=(0, 0, 0), **kw):
    g = dict(base)
    g['grip'] = tuple(a + b for a, b in zip(base['grip'], grip_off))
    g['dir'] = tuple(a + b for a, b in zip(base['dir'], dir_off))
    g.update(kw)
    return g


# ------------------------------------------------------------------ animazioni

ANKLE_Z = 0.095  # quota della caviglia con il piede a terra
FOOT_X = 0.1


def _feet_still(p, spread=0.11, back=0.0, crouch=0.0):
    """Piedi fermi a terra (in piedi o accovacciati)."""
    p.feet['L'] = ((spread, -0.04 + back, ANKLE_Z), 0.0)
    p.feet['R'] = ((-spread, 0.08 + back, ANKLE_Z), 0.0)


def _gait(p, t, stride, lift, stance=0.42, side_dir=None, width=FOOT_X):
    """
    Ciclo del passo per entrambi i piedi (in appoggio il piede scivola indietro, in volo torna avanti).
    `side_dir` = +1/-1 per il passo laterale (i piedi si spostano di lato invece che avanti/indietro).
    """
    for side, off in (('L', 0.0), ('R', 0.5)):
        ph = (t + off) % 1.0
        sgn = 1 if side == 'L' else -1
        if ph < stance:
            # appoggio: dal davanti al dietro, piede a terra, rullata tallone → punta
            k = ph / stance
            along = lerp(stride / 2, -stride / 2, k)
            z = ANKLE_Z + 0.012 * math.sin(math.pi * k)
            pitch = lerp(14, 0, smooth(k / 0.25)) if k < 0.25 else lerp(0, -28, smooth((k - 0.6) / 0.4)) if k > 0.6 else 0
        else:
            # volo: il piede si alza e torna davanti
            k = (ph - stance) / (1 - stance)
            along = lerp(-stride / 2, stride / 2, smooth(k))
            z = ANKLE_Z + lift * math.sin(math.pi * min(1, k * 1.1)) ** 0.8 + (0.06 * lift / 0.3 if k < 0.3 else 0)
            pitch = lerp(-40, 12, smooth(k))
        if side_dir is None:
            p.feet[side] = ((sgn * width, -along, z), pitch)
        else:
            p.feet[side] = ((sgn * width + side_dir * along * 0.9, 0.02 * sgn, z), pitch * 0.35)


def idle(t):
    p = Pose()
    b = math.sin(2 * math.pi * t)
    sway = math.sin(2 * math.pi * t) * 0.012  # sposta il peso da un piede all'altro
    p.loc['hips'] = (sway, 0, -0.025)
    p.rot['hips'] = (0, sway * 120, -7)
    p.rot['spine'] = (3, 0, 4)
    p.rot['chest'] = (1.5 + 1.4 * b, -sway * 60, 4)
    p.rot['neck'] = (-2, 0, -2)
    p.rot['head'] = (-1 - 0.8 * b, 0, -2)
    _feet_still(p)
    p.gun = _gun(READY, (0, 0, 0.005 * b))
    return p


def run(t):
    p = Pose()
    ph = 2 * math.pi * t
    # due rimbalzi per ciclo: basso in appoggio, alto in volo
    p.loc['hips'] = (0.012 * math.sin(ph), 0, -0.07 + 0.045 * math.cos(2 * ph - 0.4))
    p.rot['hips'] = (6, 4 * math.sin(ph), 9 * math.sin(ph))
    p.rot['spine'] = (10, -2 * math.sin(ph), -7 * math.sin(ph))
    p.rot['chest'] = (4, 0, -4 * math.sin(ph))
    p.rot['neck'] = (-8, 0, 0)
    p.rot['head'] = (-8, -2 * math.sin(ph), 2 * math.sin(ph))
    _gait(p, t, stride=0.72, lift=0.32, stance=0.4)
    p.gun = _gun(READY, (0.008 * math.sin(ph), 0.0, 0.016 * math.cos(2 * ph)), (0.02 * math.sin(ph), 0, 0.05))
    return p


def walk(t):
    p = Pose()
    ph = 2 * math.pi * t
    p.loc['hips'] = (0.015 * math.sin(ph), 0, -0.02 + 0.018 * math.cos(2 * ph - 0.4))
    p.rot['hips'] = (2, 3 * math.sin(ph), 6 * math.sin(ph))
    p.rot['spine'] = (4, 0, -5 * math.sin(ph))
    p.rot['chest'] = (2, 0, -2 * math.sin(ph))
    p.rot['head'] = (-3, 0, 1.5 * math.sin(ph))
    _gait(p, t, stride=0.46, lift=0.13, stance=0.6)
    p.gun = _gun(READY, (0, 0, 0.008 * math.cos(2 * ph)), (0, 0, 0.03))
    return p


def _strafe(t, d):
    p = Pose()
    ph = 2 * math.pi * t
    p.loc['hips'] = (0, 0, -0.04 + 0.02 * math.cos(2 * ph))
    p.rot['hips'] = (3, -d * 4, -6)
    p.rot['spine'] = (6, d * 3, 4)
    p.rot['chest'] = (3, 0, 3)
    _gait(p, t, stride=0.42, lift=0.18, stance=0.5, side_dir=d)
    p.gun = _gun(READY, (0, 0, 0.01 * math.cos(2 * ph)))
    return p


def strafe_l(t):
    return _strafe(t, 1)


def strafe_r(t):
    return _strafe(t, -1)


def crouch_idle(t):
    p = Pose()
    b = math.sin(2 * math.pi * t)
    p.loc['hips'] = (0, 0.05, -0.38)
    p.rot['hips'] = (14, 0, -10)
    p.rot['spine'] = (12, 0, 5)
    p.rot['chest'] = (4 + b, 0, 5)
    p.rot['head'] = (-14, 0, 0)
    p.feet['L'] = ((0.14, -0.18, ANKLE_Z), 0.0)
    p.feet['R'] = ((-0.1, 0.22, ANKLE_Z + 0.02), -25.0)  # in ginocchio, sulla punta
    p.gun = _gun(READY, (0, 0, 0.004 * b))
    return p


def crouch_walk(t):
    p = Pose()
    ph = 2 * math.pi * t
    p.loc['hips'] = (0.01 * math.sin(ph), 0.03, -0.34 + 0.015 * math.cos(2 * ph))
    p.rot['hips'] = (14, 3 * math.sin(ph), 7 * math.sin(ph))
    p.rot['spine'] = (14, 0, -5 * math.sin(ph))
    p.rot['chest'] = (4, 0, 0)
    p.rot['head'] = (-16, 0, 0)
    _gait(p, t, stride=0.42, lift=0.12, stance=0.55, width=0.13)
    p.gun = _gun(READY, (0, 0, 0.006 * math.cos(2 * ph)))
    return p


def jump(t):
    """Stacco (piccolo piegamento), raccolta delle gambe in aria."""
    p = Pose()
    pre = seg(t, 0.0, 0.12) * (1 - seg(t, 0.12, 0.25))  # caricamento
    tuck = seg(t, 0.2, 0.6)
    p.loc['hips'] = (0, 0, -0.12 * pre)
    p.rot['hips'] = (6 * pre + 4 * tuck, 0, 0)
    p.rot['spine'] = (8 * pre + 8 * tuck, 0, 0)
    p.rot['head'] = (-6 * tuck, 0, 0)
    up = 0.28 * tuck
    p.feet['L'] = ((0.11, -0.12 * tuck, ANKLE_Z + up + 0.12 * tuck), lerp(0, 20, tuck))
    p.feet['R'] = ((-0.11, 0.18 * tuck, ANKLE_Z + up * 0.8 + 0.2 * tuck), lerp(0, -30, tuck))
    p.gun = _gun(READY, (0, 0, 0.04 * tuck - 0.02 * pre), (0, 0, 0.1 * tuck))
    return p


def slide(t):
    p = Pose()
    j = 0.004 * math.sin(2 * math.pi * t * 2)  # leggera vibrazione
    p.loc['hips'] = (0, 0, -0.6 + j)
    p.rot['hips'] = (-32, 0, -8)
    p.rot['spine'] = (16, 0, 4)
    p.rot['chest'] = (6, 0, 4)
    p.rot['neck'] = (6, 0, 0)
    p.rot['head'] = (10, 0, 0)
    # gamba sinistra tesa in avanti, destra piegata sotto
    p.rot['thigh.L'] = (-52, -6, 0)
    p.rot['shin.L'] = (8, 0, 0)
    p.rot['foot.L'] = (-25, 0, 0)
    p.rot['thigh.R'] = (-12, 10, 0)
    p.rot['shin.R'] = (128, 0, 0)
    p.rot['foot.R'] = (10, 0, 0)
    p.gun = _gun(READY, (0, -0.02, 0.06), (0, 0, 0.12))
    return p


def shoot(t):
    p = Pose()
    # rinculo: picco al secondo fotogramma, poi ritorno
    k = 0.0 if t <= 0 else math.exp(-((t - 0.12) / 0.22) ** 2)
    _stance(p, 5, 8)
    p.loc['hips'] = (0, 0, -0.02)
    p.rot['hips'] = (0, 0, -10)
    p.rot['spine'] = (6, 0, 6)
    p.rot['chest'] = (2 - 4 * k, 0, 4)
    p.rot['neck'] = (4, 0, 0)
    p.rot['head'] = (8, -6, 0)
    p.gun = _gun(AIM, (0, 0.05 * k, 0.012 * k), (0, 0, 0.12 * k))
    return p


def reload(t):
    p = Pose()
    _stance(p, 5, 6)
    p.loc['hips'] = (0, 0, -0.015)
    p.rot['hips'] = (0, 0, -6)
    p.rot['spine'] = (4, 0, 3)
    p.rot['chest'] = (4 + 4 * seg(t, 0.05, 0.2) - 4 * seg(t, 0.85, 1.0), 0, 6)
    p.rot['head'] = (10 * seg(t, 0.05, 0.2) - 10 * seg(t, 0.85, 1.0), 0, 0)
    tilt = seg(t, 0.0, 0.15) - seg(t, 0.85, 1.0)
    g = _gun(READY, (0.03 * tilt, -0.03 * tilt, 0.06 * tilt), (0.25 * tilt, 0, 0.2 * tilt),
             up=(0.55 * tilt, 0, 1))
    # percorso della mano sinistra (offset dal petto): appoggio -> caricatore -> giberna -> caricatore -> appoggio
    mag = (-0.06, -0.36, -0.06)
    pouch = (0.12, -0.2, -0.3)
    if t < 0.12:
        g['left'] = None
    elif t < 0.25:
        g['left'] = tuple(vlerp((-0.02, -0.45, -0.02), mag, seg(t, 0.12, 0.25)))
    elif t < 0.45:
        g['left'] = tuple(vlerp(mag, pouch, seg(t, 0.27, 0.45)))
    elif t < 0.65:
        g['left'] = tuple(vlerp(pouch, mag, seg(t, 0.5, 0.65)))
    elif t < 0.85:
        bump = math.sin(seg(t, 0.68, 0.78) * math.pi) * 0.04  # colpo per inserire
        g['left'] = (mag[0], mag[1], mag[2] + bump)
    else:
        g['left'] = None
    p.gun = g
    return p


def death(t):
    """Colpito: scatto all'indietro, le ginocchia cedono, caduta sulla schiena, piccolo rimbalzo."""
    p = Pose()
    jolt = seg(t, 0.0, 0.08) * (1 - seg(t, 0.15, 0.35))
    buckle = seg(t, 0.1, 0.42)
    fall = seg(t, 0.32, 0.72)
    bounce = math.sin(seg(t, 0.72, 0.86) * math.pi) * 0.25
    p.rot['root'] = (-88 * fall + 6 * bounce, 0, 10 * fall)
    p.loc['root'] = (0, 0.12 * fall, 0.16 * fall + 0.03 * bounce)
    p.loc['hips'] = (0, 0, -0.3 * buckle * (1 - fall))
    p.rot['hips'] = (10 * buckle * (1 - fall), 0, -14 * buckle)
    p.rot['spine'] = (-14 * jolt + 16 * buckle * (1 - fall) - 18 * fall, 0, 8 * jolt)
    p.rot['chest'] = (-12 * jolt - 6 * fall, 0, 0)
    p.rot['neck'] = (-10 * jolt, 0, 0)
    p.rot['head'] = (-25 * jolt + 10 * buckle - 30 * fall, 0, 14 * fall)
    p.rot['thigh.L'] = (-55 * buckle + 30 * fall, -6 * fall, 0)
    p.rot['shin.L'] = (85 * buckle - 50 * fall, 0, 0)
    p.rot['thigh.R'] = (-20 * buckle + 22 * fall, 14 * fall, 0)
    p.rot['shin.R'] = (50 * buckle - 20 * fall, 0, 0)
    p.rot['foot.L'] = (-20 * buckle, 0, 0)
    p.rot['upper_arm.L'] = (-60 * jolt - 20 * buckle + 40 * fall, -40 * jolt - 60 * fall, 0)
    p.rot['forearm.L'] = (-50 * jolt - 20 * fall, 0, 0)
    p.rot['upper_arm.R'] = (-40 * jolt - 30 * buckle + 30 * fall, 30 * jolt + 75 * fall, 0)
    p.rot['forearm.R'] = (-60 * buckle + 30 * fall, 0, 0)
    p.rot['hand.R'] = (0, 0, 40 * fall)
    return p


# nome, funzione, fotogrammi, ciclica
ANIMS = [
    ('idle', idle, 90, True),
    ('walk', walk, 32, True),
    ('run', run, 20, True),
    ('strafe_l', strafe_l, 24, True),
    ('strafe_r', strafe_r, 24, True),
    ('crouch_idle', crouch_idle, 60, True),
    ('crouch_walk', crouch_walk, 36, True),
    ('jump', jump, 22, False),
    ('slide', slide, 16, True),
    ('shoot', shoot, 8, False),
    ('reload', reload, 66, False),
    ('death', death, 48, False),
]

PREVIEW_FRAMES = [('idle', 1), ('walk', 6), ('run', 3), ('run', 8), ('run', 13), ('strafe_l', 6), ('crouch_idle', 1),
                  ('crouch_walk', 8), ('jump', 3), ('jump', 14), ('slide', 6), ('shoot', 1), ('reload', 20), ('death', 10),
                  ('death', 49)]


def create_all(arm):
    arm.animation_data_create()
    table = {}
    for name, fn, frames, cyclic in ANIMS:
        act = bpy.data.actions.new(name)
        act.use_fake_user = True
        arm.animation_data.action = act
        prev = {}
        for f in range(frames + 1):
            t = f / frames
            apply_pose(arm, fn(t))
            for pb in arm.pose.bones:
                q = pb.rotation_quaternion.copy()
                if pb.name in prev and prev[pb.name].dot(q) < 0:
                    q.negate()  # evita giri di 360° tra un fotogramma e l'altro
                pb.rotation_quaternion = q
                prev[pb.name] = q
                pb.keyframe_insert('rotation_quaternion', frame=f + 1)
                pb.keyframe_insert('location', frame=f + 1)
        act.use_frame_range = True
        act.frame_start, act.frame_end = 1, frames + 1
        act.use_cyclic = cyclic
        table[name] = act
    _ACTIONS[arm.name] = table
    arm.animation_data.action = table['idle']
    return table


def set_action(arm, name, frame):
    act = _ACTIONS[arm.name][name]
    arm.animation_data.action = act
    if hasattr(arm.animation_data, 'action_slot') and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    bpy.context.scene.frame_set(frame)
