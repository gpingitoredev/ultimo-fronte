"""Tre ritratti. Le sezioni anatomiche, le palpebre e le labbra sono superfici disegnate a mano."""
from math import sin, cos, pi
from .facets import mix, tint

# Altezza relativa, semilarghezza, profondità della faccia e della nuca.
# La parte anteriore comprende mento, massetere, zigomi, orbite, arcata e tempie.
SECTIONS = [
    (-103,  26, (84, 84, 83, 80, 77, 70, 56, 49, 45, 43)),
    ( -97,  43, (97, 97, 96, 93, 88, 75, 43, 26, 19, 16)),
    ( -82,  59, (100,99, 97, 92, 83, 66, 26,  4,-16,-23)),
    ( -72,  64, (96, 96, 95, 92, 82, 62, 18,-12,-30,-44)),
    ( -57,  68, (101,101,98, 89, 80, 60, 12,-29,-48,-58)),
    ( -39,  71, (104,103,99, 90, 81, 60,  9,-41,-60,-73)),
    ( -25,  74, (105,104,99, 93, 87, 67,  7,-47,-70,-81)),
    ( -11,  78, (106,103,100,98, 93, 74,  6,-52,-77,-87)),
    (   0,  79, (104,101,96, 94, 90, 74,  4,-54,-80,-91)),
    (  12,  79, (104, 98, 92, 90, 88, 72,  3,-55,-82,-94)),
    (  21,  78, (108,104,101,99, 94, 73,  3,-56,-83,-95)),
    (  31,  79, (110,109,108,105,98, 77,  1,-57,-84,-96)),
    (  47,  80, (108,107,105,102,95, 74, -1,-58,-84,-96)),
    (  70,  77, (101,100, 98, 94,86, 62, -3,-55,-80,-93)),
    (  99,  61, ( 79, 78, 76, 72,63, 45, -5,-43,-67,-79)),
    ( 118,  35, ( 41, 40, 39, 36,31, 23, -5,-28,-42,-48)),
    ( 123,  14, ( 18, 17, 16, 15,13,  9, -5,-15,-19,-22)),
]
X = (0, .155, .31, .51, .705, .89, 1, .91, .58, 0)
LOOK = {
    # pelle, capelli, iride, larghezza, mandibola, naso, sopracciglia
    'us': ('#d3946d','#39251f','#835436',1.015,1.055,1.01,0),
    'de': ('#e7b08a','#835537','#497483',.957,.924,1.045,2.4),
    'ru': ('#d59873','#493029','#677044',1.03,1.01,1.14,-1.3),
}
Z0 = 1651


