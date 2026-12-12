"""Copricapi senza insegne. Tesa, bordo ribattuto, attacchi, cinghie e minuteria."""
from math import sin,cos,pi
from .facets import tint

# Raggi sui due assi e quote del bordo davanti, di lato e dietro.
BRIMS = {
    'us': [(106,121,1725,1691,1690),(111,126,1718,1680,1679),
           (122,145,1710,1674,1671),(123,146,1707,1671,1668)],
    'de': [(101,119,1722,1689,1685),(104,122,1713,1675,1665),
           (109,127,1711,1671,1660),(124,148,1705,1642,1635),(125,149,1702,1639,1632)],
    'ru': [(103,119,1720,1694,1690),(104,120,1711,1682,1675),
           (113,135,1705,1673,1662),(114,136,1702,1670,1659)],
}
PAINT = {'us':('#596041','#817957','#ceb582'), 'de':('#4b5956','#403933','#9a9480'),
         'ru':('#515c37','#62412f','#b18755')}


def build(m,f):
    col,leather,brass=PAINT[f]
    n=24
    crown={'us':1811,'de':1807,'ru':1818}[f]
    rx,ry,*_=BRIMS[f][0]
    def ring(x,y,front,side,back):
        result=[]
        for i in range(n):
            t=2*pi*i/n
            c=cos(t)
            q=max(0,(c-.18)/.82) if f=='de' and c>0 else abs(c)
            z=side+((front if c>=0 else back)-side)*q**(1.02 if f=='de' else 1.65)
            result.append((x*sin(t),-5-y*c,z))
        return result
    outer=[]
    for r,h in [(.16,0),(.38,5),(.61,16),(.80,34),(.93,56),(.985,78)]:
        outer.append(ring(rx*r,ry*r,crown-h,crown-h-8*r,crown-h-10*r))
    outer.extend(ring(*p) for p in BRIMS[f])
    inner=[[(x*.958,(y+5)*.958-5,z-4) for x,y,z in row] for row in outer]
    shell=inner+outer[::-1]
    cols=[tint(col,.56)]*(len(inner)-1)+[tint(col,.64),tint(col,1.22),tint(col,.92)]+[col]*(len(outer)-3)
    m.loft(shell,'head',cols,1)
    if f=='us':
        # Fascia elastica sulla calotta con passanti sovrapposti sul fianco.
        m.loft([ring(108,123,1727,1700,1698),ring(106,122,1742,1715,1713)],
               'head','#777654',caps=False)
        for t in (1.42,1.68):
            m.box((107*sin(t),-5-123*cos(t),1708),(5,9,20),'head','#93906a',1,(0,-6,(t-1.57)*57.3))
    for s in (-1,1):
        for angle in ([1.42,2.52] if f=='de' else [.97,2.25]):
            x,y=rx*sin(angle)*.99,-5-ry*cos(angle)*.99
            z=crown-78-(14 if f=='us' else 5)
            m.ball((s*x,y,z),(4.5,4.5,4.5),'head',tint(col,1.18),1,8,4)
        points = [(98,-18,1694),(94,-24,1669),(86,-30,1642),(78,-37,1616),
                  (70,-43,1590),(56,-54,1568),(33,-64,1549),(-.7,-67,1545)]
        if f=='us':
            points=[(102,-13,1694),(97,-20,1669),(91,-27,1640),(85,-33,1610),
                    (75,-41,1583),(55,-50,1558),(31,-55,1544),(-.7,-57,1542)]
        if f=='de':
            points=[(x*.94,y-2,z) for x,y,z in points]
        curve=[(x*s,y,z) for x,y,z in points]
        m.band(curve,14 if f=='us' else 12,3.8,(0,1,0),'head',leather)
        x,y,z=curve[3]
        if s==1:
            m.box((x+s*2,y,z),(6,18,16),'head',brass,1,(-12,16*s,0),1)
            m.box((x+s*5,y,z),(2,12,9),'head',leather,0,(-12,16*s,0))
        else:
            m.ball((x+s*2,y,z),(2,3,3),'head',brass,1,6,4)

