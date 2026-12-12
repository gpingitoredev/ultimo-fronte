"""
Modelli su sfondo trasparente, e le tre fasi (forma, rete, colore) di soldato, carro e carabina.
Blender -b --factory-startup -P tools/blender/vetrina/modelli.py
Scrive in /tmp/ultimo-fronte/
"""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from scena import *
OUT=str(OUT)+'/'
def bounds(obs):
    P=[o.matrix_world@Vector(c) for o in obs for c in o.bound_box]; lo=Vector([min(p[i] for p in P) for i in range(3)]); hi=Vector([max(p[i] for p in P) for i in range(3)]); return lo,hi
def studio(obs,res,az=-35,el=14,lens=70,fit=1.0,key=1):
    sc=gpu(72,res); sc.render.film_transparent=True
    lo,hi=bounds(obs); c=(lo+hi)/2; r=(hi-lo).length/2
    a,e=math.radians(az),math.radians(el); d=Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))
    fov=2*math.atan(36/2/lens); asp=res[0]/res[1]; v=2*math.atan(math.tan(fov/2)/max(1,asp)) if asp>1 else fov
    # distanza che fa entrare tutta la sagoma
    cm=cam(c+d*r*5,c,lens); bpy.context.view_layer.update()
    inv=cm.matrix_world.to_3x3().inverted(); q=[inv@((o.matrix_world@Vector(k))-c) for o in obs for k in o.bound_box]
    tx=math.tan(fov/2) if asp>=1 else math.tan(fov/2)*asp; ty=tx/asp
    dist=max(max(abs(p.x)/tx,abs(p.y)/ty)+p.z for p in q)*1.06/fit; cm.location=c+d*dist
    s=r*r*key
    right=d.cross(Vector((0,0,1))).normalized()
    light('AREA',c+d*r*2-right*r*2+Vector((0,0,r*2.2)),c,90*s,(1,.88,.72),r*1.6); light('AREA',c+d*r*1.6+right*r*2.6+Vector((0,0,r*.4)),c,34*s,(.55,.74,1),r*2)
    light('AREA',c-d*r*2.4+right*r*1.5+Vector((0,0,r*1.6)),c,150*s,(1,.62,.3),r*1.2); light('AREA',c-d*r*2-right*r*2+Vector((0,0,r)),c,70*s,(.5,.7,1),r)
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; b=next(n for n in w.node_tree.nodes if n.type=='BACKGROUND'); b.inputs['Color'].default_value=(.05,.065,.08,1); b.inputs['Strength'].default_value=1
def stages(obs,name):
    save(OUT+name+'_3.png')
    clay=mat('argilla',(.62,.58,.52),.75)
    keep={o:[s.material for s in o.material_slots] for o in obs}
    for o in obs:
        o.data=o.data.copy()
        for i in range(len(o.data.materials)): o.data.materials[i]=clay
        if not o.data.materials: o.data.materials.append(clay)
    save(OUT+name+'_1.png')
    # rete: linee sopra l'argilla scura
    dark=mat('scuro',(.035,.05,.065),.7); line=mat('linea',(1,.62,.16),.5,0,2.2)
    for o in obs:
        for i in range(len(o.data.materials)): o.data.materials[i]=dark
        o.data.materials.append(line); w=o.modifiers.new('rete','WIREFRAME'); lo,hi=bounds(obs); w.thickness=(hi-lo).length*.0016; w.use_replace=False; w.material_offset=len(o.data.materials)-1; w.use_even_offset=False
    save(OUT+name+'_2.png')
def kitobs(name):
    k=Kit('borgo/modules.glb','omaha/pezzi.glb'); b=set(bpy.data.objects); k.put(name,(0,0,0)); return [o for o in bpy.data.objects if o not in b]
G=[('sherman',-38,16),('lca',-32,26),('casemate',-30,18),('villa_a',-34,14),('hedgehog',-30,16),('element_c',-36,16),('mg_pit',-30,30),('bunker',-34,16),('truck',-38,16),('sandbags_nest',-20,28),('tank_wreck',-40,18),('apple_tree',-30,8)]
for n,a,e in G:
    reset(); o=kitobs(n); studio(o,(900,700),a,e); save(OUT+n+'.png')
reset(); o=kitobs('sherman'); studio(o,(1100,800),-38,16); stages(o,'fasi_sherman')
reset(); n=imp('atelier44/uf_bocage.glb'); o=[x for x in n if x.type=='MESH']; textures(); studio(o,(1600,520),68,12); stages(o,'fasi_bocage')
reset(); r=soldier('us',(0,0,0),0,'idle',1,'atelier44/uf_vire.glb'); bpy.context.view_layer.update()
o=[x for x in bpy.data.objects if x.type=='MESH' and not x.name.startswith('Icos')]; studio(o,(800,1200),-28,6,85); stages(o,'fasi_soldato')
for f,w in (('us','uf_vire'),('de','uf_bocage'),('ru','uf_ronce')):
    reset(); r=soldier(f,(0,0,0),0,'idle',1,f'atelier44/{w}.glb'); o=[x for x in bpy.data.objects if x.type=='MESH' and not x.name.startswith('Icos')]; studio(o,(800,1100),-24,5,85); save(OUT+'sold_'+f+'.png')
for w in ('bocage','vire','orage','ecume','ronce','vigie','verger','orne','aigle','galet'):
    reset(); n=imp(f'atelier44/uf_{w}.glb'); o=[x for x in n if x.type=='MESH']; textures(); studio(o,(1000,420),70,10); save(OUT+'arma_'+w+'.png')