def build(model, faction):
    skin,hair,iris,sx,jaw,nose,brow = LOOK[faction]
    stubble = mix(skin, '#473934', {'us':.47,'de':.115,'ru':.31}[faction])
    rose = mix(skin, '#b14d3c', .24)
    crease = mix(skin, '#6d3228', .63)
    deep = '#402626'
    dark = tint(hair, .68)
    lid = mix(skin, '#762f27', .28)
    rows = []
    for z,w,ds in SECTIONS:
        width = w*(1+(jaw-1)*min(1,max(0, -z/75)))
        rows.append([(u*width, d, z) for u,d in zip(X,ds)])

    def pt(x,d,z):
        return (sx*x,-d,Z0+z)

    def depth(x,z):
        # Profondità dei piani della guancia per i particolari in rilievo.
        x = abs(x)
        def interp(row):
            for a,b in zip(row, row[1:7]):
                if b[0] >= x:
                    return a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])
            return row[6][1]
        for a,b in zip(rows,rows[1:]):
            if b[0][2] >= z:
                return interp(a)+(interp(b)-interp(a))*(z-a[0][2])/(b[0][2]-a[0][2])
        return interp(rows[-1])

    # Gli anelli condividono la linea mediana. Il colore scolpisce il piano
    # sotto agli zigomi e distingue il taglio dei capelli dalla barba corta.
    rings = []
    for row in rows:
        ring = row + [(-x,d,z) for x,d,z in row[-2:0:-1]]
        rings.append([model.vertex(pt(*p), 'head') for p in ring])
    for i,(a,b) in enumerate(zip(rings,rings[1:])):
        for j in range(len(a)):
            k = min(j,len(a)-1-j)
            col = skin
            if i <= 2 or (i <= 5 and k >= 4) or (i <= 4 and k >= 3):
                col = stubble
            if col == stubble and 1<=k<=4 and 3<=i<=5:
                col = mix(stubble,skin,.42)
            if i==3 and k<3:
                col = [stubble, stubble, skin, skin]
            if i in (0,1) and k > 4:
                col = tint(stubble,.88)
            if i in (6,7) and k in (3,4):
                col = mix(skin,rose,.62)
            if i in (8,9) and k in (1,2,3):
                col = lid
            if i == 10 and k < 4:
                col = tint(skin,.94)
            if (i>=4 and k>=7) or (i>=5 and k==6) or (i>=9 and k==5) or i>12:
                col = hair
            h = (j+1)%len(a)
            model.face([a[j],a[h],b[h],b[j]], col, 2)
    model.face(rings[0][::-1],tint(stubble,.82),2)
    model.face(rings[-1], hair,2)

    detail_verts = {}
    def plane(side, points, color, mat=2):
        # Punti (x,z,profondità) da interno a esterno, faccia verso la camera.
        points = list(dict.fromkeys(points))
        ar = []
        for x,z,d in points:
            key = pt(x*side, d, z)
            if key not in detail_verts:
                detail_verts[key] = model.vertex(key, 'head')
            ar.append(detail_verts[key])
        area = sum(p[0]*q[1]-q[0]*p[1] for p,q in zip(points,points[1:]+points[:1]))
        model.face(ar if side*area>0 else ar[::-1],color,mat)

    def paint(s, outline, col, relief=1):
        ps = [(x,z,depth(x,z)+relief) for x,z in outline]
        for i in range(1,len(ps)-1):
            plane(s,[ps[0],ps[i],ps[i+1]],col)

    def strip(s,a,b,c):
        for i in range(len(a)-1):
            plane(s,[a[i],a[i+1],b[i+1],b[i]],c if isinstance(c,str) else c[i])

    for s in (-1,1):
        # Dorso, punta, ali e narici. Le ali terminano dentro la guancia.
        profile = [
            [(0,29,111),(7,28,109),(12,26,106),(16,24,99)],
            [(0,11,112),(7,11,106),(11,10,101),(17,9,94)],
            [(0,-11,123),(8,-12,117),(12,-12,108),(17,-11,99)],
            [(0,-24,133),(9,-24,129),(15,-23,116),(20,-24,98)],
            [(0,-31,131),(9,-31,125),(17,-28,118),(21,-29,98)],
            [(0,-37,115),(8,-36,113),(16,-34,109),(19,-33,97)],
            [(0,-40,103),(7,-39,102),(12,-37,100),(15,-36,97)]
        ]
        for row in profile:
            for i,(x,z,d) in enumerate(row):
                row[i] = (x*nose, z, d + (2 if faction=='de' and z<0 else 0))
        for i,(a,b) in enumerate(zip(profile,profile[1:])):
            strip(s,a,b, [skin, tint(skin,.965), tint(skin,.935)] if i<3 else
                  [rose,rose,skin] if i==3 else [tint(rose,.83),tint(rose,.76),tint(rose,.86)])
        plane(s,[(6*nose,-34,122),(12*nose,-31,122),(16*nose,-31,118),(13*nose,-34,116)],deep)
        # Occhi a mandorla. Iride e pupilla seguono la curvatura della cornea
        # e sono ritagliate sul contorno delle palpebre.
        tilt = {'us':0,'ru':-.85,'de':.8}[faction] + s*.32
        def eye(x,z,off=0):
            return (x,z+tilt*(x-18)/30,102.8-.17*(x-32)-.018*(x-32)**2-.032*(z-10)**2+off)
        xs = [16,21,27,34,41,46,49]
        high = [9,11.8,13.3,14.2,14.2,13,11]
        low  = [9,7.0,5.8,5.6,6.4,8.5,11]
        top = [eye(x,z) for x,z in zip(xs,high)]
        bot = [eye(x,z) for x,z in zip(xs,low)]
        mid = [eye(x,(u+v)/2) for x,u,v in zip(xs,high,low)]
        for i in range(6):
            if i in (0,5):
                j = 1 if not i else 5
                plane(s,[top[0 if not i else -1],bot[j],top[j]], '#dec3ae')
            else:
                strip(s,top[i:i+2],mid[i:i+2],'#daccca')
                strip(s,mid[i:i+2],bot[i:i+2],'#fcf0d7')
        def aperture(x,curve):
            j = next(i for i in range(6) if xs[i+1]>=x)
            return curve[j]+(curve[j+1]-curve[j])*(x-xs[j])/(xs[j+1]-xs[j])
        for r,off,c in [(6.6,.68,'#271d1b'),(5.45,1.0,iris),(3.25,1.38,'#1b1617')]:
            for i in range(14):
                arc = [eye(31.7,10.7,off)]
                for k in (i,i+1):
                    a = k*pi/7
                    x = 31.7+r*cos(a)
                    z = max(aperture(x,low),min(aperture(x,high),10.7+r*sin(a)))
                    arc.append(eye(x,z,off))
                plane(s,arc,c)
        xx = 31.7-s*2
        plane(s,[eye(xx-1.1,12,1.85),eye(xx,13.55,1.85),eye(xx+1.15,12,1.85),eye(xx,11,1.85)],'#fff4da')
        for up,curve,line in [(1,high,top),(-1,low,bot)]:
            edge = [eye(x,z+up*v*(1 if up==1 else .5),.38) for x,z,v in zip(xs,curve,[.5,1.6,1.7,1.8,2,2,1.6])]
            strip(s,line,edge, dark if up==1 else crease)
            outer = [(x,z,depth(x,z)+.45) for x,z in zip(
                [13,19,26,35,43,49,54], [12,19,21,22,22,18,14] if up==1 else [5,1,-1,-2,0,4,9])]
            strip(s,edge,outer,lid if up==1 else skin)
        # Arcate affusolate, asimmetria lieve tra i lati.
        lower = [(13,20.2),(22,21.4),(36,25.8),(46,26.8),(54,25.1),(59,23.5)]
        upper = [(13,28),(22,30.7),(36,33.8),(46,33),(54,28.5),(59,24.3)]
        def arch(row):
            result = []
            for x,z in row:
                z += brow + s*(1.3 if faction=='de' else .7) + (2 if faction=='ru' and x>34 else 0)
                result.append((x,z,depth(x,z)+3.3))
            return result
        strip(s,arch(lower),arch(upper),[dark,dark,hair,hair,hair])
        paint(s,[(20,-2),(35,-7),(47,-2),(37,-9)],mix(rose,crease,.32),1.25)
        # Labbra e rima irregolare.
        curl = {'us':1.45*s,'de':-1.4,'ru':-1}[faction]
        top = [(0,-49,106),(7,-47,106),(16,-50,102),(27,-55+curl,98)]
        line = [(0,-54,109),(7,-53.6,108),(16,-54,105),(27,-55+curl,98)]
        lip = [(0,-56.4,109),(7,-56,108),(16,-56,105),(27,-56+curl,98)]
        bottom = [(0,-62,104),(7,-62,103),(16,-60,100),(27,-56.4+curl,96)]
        strip(s,top,line,mix(rose,crease,.47))
        strip(s,line,lip,deep)
        strip(s,lip,bottom,mix(rose,crease,.13))
        paint(s,[(0,-63),(16,-63),(9,-67),(0,-67)],tint(stubble,.9),1.3)
        if faction=='ru':
            strip(s,[(0,-42,109),(10,-40,110),(23,-45,104),(31,-53,97)],
                     [(0,-48,113),(12,-53,114),(25,-55,106),(32,-62,96)], [hair,hair,dark])
        # Padiglione modellato a conca con bordo chiaro e lobo.
        ear = [(-12,19),(-1,25),(11,23),(17,14),(14,-3),(6,-24),(-4,-30),(-11,-25),(-12,-10)]
        rings = []
        for radius,xx in [(1,73),(.91,85),(.69,88),(.53,82)]:
            rings.append([model.vertex(pt(s*(xx+z*.14), -y*radius-1, z*radius-6),'head') for y,z in ear])
        for a,b,col in zip(rings,rings[1:],[rose,skin,crease]):
            for i in range(len(a)):
                ids = [a[i-1],a[i],b[i],b[i-1]]
                model.face(ids if s<0 else ids[::-1],col,2)
        model.face(rings[-1] if s<0 else rings[-1][::-1],rose,2)
        for k in range(6,9):
            def sideburn(i,t):
                x,d,z = rows[i][5]
                x1,d1,_ = rows[i][6]
                return (x+(x1-x)*t+1.35,z,d+(d1-d)*t+1.5)
            t = .42 if k==6 else .29
            strip(s,[sideburn(k,t),sideburn(k,.98)],[sideburn(k+1,0 if k==8 else .29),sideburn(k+1,.98)],hair)
        paint(s,[(59,49),(69,29),(70,28),(70,55)],hair,4.0)
        if faction=='de' and s==1:
            for za,zb in [(18,25),(25,31),(31,39)]:
                def nick(z):
                    x = 40 + (z-17)*.37
                    return [(v,z,depth(v,z)+4.8) for v in (x,x+2.35)]
                strip(s,nick(za),nick(zb),mix(skin,'#ffded0',.46))

