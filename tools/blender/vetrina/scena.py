"""Attrezzi per le immagini di presentazione: soldati in posa con l'arma in mano, pezzi del kit con le texture, fumo, luci."""
import bpy, math, random
from mathutils import Matrix, Vector
from pathlib import Path
R=str(Path(__file__).resolve().parents[3])+'/'; M=R+'client/public/models/'
OUT=Path('/tmp/ultimo-fronte'); OUT.mkdir(exist_ok=True)
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def gpu(samples=160,res=(2400,1200)):
    sc=bpy.context.scene; sc.render.engine='CYCLES'
    p=bpy.context.preferences.addons['cycles'].preferences
    try:
        p.compute_device_type='METAL'; p.get_devices()
        for d in p.devices: d.use=True
        sc.cycles.device='GPU'
    except Exception as e: print('CPU',e)
    sc.cycles.samples=samples; sc.cycles.use_denoising=True; sc.cycles.volume_step_rate=2; sc.cycles.max_bounces=6
    sc.render.resolution_x,sc.render.resolution_y=res
    sc.view_settings.view_transform='AgX'
    try: sc.view_settings.look='AgX - Medium High Contrast'
    except TypeError: pass
    return sc
def imp(f):
    a=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=M+f); n=[o for o in bpy.data.objects if o not in a]
    for o in n:
        if o.name.startswith('Icosphere'): o.hide_render=True; o.hide_viewport=True
    return [o for o in n if not o.name.startswith('Icosphere')]
def soldier(f,loc,rz,action,frame,weapon='atelier44/uf_bocage.glb',scale=1):
    n=imp('soldiers/'+f+'.glb'); rig=[o for o in n if o.type=='ARMATURE'][0]
    w=None
    if weapon:
        wn=imp(weapon); w=[o for o in wn if o.parent is None][0]
    rig.data.pose_position='REST'; bpy.context.view_layer.update()
    if w:
        b=rig.data.bones['weapon']; want=rig.matrix_world@Matrix.Translation(b.head_local)@Matrix.Rotation(math.pi,4,'Z')
        base=w.matrix_world.copy(); base.translation=(0,0,0)
        w.parent=rig; w.parent_type='BONE'; w.parent_bone='weapon'; bpy.context.view_layer.update(); w.matrix_world=want@base
    rig.data.pose_position='POSE'
    act=[a for a in bpy.data.actions if a.name.split('.')[0]==action][-1]
    rig.animation_data_create(); rig.animation_data.action=act
    for t in list(rig.animation_data.nla_tracks): rig.animation_data.nla_tracks.remove(t)
    try:
        if act.slots: rig.animation_data.action_slot=act.slots[0]
    except Exception: pass
    sc=bpy.context.scene; sc.frame_set(int(frame)); 
    pose={p.name:(p.matrix_basis.copy()) for p in rig.pose.bones}
    rig.animation_data_clear()
    for p in rig.pose.bones: p.matrix_basis=pose[p.name]
    rig.matrix_world=Matrix.Translation(loc)@Matrix.Rotation(rz,4,'Z')@Matrix.Scale(scale,4)@rig.matrix_world
    bpy.context.view_layer.update(); return rig
class Kit:
    def __init__(s,*files):
        s.o={}
        for f in files:
            for o in imp(f):
                if o.parent is None: s.o[o.name]=o
        textures()
        for o in s.o.values():
            for c in [o]+list(o.children_recursive): c.hide_render=True; c.hide_viewport=False
            o.location=(0,0,-500)
    def put(s,name,loc,rz=0,sc=1,tilt=0):
        src=s.o[name]; m=Matrix.Translation(loc)@Matrix.Rotation(rz,4,'Z')@Matrix.Rotation(tilt,4,'X')@Matrix.Scale(sc,4)
        base=src.matrix_world.copy(); base.translation=(0,0,0)
        for c in [src]+list(src.children_recursive):
            if c.type!='MESH': continue
            n=c.copy(); n.parent=None; bpy.context.scene.collection.objects.link(n); n.hide_render=False
            rel=src.matrix_world.inverted()@c.matrix_world; n.matrix_world=m@base@rel
def cam(loc,tgt,lens,dof=None,f=2.8):
    c=bpy.data.cameras.new('c'); c.lens=lens; o=bpy.data.objects.new('c',c); bpy.context.scene.collection.objects.link(o)
    o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=o
    if dof: c.dof.use_dof=True; c.dof.focus_distance=dof; c.dof.aperture_fstop=f
    return o
