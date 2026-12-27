"""Thread of Hope. A stop-motion story about a shadow that will not let go.

Generate from the GameBrain checkout with Blender in background mode.
The released film uses 0..164 at 24 fps. All geometry is original.
"""
import argparse
import importlib.util
import math
from math import sin, cos, pi, sqrt, radians
from random import Random
from pathlib import Path
import sys
import wave
from tempfile import TemporaryDirectory
from hashlib import sha256

import bpy
from mathutils import Vector

# Reuse the miniature workshop from One place at the pier.
kit = importlib.util.spec_from_file_location("miniature", Path(__file__).resolve().parents[1] / "pier" / "scene.py")
scene = importlib.util.module_from_spec(kit)
keep_bytecode = sys.dont_write_bytecode
sys.dont_write_bytecode = True
try:
    kit.loader.exec_module(scene)
finally:
    sys.dont_write_bytecode = keep_bytecode
obj, mesh, surface = scene.obj, scene.mesh, scene.surface
box, oval, tube, cord, hoop = scene.box, scene.ellipsoid, scene.cylinder, scene.line, scene.ring
layer, light = scene.layer, scene.light
rng = Random(325)
TAU = 2 * pi
FACE = (pi / 2, 0, 0)
R = .395
X, Y, Z = -.018, 0., 1.19
HOOK = -.33 * R
AX = X + HOOK
AZ = Z + .84 * R
SNIP = 1.815
CUT = 72
S = None


def key(item, frame, pos=None, rot=None, scale=None):
    scene.animate(item, frame + 1, pos, rot, scale)


def shoot(name, lens, f, plan):
    return scene.camera(name, lens, f, [(frame + 1, *data) for frame, *data in plan])


def colors():
    global paper, rust, indigo, gold, cordred, copper, glint, rim, ink, deep, velvet, felt, amber
    global shade, snow, silver, lilac, midnight, trim, timber, honey, coal, wool, wire
    paper = surface("Mulberry • lemon cream", "ffe7aa", .78, 0, .065, 74, .0024)
    rust = surface("A little rouge", "eb7952", .83, 0, 0, 50, .0013)
    gold = surface("Scuffed brass", "e9a348", .235, .80, .016, 90, .00048)
    copper = surface("Rose gold", "ab502b", .38, .72, 0, 39, .0008)
    glint = surface("Gold leaf", "ffe591", .278, .68, .12, 50, .0006)
    rim = surface("Marigold braid", "df8233", .55, 0, .012, 60, .003)
    cordred = surface("Vermilion cotton", "dd2b11", .84, 0, .065, 148, .0025)
    wire = surface("Cotton highlight", "f25221", .72, 0, .06, 180, .00068)
    indigo = surface("Tidewater", "284559", .64, 0, 0, 13, .002)
    ink = surface("India ink", "3a1920", .65, 0, 0, 24)
    deep = surface("Petrol lacquer", "13434b", .33, .21, 0, 16, .0034)
    velvet = surface("Blue velvet", "22344d", .6, 0, 0, 68, .01)
    felt = surface("Robin • felt", "b32a16", .86, 0, .02, 99, .0028)
    amber = surface("Warm window", "ffb252", .49, 0, 4)
    shade = surface("The escaped shadow", "192739", .96, 0, .025, 82, .004)
    snow = surface("Tiny bits of sun", "ffeac6", .52, 0, 4.5)
    silver = surface("Nickel silver", "cddbe7", .21, .88, 0, 45, .00013)
    lilac = surface("Distant roofs", "485c86", .76, 0, .1, 22, .003)
    midnight = surface("Distant slates", "252f54", .71, 0, .065, 14, .005)
    trim = surface("Warm edges", "a36636", .48, .28, 0, 19, .003)
    timber = surface("Deep cherry", "542f29", .58, 0, 0, 11, .006)
    honey = surface("Maple", "a3562d", .52, 0, 0, 21, .0032)
    coal = surface("A closed door", "161a21", .54, .12)
    wool = surface("Snow • wool", "fff2ca", .93, 0, .01, 108, .004)


def cutout(name, path, thickness, paint, parent=None, pos=(0, 0, 0), width=.0015, rot=(0, 0, 0)):
    # A hand-cut profile in XZ. The camera sees the negative Y face.
    area = sum(a*d - b*c for (a,b),(c,d) in zip(path, path[1:] + path[:1]))
    if area < 0:
        path = list(reversed(path))
    n = len(path)
    vertices = [(x, y, z) for y in (-thickness/2, thickness/2) for x, z in path]
    faces = [tuple(range(n)), tuple(reversed(range(n, n * 2)))]
    faces.extend((a, a+n, (a+1)%n+n, (a+1)%n) for a in range(n))
    return mesh(name, vertices, faces, paint, pos, parent, rot, bevel=width)


