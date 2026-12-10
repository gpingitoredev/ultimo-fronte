"""
Scheletro unico condiviso da tutte le fazioni.
Il soldato guarda verso -Y, la sua sinistra è +X, altezza ~1.80 m.
"""
import bpy
from mathutils import Vector

# nome, genitore, testa, coda
BONES = [
    ('root', None, (0, 0, 0), (0, 0, 0.25)),
    ('hips', 'root', (0, 0, 0.93), (0, 0, 1.06)),
    ('spine', 'hips', (0, 0, 1.06), (0, 0, 1.24)),
    ('chest', 'spine', (0, 0, 1.24), (0, 0, 1.45)),
    ('neck', 'chest', (0, 0, 1.45), (0, 0, 1.56)),
    ('head', 'neck', (0, 0, 1.56), (0, 0, 1.80)),
]

for s, side in ((1, 'L'), (-1, 'R')):
    BONES += [
        (f'upper_arm.{side}', 'chest', (0.195 * s, 0.01, 1.41), (0.225 * s, 0.02, 1.13)),
        (f'forearm.{side}', f'upper_arm.{side}', (0.225 * s, 0.02, 1.13), (0.24 * s, 0.0, 0.88)),
        (f'hand.{side}', f'forearm.{side}', (0.24 * s, 0.0, 0.88), (0.245 * s, -0.005, 0.78)),
        (f'thigh.{side}', 'hips', (0.098 * s, 0, 0.92), (0.1 * s, 0.0, 0.51)),
        (f'shin.{side}', f'thigh.{side}', (0.1 * s, 0.0, 0.51), (0.1 * s, 0.02, 0.09)),
        (f'foot.{side}', f'shin.{side}', (0.1 * s, 0.02, 0.09), (0.1 * s, -0.13, 0.03)),
    ]

# Punto d'aggancio dell'arma (al centro del pugno destro, punta in avanti).
# La testa dell'osso è il centro dell'impugnatura: dista dal polso quanto nella mano modellata
# (soldier/hands.py, WRIST_R), così la mano destra si chiude esattamente sull'arma.
BONES.append(('weapon', 'hand.R', (-0.224, -0.0757, 0.8535), (-0.224, -0.2757, 0.8535)))


def create_armature(name='Soldier_Rig'):
    data = bpy.data.armatures.new(name)
    obj = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = data.edit_bones
    for name_, parent, head, tail in BONES:
        b = eb.new(name_)
        b.head, b.tail = Vector(head), Vector(tail)
        # asse Z dell'osso verso l'avanti (o verso l'alto per ossa orizzontali)
        d = (b.tail - b.head).normalized()
        b.align_roll(Vector((0, 0, 1)) if abs(d.z) < 0.7 else Vector((0, -1, 0)))
        if parent:
            b.parent = eb[parent]
            b.use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in obj.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    data.bones['weapon'].use_deform = True
    return obj


def bind(mesh_obj, arm_obj):
    """Collega la mesh allo scheletro (i gruppi di vertici hanno il nome delle ossa)."""
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj
