"""Uniformi low-poly con pieghe e pesi disegnati sulle articolazioni del rig originale."""
from math import sin, cos, pi
from mathutils import Matrix
import bmesh

from . import portrait, headgear, hands
from .facets import Model, ellipse, tint, mix

# giubba, pantalone, ghette, cuoio, tessuto degli spallacci, zaino, coperta, metallo
PALETTES = {
    'us': ('#87805b','#645e46','#ac9b72','#5d3b29','#c0ae81','#9a8d62','#616445','#746b50'),
    'de': ('#546661','#515a56','#363330','#322925','#433833','#6c7256','#676b5a','#818784'),
    'ru': ('#a28b58','#726341','#61553e','#493329','#6e422b','#9b8559','#74604b','#b79257')
}


def blend(a,b,t):
    return [(a,1-t),(b,t)]


def lathe(m, rows, bones, colors, n=12, power=.86, mat=0):
    m.loft([ellipse(*r[:5],n,power,*r[5:]) for r in rows],bones,colors,mat)


def torso(m,f):
    cloth,pants,_,leather,strap,pack,roll,metal = PALETTES[f]
    shade=tint(cloth,.77)
    skin=portrait.LOOK[f][0]
    # Bacino e lembo della giacca con orlo e piega in vita.
    lathe(m,[(0,5,837,132,88),(0,7,887,175,114),(0,6,968,166,114),(0,2,1004,151,108)],
          'hips',pants,16)
    hem = {'us':955,'de':894,'ru':920}[f]
    lathe(m,[(0,1,hem,202 if f=='de' else 193,139),(0,1,hem+12,203 if f=='de' else 194,140),(0,0,981,171,122),(0,0,1025,160,119),
             (0,0,1064,171,130),(0,-2,1092,168,122),(0,-3,1165,172,123),
             (0,-3,1240,185,131),(0,-2,1342,202,139),(0,1,1405,211,124),
             (0,2,1446,195,102),(0,2,1484,130,80),(0,2,1497,75,64)],
          ['hips','hips',blend('hips','spine',.45),'spine','spine','spine',
           blend('spine','chest',.22),blend('spine','chest',.7),'chest','chest','chest','chest','chest'],
          [tint(cloth,.87),cloth,shade,cloth,tint(cloth,.9),cloth,cloth,cloth,cloth,cloth,cloth,shade],16,.78)
    lathe(m,[(0,4,1463,66,64),(0,7,1525,56,55),(0,4,1570,54,55),(0,0,1610,59,61)],
          ['chest','neck',blend('neck','head',.55),'head'],[tint(skin,.77),tint(skin,.84),skin],12)
    # Colletto rialzato, apertura e revers in vera geometria.
    neckcol=('#344440' if f=='de' else shade)
    lathe(m,[(0,0,1462,91,93),(0,4,1490,81,76),(0,6,1516,74,68),(0,6,1522,75,69)],
          'chest',[shade,neckcol,tint(neckcol,1.19)],14)
    def flap(points,color):
        ids=[m.vertex(p,'chest') for p in points]
        if sum(a[0]*b[2]-b[0]*a[2] for a,b in zip(points,points[1:]+points[:1]))<0:
            ids.reverse()
        m.face(ids,color)
    if f!='ru':
        flap([(-49,-89,1492),(0,-138,1400),(49,-89,1492),(0,-87,1509)],tint(shade,.71))
        for s in (-1,1):
            flap([(0,-105,1490),(s*58,-74,1517),(s*112,-100,1455),(s*64,-135,1414 if f=='us' else 1431)],neckcol)
            flap([(0,-105,1490),(s*64,-135,1414 if f=='us' else 1431),(s*38,-137,1435)],tint(neckcol,.77))
            flap([(s*58,-74,1517),(s*78,2,1516),(s*112,-100,1455)],tint(neckcol,.9))
    else:
        m.box((0,-69,1498),(27,9,37),'chest',shade,1,(-15,0,0))
        m.rod((0,-73,1501),(0,-79,1501),6,'chest',metal,1)
    # Bordo verticale della giacca cucito lungo la linea dei bottoni.
    m.band([(0,-133,1056),(0,-130,1168),(0,-139,1240),(0,-145,1342),
            (0,-128,1405),(0,-107,1446),(0,-84,1484)],24,6,(1,0,0),
           ['spine',blend('spine','chest',.25),blend('spine','chest',.7)]+['chest']*4,tint(cloth,.91))
    for z,y in [(1100,-133),(1185,-136),(1270,-144),(1355,-146),(1436,-117)]:
        if f=='us' and z<1400:
            continue
        bone='chest' if z>=1240 else 'spine'
        m.rod((0,y,z),(0,y-6,z),7,bone,metal,1)
    for s in (-1,1):
        angle=-s*13
        m.box((s*97,-124,1323),(111,43,126),'chest',tint(cloth,.91),7,(3,0,angle))
        m.box((s*97,-148,1323),(22,7,109),'chest',cloth,1,(3,0,angle))
        m.box((s*98,-154,1365),(115,14,39),'chest',tint(cloth,1.07),4,(-6,0,angle))
        m.rod((s*81,-162,1360),(s*81,-169,1360),6,'chest',metal,1)
        if f=='de':
            m.box((s*115,0,1480),(88,56,13),'chest',neckcol,3,(0,17*s,0))
    lathe(m,[(0,0,987,179,133),(0,0,1045,179,133)],'spine',strap,20,.78)
    m.box((0,-137,1016),(68,15,54),'spine',metal,4,mat=1)
    m.box((0,-146,1016),(51,3,36),'spine',tint(metal,.6),1,mat=1)
    m.box((0,-149,1016),(30,5,7),'spine',tint(metal,1.23),1,mat=1)