def star(name, pos, size, paint, parent=None, angle=0, n=4, fraction=.29):
    pts = []
    for j in range(n*2):
        a = pi*j/n + angle
        r = size if j % 2 == 0 else size*fraction
        pts.append((.82*r*cos(a), r*sin(a)))
    return cutout(name, pts, min(.007, size*.105), paint, parent, pos, min(.0005, size*.02))


def arc(center, start, stop, r, n, scale=1):
    return [(center[0] + r*cos(start+(stop-start)*i/n), center[1] + r*scale*sin(start+(stop-start)*i/n)) for i in range(n+1)]


def rimline(name, points, y, radius, paint, parent=None, close=False):
    return cord(name, [(x,y,z) for x,z in points], radius, paint, parent, close)


def crescent(r):
    tip = .35
    offset = .73
    inside = sqrt(1+offset**2-2*offset*tip)
    a = math.acos(tip)
    b = math.acos((tip-offset)/inside)
    return arc((0,0), a, TAU-a, r, 68) + arc((offset*r,0), TAU-b, b, inside*r, 52)[1:-1]


def artwork(charm):
    cutout("The moon • three sheets thick", crescent(R), .016, paper, charm, width=.002)
    rimline("Rolled saffron edge", crescent(R), -.004, .0044, rim, charm, True)
    rimline("Gilt line", arc((0,0), 1.61, 4.7, R-.021, 66), -.0083, .0027, gold, charm)
    for i in range(45):
        a = 1.64 + i*.068
        if abs(a-1.94) > .12:
            pt = ((R-.032)*cos(a), -.009, (R-.032)*sin(a))
            oval("Needle holes", pt, (.0028,.001,.0028), trim, charm, n=8)
    # A sleeping eye, tiny lashes, a mouth and a stamped rosy cheek.
    eye = arc((-.201,.088), pi+.27, TAU-.27, .051, 26, .54)
    rimline("Sleeping eye", eye, -.011, .0045, ink, charm)
    for i in range(3):
        a, b = eye[4+i*3]
        rimline("Lash", [(a,b),(a-.008+i*.002,b-.011)], -.011, .0026, ink, charm)
    rimline("A secret", arc((-.156,-.016), pi+.22, TAU-.45, .024, 18, .41), -.011, .00275, ink, charm)
    oval("Brush of cinnabar", (-.255,-.009,.002), (.041,.002,.024), rust, charm)
    for x, z, size in [(-.255,.18,.026), (-.142,.232,.012),(-.196,-.134,.046),(-.097,-.278,.022),(-.25,-.098,.012)]:
        star("Gold star", (x,-.010,z), size, gold, charm, x)
    for i in range(20):
        a, d = rng.choice((rng.uniform(2,2.42), rng.uniform(3.5,4.45))), rng.uniform(.27,.342)
        oval("Spatter", (d*cos(a),-.010,d*sin(a)), (.003,.0015,.003), glint, charm, n=8)
    tube("Punched hole", (HOOK,0,.84*R), .018, .019, ink, charm, FACE, bevel=.001)
    for face in [-.01,.01]:
        hoop("Round eyelet", (HOOK,face,.84*R), .0195, .005, gold, charm, FACE)
    cord("Overhand knot", [(HOOK,.006,.407),(HOOK+.012,.015,.368),(HOOK,.018,.331),
         (HOOK,-.018,.331),(HOOK+.004,-.016,.37),(HOOK,-.005,.394),(HOOK,0,.411)],
         .0054,cordred,charm,round=True)
    for i in range(3):
        hoop("Knot", (HOOK,0,.391+i*.005), .0085, .0036, wire if i==2 else cordred, charm)
    cord("Loose end", [(HOOK,.004,.388),(HOOK-.031,-.008,.38),(HOOK-.05,-.02,.355)],
         .0047,cordred,charm,round=True)



def dusk():
    mat = surface("Indigo folded sky", "255889", .91)
    tree = mat.node_tree
    shaders = tree.nodes
    sky = shaders.get("Principled BSDF")
    coords = shaders.new("ShaderNodeTexCoord")
    split = shaders.new("ShaderNodeSeparateXYZ")
    colors = shaders.new("ShaderNodeValToRGB")
    for node, x in ((coords,-765),(split,-545),(colors,-360)):
        node.location = (x,155)
    ramp = colors.color_ramp
    ramp.elements.remove(ramp.elements[1])
    for i, (stop, value) in enumerate(((0.,"cf7c6b"),(.22,"4793a7"),(.475,"185881"),(.71,"122a53"),(.92,"08132c"))):
        q = ramp.elements[0] if not i else ramp.elements.new(stop)
        q.color = (*scene.linear(value),1)
    tree.links.new(coords.outputs["Generated"], split.inputs[0])
    tree.links.new(split.outputs["Z"], colors.inputs[0])
    tree.links.new(colors.outputs["Color"], sky.inputs["Base Color"])
    tree.links.new(colors.outputs["Color"], sky.inputs["Emission Color"])
    sky.inputs["Emission Strength"].default_value = .73
    return mat


def room():
    layer("01    Sill • schoolhouse at dusk")
    # The streets are separate layers of paper. The shadow sits on the window
    # in front of them, so stars disappear behind it as it climbs.
    box("Winter sky", (0,2.29,1.81), (8,.05,3.8), dusk())
    for i in range(144):
        x, z = rng.uniform(-1.76,1.8), rng.uniform(.82,3.39)
        size = rng.uniform(.002,.008)
        if i%7 == 1:
            star("Foil", (x,2.16,z), size*3.2, snow, angle=.16)
        else:
            oval("Pinprick", (x,2.2,z), (size,.003,size), amber if i % 6 == 1 else snow, n=8)
    ridge = surface("Last mountains", "246a78", .81, 0, .42, 32,.001)
    for depth,h,paint in [(1.99,1.03,ridge),(1.82,.86,lilac),(1.73,.71,indigo)]:
        path = [(-2,-1)] + [(i*.25,h+rng.random()*.19+sin(i*.9)*.115) for i in range(-8,9)] + [(2,-1)]
        cutout("Mountains",path,.006,paint,None,(0,depth,0))
    for i in range(23):
        x = i*.142-1.55
        h = rng.uniform(.55,.85)
        z = rng.uniform(.11,.21)
        y = rng.uniform(1.42,1.58)
        half = rng.uniform(.083,.105)
        mat = rng.choice([midnight,indigo,deep])
        cutout("Distant house",[(-half,0),(-half,h),(0,h+z),(half,h),(half,0)], .07,mat,None,(x,y,0))
        box("Chimney", (x+.045,y-.015,h+.083),(.023,.028,.118),mat)
        for j in range(3):
            for side in (-1,1):
                if rng.random() < .54:
                    box("Lights on", (x+side*.037,y-.039,h-.05-.081*j),(.029,.006,.043),amber)
    # Frame the arched recess.
    for side in [-1,1]:
        box("Wainscot", (side*1.96,1.16,1.68), (2,.14,3.4), indigo)
        box("Deep jamb", (side*.936,1.11,1.01), (.105,.3,2.02), deep)
        box("Gilt reveal", (side*.888,.956,1.01), (.017,.017,2.02), trim)
        box("Leadwork", (side*.735,1.195,1.44), (.036,.049,2.21), deep)
        box("Glazing bars", (side*.735,1.15,1.44), (.009,.055,2.21), trim)
    for d, thick, t, paint in [(.936,.063,1.11,deep),(.884,.012,1.04,trim),(.86,.012,1.105,deep),(.78,.016,1.131,deep)]:
        rimline("Window • crown",arc((0,1.98),0,pi,d,100),t,thick,paint)
    for z in [.918, 2.14]:
        box("Transom", (0,1.17,z), (1.84,.067,.051), deep)
        box("Edge light", (0,1.133,z+.015), (1.84,.014,.009), trim)
    for x in (-.82,.82):
        box("Mullion", (x,1.152,1.48),(.014,.065,2.21), deep)
    box("Skirting", (0,1.135,.192), (4,.33,.41),deep)
    box("Sill", (0,1.065,.397), (2.26,.51,.097),honey,bevel=.018)
    box("Sill • stripe", (0,.805,.397), (2.22,.014,.017),gold)
    for z in [.052,.093,.316]:
        box("Moulding", (0,.918,z), (2.15,.108,.037),trim if z>.2 else timber)
    box("Floor", (0,0,-.083),(6,6,.072),timber)
    floor = [surface("Herringbone",a,.38,.05,0,6,.009) for a in ["925032","8d452d","a15e39","723923","915538"]]
    for i in range(-9,6):
        y = i*.199
        off = -.58+((i+8)*.37)%1.16
        for j in range(-2,3):
            x = off+j*1.16
            box("Floorboards", (x,y,-.025), (1.157,.197,.05), rng.choice(floor), bevel=.0035)
            for d in [-.047,.047]:
                tube("Nail", (x+.54,y+d,-.002), .005,.006,copper,n=10)
            for _ in range(7):
                x0 = x+rng.uniform(-.52,.26)
                y0 = y+rng.uniform(-.091,.091)
                dist = rng.uniform(.08,.31)
                cord("Fibre", [(x0+dist*k/10, y0+.002*sin(k/3),-.0003) for k in range(11)],
                     rng.uniform(.00042,.0012), timber)
    # Painted little spools on the sill.
    for x,y,z,s,paint in [(-.681,.986,.445,.147,cordred),(-.534,.934,.445,.093,felt),(.713,1,.445,.176,rim)]:
        spool = obj("Spool",None,(x,y,z))
        tube("Wooden core",(0,0,s/2),.034,s,honey,spool)
        for d in [.005,s-.005]:
            tube("Rim",(0,0,d),.061,.018,trim,spool)
        tube("Yarn",(0,0,s/2),.048,s-.023,paint,spool)
        for j in range(14):
            hoop("Winding",(0,0,.016+j*(s-.031)/13),.047,.0031,paint,spool,(j*.002,0,0))
    for i in range(3):
        x = -.697+i*.012
        bk = obj("Notebook", None, (x,.324,.019+i*.103),rot=(0,0,.26-i*.235))
        box("Pages", (0,0,.04),(.4,.38,.085),paper,bk)
        for z in [-.007,.088]:
            box("Boards",(0,0,z),(.42,.399,.013),[indigo, rust, deep][i],bk)
        box("Spine",(0,-.19,.04),(.42,.028,.101),[indigo, rust, deep][i],bk)
        for x0 in [-.16,-.138,.11,.139]:
            box("Spine • foil",(x0,-.206,.04),(.008,.006,.09),gold,bk)
    # One continuous garland, separate stars to keep the silhouette readable.
    pts = [((i-8)*.14,.64,2.13+.014*(i-8)**2) for i in range(17)]
    cord("Bunting",pts,.0036,gold,round=True)
    for i,(x,y,z) in enumerate(pts):
        if i in (3,6,12,14):
            length = .083+(i%5)*.051
            cord("Lurex",[(x,y,z),(x,y,z-length)],.0021,gold)
            s = star("Gingerbread star",(x,y,z-length-.05),.076,glint if i%2 else rim,angle=.21,n=5,fraction=.54)
            for f in (0,46,98,164):
                key(s,f,rot=(0,.1*sin(i+f*.05),.46*cos(i+f*.051)))


def lighting():
    layer("06    Footlights")
    light("Through the curtains", (-1.21,-.81,1.96),(0,0,1.15),"ffc08a",46,.69,1.64)
    light("Warm bounce", (1.24,-2.15,2.15), (0,0,1),"ffe2d4",11,1.4)
    light("Moonlit sill", (.72,.77,2.69),(-.02,-.25,.98),"a5ddff",82,.71,1.7)
    light("Edge of the floor", (-1.25,-.62,.57), (0,.16,0),"ffb255",24,.31,1.8)
    light("Snip • edge glint", (-.35,-.05,2.92), (-.18,0,1.8),"fff4db",10,.22,2.1)
    light("Blue hour", (-1.14,1.18,2.76),(0,1.9,1.7),"9bc1ee",21,1.08)
    light("Paper town", (-.72,.56,1.14),(.15,1.58,.55),"89c5de",7,.6)



def cotton(name, length, parent):
    steps = int(length*170)
    for j, mat in enumerate([cordred,wire,cordred]):
        path=[]
        for k in range(steps+1):
            t=k/steps
            a=TAU*(j/3+length*19*t)
            path.append((.002*cos(a),.002*sin(a),t*length))
        cord(name,path,.0034,mat,parent)


def motion():
    layer("02    Gold • the paper moon")
    pivot = obj("Moon • swing then tumble",None,(AX,0,Z+.393))
    charm = obj("The paper moon",None,(-HOOK,0,-.393),pivot)
    tip=obj("Tail • falls with the moon",None,(0,0,0),pivot)
    artwork(charm)
    for f in [0,10,19,30,47,62,68,72]:
        tilt = .16*sin((f-10)*.113)*(1-min(f/65,1))
        twist = .28*sin(f*.076)*(1-min(f/69,1))
        rot = (0,tilt,twist)
        key(pivot,f,(AX,0,Z+.393),rot)
        key(tip,f,rot=(0,-tilt,0))
    # The front catches air, exposing the broad face. Follow the edge to
    # contact, lift once on the fold, then let the paper relax on the boards.
    for f, x,y,z, a,b,c in [
        (74,-.021,-.004,1.16,-4,0,1),(77,-.026,-.027,1.001,-16,6,-7),
        (80,-.045,-.054,.798,-45,13,-19),(83,-.068,-.109,.583,-79,20,-28),
        (86,-.034,-.154,.431,-101,10,-24),(89,.029,-.196,.321,-125,-4,-9),
        (92,.111,-.257,.208,-108,-7,9),(94,.143,-.29,.132,-97,-6,18),
        (96,.174,-.322,.093,-86,-6,26),(98,.183,-.337,.063,-83,-3,29),
        (100,.191,-.35,.03,-90,0,32),(102,.195,-.354,.044,-93,0,33),
        (105,.202,-.361,.024,-89,0,35),(109,.203,-.362,.021,-90,0,35.5),
        (115,.204,-.362,.02,-90,0,35.5),(164,.204,-.362,.02,-90,0,35.5)]:
        rot=tuple(map(radians,(a,b,c)))
        pivot.rotation_euler=rot
        position=Vector((x,y,z))+pivot.rotation_euler.to_matrix() @ Vector((HOOK,0,.393))
        key(pivot,f,position,rot)
    cotton("Cotton • at eyelet",SNIP-Z-.392,tip)
    for f,b in [(75,.056),(80,-.09),(84,-.65),(91,-1.5),(95,-1.92),(103,-1.67),(116,-1.73)]:
        key(tip,f,rot=(0,b,0))
    top=obj("Loose end • recoil",None,(AX,0,2.965))
    cotton("Cotton • from ceiling",2.965-SNIP,top)
    for f, angle,scale in [(0,0,1),(72,0,1),(75,.042,.967),(80,-.056,.989),(92,.034,.978),
                          (105,-.029,.985),(125,.02,.98),(144,-.012,.98),(164,.009,.98)]:
        key(top,f,rot=(pi,angle,0),scale=(1,1,scale))
    layer("03    Blue • the shadow that stays")
    fixed = obj("Shadow • rise until the snip",None,(0,0,0))
    shadow = cutout("Cut from the night", crescent(.418), .005, shade, fixed)
    shadow.visible_shadow = False
    # A seam of light travels up the inside edge as the eye opens.
    tip = .35
    offset = .73
    inside = sqrt(1+offset**2-2*offset*tip)
    b = math.acos((tip-offset)/inside)
    line = arc((offset*.418,0), TAU-b, b, inside*.418, 54)
    rimline("Blue edge",line,-.003,.0028,indigo,fixed)
    for f,x,z,angle in [(0,.374,1.039,.05),(29,.417,1.37,-.05),(55,.446,1.524,.065),
                        (72,.45,1.588,.105),(74,.45,1.588,.105),(164,.45,1.588,.105)]:
        key(fixed,f,(x,1.064,z),(0,angle,0))
    # The silhouette stays still. Only its eye moves.
    rimline("Shadow • eyelid",arc((-.201,.083),pi+.21,TAU-.21,.051,25,.55),-.005,.0044,indigo,fixed)
    eye=star("Shadow • wake",(-.201,-.009,.087),.033,snow,fixed,.1)
    for f,s in [(0,.001),(133,.001),(138,1.16),(142,.85),(153,.88),(164,.89)]:
        key(eye,f,scale=(s,s,s))


def shears():
    layer("04    Tailor's shears • two blades, one hinge")
    hand = obj("Child • reach",None,(0,0,0))
    for f, x,y,z,a in [
        (0,1.86,-.12,1.61,-.32),(28,1.09,-.088,1.63,-.27),(31,.66,-.058,1.695,-.21),
        (40,.352,-.043,1.785,-.075),(53,.136,-.014,1.832,.075),
        (63,.091,0,1.813,.061),(69,.086,0,1.806,.048),(72,.082,0,1.803,.055),
        (75,.081,0,1.801,.061),(79,.139,-.065,1.78,-.045),(89,.622,-.265,1.65,-.117),
        (100,1.5,-.451,1.566,-.34),(164,1.86,-.422,1.42,-.31)]:
        key(hand,f,(x,y,z),(0,a,.0))
    for i in (-1,1):
        stem = obj("Upper blade" if i==1 else "Lower blade",None,(0,i*.0065,0),hand)
        # The two shearing edges are tangent to the red cotton at F72.
        path=[(-.379,0),(-.362,.012),(-.329,.018),(-.064,.041),(-.026,.043),
              (.014,.046),(.094,.019),(.085,-.008),(.006,-.032),(-.045,-.026),(-.068,0)]
        cutout("Blade • tempered steel",[(x,z*i) for x,z in path],.012,silver,stem,width=.00185)
        cutout("Blade • polished bevel",[(-.379,0),(-.062,0),(-.069,.011*i),(-.341,.005*i)],
               .003,glint,stem,(0,-.0063,0),.0005)
        rimline("Gilt spine",[(-.324,.016*i),(-.082,.036*i),(-.047,.037*i)],-.0066,.0022,gold,stem)
        rimline("Shank",[(.015,0),(.075,-i*.007),(.135,-i*.043),(.184,-i*.077)],0,.019,gold,stem)
        pivot=(.262,0,-.112*i)
        for r,y,paint,width in [(.092,0,gold,.016),(.082,-.009,copper,.004),(.097,-.007,glint,.0042)]:
            ring=hoop("Brass loops",(pivot[0],y,pivot[2]),r,width,paint,stem,FACE)
            ring.scale.x=1.17
            ring.scale.y=.91
        for k in range(3):
            star("Fine ornament",(-.116-.029*k,-.0078,.021*i),.007-.001*k,gold,stem,.23)
        for f,a in [(0,7),(30,7),(46,13.5),(61,15.5),(66,15.5),(69,10.8),
                    (71,3.3),(72,-.8),(74,-1.5),(80,1),(88,3.5),(105,8),(164,9)]:
            key(stem,f,rot=(0,radians(a*i),0))
        # Two red wool thumbs wrap the loops like the paws on a toy bear.
        thumb = obj("Mitten • pinch",None,pivot,stem)
        oval("Mitten • tip",(.016,-.035,0),(.096,.066,.063),felt,thumb)
        oval("Mitten • curl",(.075,.038,.006*i),(.14,.058,.074),felt,thumb)
        for j in range(7):
            a=(j-3)*.27
            def stitch(angle):
                return (.016+.096*sin(angle),-.035-.066*cos(angle)*.975,.015*i)
            cord("Backstitch",[stitch(a-.077),stitch(a+.077)],.0023,wool,thumb)
        for j in range(3):
            x=.009+j*.016
            cord("Knit",[(x-.004,-.1,-.006*i),(x,-.101,-.015*i),(x+.005,-.1,-.006*i)],
                 .00125,rim,thumb)
    tube("Brass hinge", (0,0,0),.045,.042,gold,hand,FACE,bevel=.006)
    tube("Rose • inset", (0,-.023,0),.033,.01,copper,hand,FACE,bevel=.002)
    hoop("Flight of fancy",(0,-.03,0),.03,.002,glint,hand,FACE)
    tube("Pin", (0,-.031,0),.018,.015,gold,hand,FACE,bevel=.005)
    box("Screwdriver notch", (0,-.039,0),(.026,.002,.0041),ink,hand,rot=(0,.67,0))
    oval("Mitten • palm",(.482,.059,0),(.204,.123,.211),felt,hand)
    for i in range(7):
        oval("Knitted cuff",(.526+i*.018,.062,.015),(.04,.152,.198),wool if i not in [1,4] else deep,hand)
    oval("Wool coat",(.937,.052,.013),(.306,.151,.195),indigo,hand)



