"""
Copertina del progetto: lo sbarco, con i modelli veri del gioco.
Blender -b --factory-startup -P tools/blender/vetrina/copertina.py -- finale   (oppure: bozza)
Scrive /tmp/ultimo-fronte/copertina.png
"""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from scena import *
from mathutils import noise
q=sys.argv[-1]=='bozza'
reset(); sc=gpu(48 if q else 220,(1200,600) if q else (2560,1280)); sc.frame_set(1)
random.seed(6)
kit=Kit('borgo/modules.glb','omaha/pezzi.glb')
# sabbia bagnata
bpy.ops.mesh.primitive_grid_add(x_subdivisions=260,y_subdivisions=260,size=90,location=(0,22,0)); g=bpy.context.object
def h(x,y): return .22*noise.noise(Vector((x*.22,y*.22,0)))+.05*noise.noise(Vector((x*1.3,y*1.3,3)))
for v in g.data.vertices: v.co.z=h(v.co.x,v.co.y+22)
for p in g.data.polygons: p.use_smooth=True
m=mat('sabbia',(.16,.125,.09),.5); g.data.materials.append(m); nt=m.node_tree; b=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=1.2; n.inputs['Detail'].default_value=8
r=nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position=.38; r.color_ramp.elements[0].color=(.09,.09,.09,1); r.color_ramp.elements[1].position=.6; r.color_ramp.elements[1].color=(.8,.8,.8,1)
co=nt.nodes.new('ShaderNodeTexCoord'); nt.links.new(co.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs[0],r.inputs[0]); nt.links.new(r.outputs[0],b.inputs['Roughness'])
bp=nt.nodes.new('ShaderNodeBump'); n2=nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=14; n2.inputs['Detail'].default_value=6; nt.links.new(co.outputs['Object'],n2.inputs['Vector']); nt.links.new(n2.outputs[0],bp.inputs['Height']); bp.inputs['Strength'].default_value=.35; nt.links.new(bp.outputs[0],b.inputs['Normal'])
# ostacoli e mezzi
for x,y,rz,s in [(-5.6,5.5,.5,1.1),(6.8,7,1.2,1.1),(-9,12,.2,1),(3.2,14,2,1),(10.5,15,.9,1),(-3.5,19,1.5,1),(8,23,.4,1),(-13,21,1,1),(15,25,2.2,1),(-8,28,.3,1)]: kit.put('hedgehog',(x,y,h(x,y)-.05),rz,s)
kit.put('element_c',(-12.5,16,0),.25,1); kit.put('element_c',(13.5,20,0),-.3,1); kit.put('log_ramp',(-17,24,0),.2)
kit.put('sherman',(4.6,17.5,-.1),.35,1.1); kit.put('lca',(-8.5,27,0),.3,1)
for i in range(11): kit.put('beach_debris',(random.uniform(-9,9),random.uniform(4,20),0),random.uniform(0,6),random.uniform(.6,1))
# la squadra avanza verso di noi
P=[('us',(1.55,1.0),.16,'run',6,'uf_ecume'),('us',(3.75,3.3),.1,'run',14,'uf_vire'),('us',(.15,3.3),-.12,'run',17,'uf_orage'),('us',(6.3,5.6),.3,'crouch_walk',12,'uf_ronce'),('us',(-1.9,6.2),-.15,'run',4,'uf_bocage'),('us',(2.2,8.4),.05,'run',10,'uf_vire'),('us',(-4.2,10),-.2,'run',15,'uf_bocage'),('us',(9.5,12.5),.2,'run',3,'uf_vire')]
for f,(x,y),rz,a,fr,w in P: soldier(f,(x,y,h(x,y)),rz,a,fr,'atelier44/'+w+'.glb')
# cielo: alba dietro il fumo
w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; nt=w.node_tree; bg=next(n for n in nt.nodes if n.type=='BACKGROUND')
tc=nt.nodes.new('ShaderNodeTexCoord'); sep=nt.nodes.new('ShaderNodeSeparateXYZ'); rp=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(tc.outputs['Generated'],sep.inputs[0]); nt.links.new(sep.outputs['Z'],rp.inputs[0]); nt.links.new(rp.outputs[0],bg.inputs['Color'])
e=rp.color_ramp.elements; e[0].position=0; e[0].color=(1.0,.42,.12,1); e[1].position=.55; e[1].color=(.02,.045,.075,1); x=e.new(.1); x.color=(.62,.3,.14,1); x=e.new(.26); x.color=(.12,.15,.18,1); bg.inputs['Strength'].default_value=.6; sc.view_settings.exposure=-.15
# sole basso alle spalle, luce fredda di fronte, bagliore di uno scoppio
light('SUN',(-14,60,9),(0,0,1),5.5,(1,.56,.26),.03)
light('AREA',(-6,-5,5),(1.5,3,1.1),420,(.5,.72,1),5); light('AREA',(6,-4,3),(2,2,1.2),240,(1,.8,.6),3)
light('POINT',(-5,12.6,1.6),(0,0,0),3800,(1,.42,.12),.5)
# scoppio: fiammata, terra scagliata e fumo
plume((-5.2,15,2.6),(3.4,3.4,4.2),9,3.2,(.10,.075,.055),2)
plume((-6.5,17,7.5),(4.5,4,4.5),1.6,0,(.10,.09,.08),5,.5)
plume((13,34,10),(9,7,13),.9,0,(.06,.06,.06),9,.28); plume((-20,44,12),(9,8,15),.8,0,(.07,.07,.07),3,.25)
em=mat('fuoco',(1,.35,.06),emit=16); dk=mat('terra',(.035,.028,.02),1)
for i in range(240):
    a=random.uniform(0,6.28); el=random.uniform(.5,1.5); d=random.uniform(1.5,7.5)
    p=(-5.2+math.cos(a)*math.cos(el)*d,15+math.sin(a)*math.cos(el)*d,.3+math.sin(el)*d)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=random.uniform(.015,.085),location=p,rotation=(random.random()*6,0,0)); o=bpy.context.object; o.scale=(1,.7,random.uniform(1,2)); o.data.materials.append(em if random.random()<.12 else dk)
# foschia
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,32,9)); v=bpy.context.object; v.scale=(120,66,22); vm=bpy.data.materials.new('v'); vm.use_nodes=True; nt=vm.node_tree; nt.nodes.clear(); o=nt.nodes.new('ShaderNodeOutputMaterial'); s=nt.nodes.new('ShaderNodeVolumePrincipled'); s.inputs['Density'].default_value=.018; s.inputs['Anisotropy'].default_value=.55; s.inputs['Color'].default_value=(.8,.8,.82,1); nt.links.new(s.outputs[0],o.inputs['Volume'])
tn=nt.nodes.new('ShaderNodeTexNoise'); tn.inputs['Scale'].default_value=.13; tn.inputs['Detail'].default_value=4; tc=nt.nodes.new('ShaderNodeTexCoord'); ma=nt.nodes.new('ShaderNodeMapRange'); ma.inputs['From Min'].default_value=.4; ma.inputs['From Max'].default_value=.75; ma.inputs['To Min'].default_value=.005; ma.inputs['To Max'].default_value=.04
ge=nt.nodes.new('ShaderNodeNewGeometry'); nt.links.new(ge.outputs['Position'],tn.inputs['Vector']); nt.links.new(tn.outputs[0],ma.inputs[0]); nt.links.new(ma.outputs[0],s.inputs['Density']); v.data.materials.append(vm)
cam((-.5,-2.9,.85),(.35,6,1.95),27,4.5,3.2)
save(str(OUT/'copertina.png'))