def light(kind,loc,tgt,energy,color,size=1):
    l=bpy.data.lights.new('l',kind); l.energy=energy; l.color=color
    if kind=='AREA': l.size=size
    elif kind=='SUN': l.angle=size
    else: l.shadow_soft_size=size
    o=bpy.data.objects.new('l',l); o.location=loc; o.rotation_euler=(Vector(tgt)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o); return o
def mat(name,color,rough=.8,metal=0,emit=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value=(*color,1); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    if emit: b.inputs['Emission Color'].default_value=(*color,1); b.inputs['Emission Strength'].default_value=emit
    return m
def save(p):
    bpy.context.scene.render.image_settings.file_format='PNG'; bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)

import os
def textures():
    for m in bpy.data.materials:
        n=m.name.split('.')[0]; p=R+'client/public/textures/'+n+'.png'
        if not m.node_tree or not os.path.exists(p) or m.get('tx'): continue
        b=next((x for x in m.node_tree.nodes if x.type=='BSDF_PRINCIPLED'),None)
        if not b or b.inputs['Base Color'].is_linked or n=='sand' and False: continue
        m['tx']=1; t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(p,check_existing=True); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
        q=p.replace('.png','_n.png')
        if os.path.exists(q):
            t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(q,check_existing=True); t.image.colorspace_settings.name='Non-Color'
            k=m.node_tree.nodes.new('ShaderNodeNormalMap'); m.node_tree.links.new(t.outputs[0],k.inputs['Color']); m.node_tree.links.new(k.outputs[0],b.inputs['Normal'])
def plume(loc,size,dens=5,fire=0,color=(.05,.045,.04),seed=0,noise_scale=.9):
    """nuvola di fumo o terra: sfera sfumata rotta dal rumore"""
    bpy.ops.mesh.primitive_cube_add(size=2,location=loc); o=bpy.context.object; o.scale=size
    m=bpy.data.materials.new('plume'); m.use_nodes=True; t=m.node_tree; t.nodes.clear(); N=t.nodes.new; L=t.links.new
    out=N('ShaderNodeOutputMaterial'); v=N('ShaderNodeVolumePrincipled'); L(v.outputs[0],out.inputs['Volume']); v.inputs['Color'].default_value=(*color,1); v.inputs['Anisotropy'].default_value=.2
    tc=N('ShaderNodeTexCoord'); ln=N('ShaderNodeVectorMath'); ln.operation='LENGTH'; L(tc.outputs['Object'],ln.inputs[0])
    g=N('ShaderNodeNewGeometry'); no=N('ShaderNodeTexNoise'); no.noise_dimensions='4D'; no.inputs['W'].default_value=seed; no.inputs['Scale'].default_value=noise_scale; no.inputs['Detail'].default_value=7; no.inputs['Roughness'].default_value=.62; L(g.outputs['Position'],no.inputs['Vector'])
    a=N('ShaderNodeMath'); a.operation='MULTIPLY_ADD'; a.inputs[1].default_value=2.4; a.inputs[2].default_value=-.62; L(no.outputs[0],a.inputs[0])
    b=N('ShaderNodeMath'); b.operation='SUBTRACT'; L(a.outputs[0],b.inputs[0]); L(ln.outputs['Value'],b.inputs[1])
    c=N('ShaderNodeMath'); c.operation='MULTIPLY'; c.use_clamp=False; c.inputs[1].default_value=dens; L(b.outputs[0],c.inputs[0])
    d=N('ShaderNodeMath'); d.operation='MAXIMUM'; d.inputs[1].default_value=0; L(c.outputs[0],d.inputs[0]); L(d.outputs[0],v.inputs['Density'])
    if fire:
        mr=N('ShaderNodeMapRange'); mr.inputs['From Min'].default_value=.62; mr.inputs['From Max'].default_value=.0; mr.inputs['To Min'].default_value=0; mr.inputs['To Max'].default_value=fire; L(ln.outputs['Value'],mr.inputs[0]); mm=N('ShaderNodeMath'); mm.operation='MULTIPLY'; L(mr.outputs[0],mm.inputs[0]); L(d.outputs[0],mm.inputs[1]); L(mm.outputs[0],v.inputs['Emission Strength']); v.inputs['Emission Color'].default_value=(1,.3,.06,1)
    o.data.materials.append(m); return o