def direction():
    layer("05    Editor • the crew's cut")
    shoot("01   Paper Moon", 53,1.21,[
        (0,(-.25,-2.73,1.372),(-.043,0,1.27),(-.256,0,1.178),.032),
        (29,(.021,-2.548,1.343),(-.054,0,1.322),(-.256,0,1.178),-.008)])
    shoot("02   Child Cuts", 52,1.42,[
        (30,(.673,-1.921,1.718),(.082,0,1.665),(-.21,0,1.36),-.018),
        (47,(.596,-1.886,1.783),(.082,0,1.67),(-.175,0,1.71),-.021),
        (67,(.55,-1.846,1.768),(.077,0,1.722),(-.145,0,1.812),-.016),
        (73,(.511,-1.855,1.76),(.077,0,1.714),(-.145,0,1.81),-.013),
        (80,(.36,-2.128,1.503),(-.068,-.014,1.072),(-.138,-.06,.976),.018),
        (89,(.053,-2.476,1.301),(-.02,-.074,.457),(-.054,-.19,.309),.04),
        (101,(-.279,-2.521,1.289),(.147,-.111,.333),(.043,-.31,.03),.05),
        (104,(-.271,-2.552,1.279),(.15,-.121,.326),(.042,-.324,.023),.045)])
    shoot("03   Shadow Waits", 41.5,1.78,[
        (105,(-.169,-3.091,1.186),(.048,.19,.848),(-.02,-.31,.05),.002),
        (121,(-.155,-3.083,1.181),(.045,.25,.865),(.06,-.199,.177),0),
        (140,(-.108,-3.066,1.132),(.047,.39,.844),(.216,1.07,1.591),-.012),
        (164,(-.086,-3.054,1.108),(.044,.41,.843),(.228,1.064,1.641),-.018)])
    for fr,label in ((CUT,"Cotton parts"),(100,"Touchdown"),(138,"A question")):
        S.timeline_markers.new(label, frame=fr)