def sleeves(m,f,s,side):
    cloth,_,_,_,strap,_,_,metal=PALETTES[f]
    up,lo='upper_arm.'+side,'forearm.'+side
    # Da polso a spalla. Gli anelli attorno al gomito condividono progressivamente i pesi.
    rows=[(241,0,865,36,36),(240,2,903,43,43),(239,3,932,44,43),
          (237,4,943,55,52),(235,7,977,56,55),(233,10,1021,59,58),
          (229,12,1072,56,59),(228,18,1094,62,63),(226,17,1109,56,56),
          (225,19,1133,66,65),(224,19,1158,63,64),(223,18,1177,69,69),
          (221,18,1192,63,63),(215,15,1250,73,73),(205,13,1340,83,84),
          (197,10,1404,88,89),(194,12,1441,77,78),(188,12,1466,59,57),(182,11,1479,33,34)]
    bends=[0,0,0,9,-12,5,1,14,12,0,-12,-12,-10,0,0,0,6,12,8]
    bones=[lo]*7+[blend(lo,up,t) for t in (.11,.25,.5,.75,.9)]+[up]*7
    cols=[tint(cloth,v) for v in (.73,.78,.92,1.03,.98,1,.97,.88,1,.92,1,.91,1,1,1,1,.98,1)]
    lathe(m,[(s*x,y,z,rx,ry,.09*(i%2),s*bends[i]) for i,(x,y,z,rx,ry) in enumerate(rows)],
          bones,cols,10,.88)
    m.box((s*280,0,906),(8,52,43),lo,tint(cloth,.68),3,(0,-4*s,0))
    m.rod((s*283,-9,904),(s*288,-9,904),6,lo,metal,1)
    # Cucitura in rilievo su ogni omero.
    lathe(m,[(s*209,13,1308,81,82,.08,4*s),(s*208,13,1316,82,83,.08,4*s)],
          up,tint(cloth,.88),10)