def sound_strip(work, strips, channel, name, shot, frames, cue, count, digest, title):
    at, level = cue
    if not (0 <= at < frames and 0 <= level <= 100):
        raise ValueError("Use a frame in this shot and a level from 0 to 100.")
    path = Path(__file__).with_name(name)
    if (path.is_symlink() or not path.is_file() or path.stat().st_size > 4 * count + 4096
            or sha256(path.read_bytes()).hexdigest() != digest):
        raise ValueError("Check the bundled sound effect.")
    # Extend the short sounds to the next full frame with silence. This
    # keeps the end of a transient even on versions that round strip duration.
    with wave.open(str(path), "rb") as source:
        if source.getparams()[:4] != (2, 2, 48000, count):
            raise ValueError("Check the sound duration and format.")
        samples = source.readframes(count)
    with wave.open(str(work / name), "wb") as target:
        target.setparams((2, 2, 48000, 0, "NONE", "not compressed"))
        target.writeframes(samples + bytes((-count % 2000) * 4))
    strip = strips.new_sound(title, "//" + name, channel, shot + at)
    strip.volume = level / 100 if level else 1
    strip.mute = level == 0
    handle = "right_handle" if hasattr(strip, "right_handle") else "frame_final_end"
    setattr(strip, handle, min(shot + frames, getattr(strip, handle)))
    if getattr(strip, handle) != min(shot + frames, shot + at + math.ceil(count / 2000)):
        raise ValueError("Check the sound strip length.")
    return strip


def pack(studio, out, thread, snip):
    note = bpy.data.texts.new("Start here")
    note.write("""Thread of Hope
The hand opens. Something stays behind.

Space plays the cut. The frame numbers match GameBrain.
Try 68, 72 and 77. Look for the contact between the gold and the thread.
At 105 the next shot reveals the cost. Follow the shadow at 138.

Camera marks
  0–29    Paper Moon      One string and two moons
 30–104   Child Cuts      Is the cut early enough to see the tail recoil?
105–164   Shadow Waits    The shadow waits at the window.
                          The paper moon lies on the floor.

Both original sounds are packed in the Video Sequencer. A sound
left out of your rehearsal is muted here. Change one at a time.
The first mix starts the thread on F4 and the scissors on F71.
Where does your eye go when the room is silent?

In the Outliner choose a collection by number. Orbit to see where
the layers of paper sit. Edit the child, the shears, the moon, the
shadow or the cameras. Render a still with F12. Save a copy first.
""")
    studio["Sound starts"] = [thread[0], 30 + snip[0]]
    studio["Levels (%)"] = [thread[1], snip[1]]
    studio["Blade contact"] = 72
    studio["Focal plane"] = "Watch the focus shift from the floor to the window in camera 03."
    pack_tracks(studio, out, "Thread of Hope.blend", [
        ("thread.wav", 0, 30, thread, 39757,
         "e3191a69b4a4bbfdac36306f8f3e8ccdcf4a15f8c671ff3f603dc857323d48f1", "Cotton and paper"),
        ("scissors.wav", 30, 75, snip, 7350,
         "be32b6785d5fa7feb473e2366d02f75261b934f7a077e50c93e5996743d2d7dc", "Scissors")
    ])


def pack_tracks(studio, out, filename, effects):
    with TemporaryDirectory(dir=out) as stage:
        work = Path(stage)
        bpy.context.preferences.filepaths.save_version = 0
        # Resolve // paths against a new working file, never a user project.
        if "FINISHED" not in bpy.ops.wm.save_as_mainfile(
            filepath=str(work / "Stage.blend"), compress=False, relative_remap=False
        ):
            raise RuntimeError("Could not prepare the stage.")
        editor = studio.sequence_editor_create()
        strips = editor.strips if hasattr(editor, "strips") else editor.sequences
        tracks = [(sound_strip(work, strips, i, *effect), effect[0])
                  for i, effect in enumerate(effects, start=1)]
        bpy.ops.file.pack_all()
        if set(bpy.utils.blend_paths(absolute=False, packed=True)) != {"//" + name for _, name in tracks}:
            raise RuntimeError("Check the packed media.")
        for track, name in tracks:
            if not track.sound.packed_file or track.sound.packed_file.data != (work / name).read_bytes():
                raise RuntimeError("The sound changed while packing.")
        studio.render.use_sequencer = False
        studio.sync_mode = "AUDIO_SYNC"
        studio.audio_volume = 1
        studio.frame_set(0)
        path = out / filename
        if "FINISHED" not in bpy.ops.wm.save_as_mainfile(
            filepath=str(path), compress=False, relative_remap=False
        ):
            raise RuntimeError("Could not save the editable set.")