def legs(m,f,s,side):
    _,pants,gaiter,leather,strap,_,_,metal=PALETTES[f]
    th,sh,ft='thigh.'+side,'shin.'+side,'foot.'+side
    x=s*100
    cuff={'us':346,'de':435,'ru':368}[f]
    rows=[(x,10,cuff-17,54,56),(x,8,cuff+6,76,77,.18,4*s),
          (x,6,cuff+28,81,78,.11,-6*s),(x,2,485,70,73,.06,8*s),
          (x,-4,509,75,81),(x,-7,542,74,79,.02,-8*s),(x,-5,566,81,88,.13,-13*s),
          (x,-5,580,77,84,.05,-12*s),(x,1,651,85,96,.12,4*s),(x,1,775,95,111),
          (x,4,859,101,117,.04),(x,4,910,96,108),(x,6,946,82,87)]
    lathe(m,rows,[sh]*3+[blend(sh,th,t) for t in (.23,.49,.79,.96)]+[th]*4+
          [blend(th,'hips',.38),blend(th,'hips',.74)],
          [tint(pants,v) for v in (.86,1,.97,.96,1,.95,.9,.99,1,1,1,.94)],12,.86)
    if f=='us':
        m.box((x+s*86,-7,755),(42,156,152),th,tint(pants,.88),8,rot=(0,s*4,0))
        m.box((x+s*107,-7,811),(18,160,48),th,tint(pants,1.03),4)
        for k in (-1,1):
            m.rod((x+s*115,38*k,809),(x+s*121,38*k,809),6,th,metal,1)
    boot=leather if f!='us' else gaiter
    lathe(m,[(x,19,116,55,64),(x,17,149,58,66),(x,17,177,53,62),(x,16,207,58,64),
             (x,13,cuff-29,66,76),(x,12,cuff-16,70,79),(x,12,cuff,70,79)],
          sh,[boot,tint(boot,.89),boot,boot,tint(boot,.81),tint(boot,.91)],12)
    if f=='us':
        for k in range(4):
            m.box((x+s*(58+2*k),2,195+k*37),(9,34,13),sh,tint(gaiter,.69),1)
    elif f=='ru':
        for k in range(2):
            z=cuff-54-k*70
            lathe(m,[(x,13,z,68-k*5,77-k*6),(x,13,z+12,68-k*5,77-k*6)],sh,tint(boot,.71),12)
    # Suola e tomaia hanno lo stesso contorno. Niente vertici sotto il piano di appoggio.
    outline=[(-33,-181),(27,-182),(49,-165),(57,-101),(48,-18),(47,62),
             (31,86),(-32,86),(-46,65),(-45,0),(-57,-95),(-51,-161)]
    def shape(rx,ry,dy,h):
        return [(x+u*rx, v*ry+dy,h if isinstance(h,(float,int)) else h[i]) for i,(u,v) in enumerate(outline)]
    m.loft([shape(1,.998,0,3),shape(1.015,1,0,20),shape(1,1,0,25),shape(.96,.985,0,29),
            shape(.94,.965,1,[52,52,57,73,117,107,99,99,107,114,75,58]),
            shape(.86,.61,20,[76,76,82,98,133,126,126,126,126,133,98,82]),
            shape(.86,.445,38,148)],ft,
           ['#251e19','#3c3028',tint(leather,.72),leather,tint(leather,1.05),leather])
    if f=='us':
        for j in range(3):
            m.box((x,-87+15*j,85+j*13),(65,8,7),ft,tint(leather,.60),1,(33,0,0))


def equipment(m,f):
    cloth,pants,_,leather,strap,pack,roll,metal=PALETTES[f]
    chest='chest'
    for s in (-1,1):
        # Bretelle con curve continue sulle spalle. In basso seguono il cinturone.
        web=tint(cloth,.72) if f=='ru' else strap
        path=[(s*110,-118,1034),(s*114,-117,1082),(s*118,-116,1185),
              (s*124,-144,1260),(s*129,-165,1359),(s*128,-139,1403),
              (s*128,-91,1459),(s*128,-42,1483),(s*128,15,1488),
              (s*123,74,1468),(s*112,114,1426),(s*85,142,1344),
              (s*62,127,1205),(s*67,127,1040)]
        wide={'us':38,'de':30,'ru':25}[f]
        m.band(path,wide,8,(1,0,0),['spine','spine',blend('spine',chest,.43)]+[chest]*9+
               [blend('spine',chest,.64),'spine'],web)
        m.box((s*129,-165,1368),(wide+7,12,29),chest,metal,2,(-20,0,0),1)
        m.box((s*129,-172,1368),(wide-4,9,16),chest,web,1,(-20,0,0))
        m.box((s*129,-177,1368),(wide+4,3,5),chest,tint(metal,1.28),0,mat=1)
        m.box((s*121,-137,1236),(wide+1,13,16),chest,tint(web,.77),2,(10,0,0))
        count={'us':4,'de':3,'ru':2}[f]
        for j in range(count):
            angle=(j+.75)*1.17/count
            dx=s*(43+151*sin(angle)*.93)
            dy=-157*cos(angle)
            w=134/count
            def pouch(dist,z,W,D,H,c,bev):
                m.box((dx+s*dist*sin(angle),dy-dist*cos(angle),z),(W,D,H),'spine',c,bev,(0,0,s*angle*57.3))
            pouch(0,1017,w,47,94,strap,4)
            pouch(22,1040,w+1,12,43,tint(strap,1.09),3)
            pouch(29,1024,11,6,36,tint(strap,.82),1)
            m.ball((dx+s*33*sin(angle),dy-33*cos(angle),1014),(4,4,4),'spine',metal,1,6,4)
        m.box((s*152,89,965),(76,106,135),'hips',pack,11,(0,0,15*s))
        m.box((s*152,89,1011),(81,113,49),'hips',tint(pack,.83),7,(0,0,15*s))
    if f=='ru':
        # Rotolo a tracolla, più alto sulla spalla sinistra e stretto al fianco.
        pts=[(152,-3,1515),(152,-97,1474),(131,-168,1396),
             (44,-192,1292),(-63,-174,1192),(-153,-113,1105),(-179,-15,1090),
             (-149,114,1117),(-38,176,1210),(80,172,1342),(146,116,1463),(152,41,1510),(152,-3,1515)]
        from mathutils import Vector
        rings=[]
        for i,p in enumerate(pts):
            t=(Vector(pts[(i+1)%(len(pts)-1)])-Vector(pts[(i-1)%(len(pts)-1)])).normalized()
            a=t.cross(Vector((1,0,-1))).normalized()
            b=t.cross(a)
            rings.append([Vector(p)+47*(a*cos(j*pi/5)+b*sin(j*pi/5)) for j in range(10)])
        m.loft(rings,chest,roll,caps=False)
        for i in [3,5,9]:
            p=Vector(pts[i])
            t=(Vector(pts[i+1])-Vector(pts[i-1])).normalized()
            m.rod(p-t*9,p+t*9,49,chest,strap,seg=10)
        m.ball((0,183,1152),(141,89,162),'spine',pack,seg=10,rings=7)
        m.rod((0,191,1260),(0,191,1340),39,'spine',pack)
        m.rod((0,191,1297),(0,191,1318),44,'spine',strap)
    else:
        z=1459 if f=='us' else 1175
        m.box((0,175,1301),(275,118,242),chest,pack,21,taper=(.95,.91))
        m.box((0,226,1371),(268,45,95),chest,tint(pack,1.08),12)
        m.box((0,244,1260),(160,40,103),chest,tint(pack,.9),9)
        m.rod((-164,177,z),(164,177,z),55,chest,roll,seg=12)
        for s in (-1,1):
            m.rod((s*94,177,z),(s*117,177,z),58,chest,strap,seg=12)
            m.rod((s*164,177,z),(s*166,177,z),35,chest,tint(roll,.8),seg=12)
            m.rod((s*166,177,z),(s*169,177,z),25,chest,roll,seg=12)
            m.box((s*103,246,1320),(24,16,207),chest,strap,3)
            m.box((s*103,256,1325),(32,13,29),chest,metal,3,mat=1)
            m.box((s*103,264,1325),(20,4,17),chest,strap)
        m.box((-73,141,987),(158,70,152),'hips',pack,14,(0,-6,0))
        m.ball((74,141,985),(59,54,76),'hips',tint(pack,.73))
        m.rod((74,141,1038),(74,141,1072),23,'hips',metal,1)


def build(faction,arm):
    m=Model()
    portrait.build(m,faction)
    headgear.build(m,faction)
    torso(m,faction)
    equipment(m,faction)
    for s,side in [(1,'L'),(-1,'R')]:
        sleeves(m,faction,s,side)
        legs(m,faction,s,side)
    # Conserva esattamente il riferimento locale dei polsi del gioco.
    bones=arm.data.bones
    for side,fn,mat in [('L',hands.grip_left,bones['hand.L'].matrix_local @ Matrix.Translation(-hands.WRIST_L)),
                         ('R',hands.grip_right,bones['weapon'].matrix_local)]:
        bm,_=fn(subdiv=1)
        bmesh.ops.transform(bm,matrix=mat,verts=bm.verts)
        m.mesh(bm,'hand.'+side,portrait.LOOK[faction][0],2)
    return m.finish(faction+'_body',arm)