def main():
    global S
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="New directory for the .blend and any frame renders")
    parser.add_argument("--thread", nargs=2, type=int, metavar=("FRAME", "LEVEL"), default=(4, 56))
    parser.add_argument("--snip", nargs=2, type=int, metavar=("FRAME", "LEVEL"), default=(41, 85))
    parser.add_argument(
        "--optix", action="store_true", help="Use an available NVIDIA OptiX device for this render only"
    )
    parser.add_argument("--draft", action="store_true", help="Render previews at half width and height")
    parser.add_argument("--samples", type=int, default=40, choices=range(1, 513), metavar="1-512")
    frames = parser.add_mutually_exclusive_group()
    frames.add_argument("--frames", type=int, choices=range(165), nargs="+", metavar="0-164")
    frames.add_argument("--render", action="store_true", help="Render all 165 pictures")
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])
    if not bpy.app.background or bpy.data.filepath or bpy.data.is_dirty:
        parser.error("Run in a fresh background session using --factory-startup.")
    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if not any(h.__name__ == "private_scene" for h in bpy.app.handlers.save_pre):
        parser.error("Run src/blender/private-scene.py before this script to clear saved folder history.")
    S = bpy.context.scene
    S.name = "Thread of Hope • the window"
    S.frame_start = 0
    S.frame_end = 164
    S.render.engine = "CYCLES"
    S.render.resolution_x = 1080
    S.render.resolution_y = 1920
    S.render.resolution_percentage = 100
    S.render.fps = 24
    S.render.fps_base = 1
    S.render.image_settings.file_format = "PNG"
    S.render.filepath = "//frames/"
    S.render.image_settings.color_mode = "RGB"
    S.render.use_motion_blur = True
    S.render.motion_blur_shutter = 0.28
    S.cycles.samples = args.samples
    S.cycles.use_denoising = True
    S.cycles.max_bounces = 5
    S.cycles.diffuse_bounces = 2
    S.cycles.glossy_bounces = 3
    S.cycles.transparent_max_bounces = 16
    S.cycles.sample_clamp_indirect = 3
    S.cycles.seed = 14
    world = bpy.data.worlds.new("Over the rooftops")
    S.world = world
    world.color = scene.linear("38425b")
    S.view_settings.view_transform = "AgX"
    S.view_settings.look = "AgX - Medium High Contrast"
    scene.SCENE = S
    colors()
    room()
    motion()
    shears()
    direction()
    lighting()
    cuts = sorted((m.frame, m.camera) for m in S.timeline_markers if m.camera)
    if [start for start, _ in cuts] != [0, 30, 105]:
        raise RuntimeError("Wrong camera marks")
    S.frame_set(0)
    S.camera = cuts[0][1]
    for area in bpy.context.screen.areas:
        if area.type == "VIEW_3D":
            area.spaces.active.region_3d.view_perspective = "CAMERA"
            area.spaces.active.overlay.show_overlays = False
            area.spaces.active.shading.color_type = "MATERIAL"
    pack(S, out, args.thread, args.snip)
    print("GameBrain Blender version: " + bpy.app.version_string)
    if args.optix:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "OPTIX"
        prefs.get_devices()
        if not any(device.type == "OPTIX" for device in prefs.devices):
            raise RuntimeError("No OptiX device found. Omit --optix for CPU rendering.")
        for device in prefs.devices:
            device.use = device.type == "OPTIX"
        S.cycles.device = "GPU"
    S.render.resolution_percentage = 50 if args.draft else 100
    S.render.use_persistent_data = True
    for f in range(165) if args.render else dict.fromkeys(args.frames or []):
        S.frame_set(f)
        if S.camera != next(c for start, c in reversed(cuts) if start <= f):
            raise RuntimeError("Wrong camera at F%d" % f)
        S.render.filepath = str(out / ("F%03d.png" % f))
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError("Missing picture F%d" % f)


if __name__ == "__main__":
    main()
