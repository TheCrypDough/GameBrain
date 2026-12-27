"""Build the two original endings of Thread of Hope in a fresh Blender session."""
import argparse
import importlib.util
import math
from math import cos, radians, sin, pi
from pathlib import Path
from random import Random
import sys

import bpy
from mathutils import Vector

kit = importlib.util.spec_from_file_location("moon", Path(__file__).resolve().with_name("scene.py"))
moon = importlib.util.module_from_spec(kit)
old_bytecode = sys.dont_write_bytecode
sys.dont_write_bytecode = True
try:
    kit.loader.exec_module(moon)
finally:
    sys.dont_write_bytecode = old_bytecode

scene = moon.scene
obj, mesh, layer = scene.obj, scene.mesh, scene.layer
box, oval, tube, cord, hoop = scene.box, scene.ellipsoid, scene.cylinder, scene.line, scene.ring
surface, light, key, shoot = scene.surface, scene.light, moon.key, moon.shoot
cutout, crescent, star = moon.cutout, moon.crescent, moon.star
rng = Random(18437)
LAST = 143
BAY = 36.


def w(x, y, z):
    return (BAY+x, y, z)


def clamp(t):
    return max(0., min(1., t))


def scale(s):
    return (s, s, s)


def socket(mat, field, plan):
    port = mat.node_tree.nodes["Principled BSDF"].inputs[field]
    for f, value in plan:
        port.default_value = value
        port.keyframe_insert(data_path="default_value", frame=f)


def fade_windows(start, paint, home):
    if home:
        socket(paint, "Emission Strength", [(start, 4), (start+2, 4.4), (start+6, 0.)])
        socket(paint, "Base Color", [(start, (*scene.linear("ffb252"),1)),(start+6,(*scene.linear("172443"),1))])


def warm_star(pos, parent, name, power, distance, plan):
    data = bpy.data.lights.new(name, "POINT")
    data.color = scene.linear("ffb254")
    data.shadow_soft_size = distance
    item = obj(name, data, pos, parent)
    for f, factor in plan:
        data.energy = power * factor
        data.keyframe_insert(data_path="energy", frame=f)
    return item


def the_eye(studio, home):
    moon.room()
    moon.motion()
    moon.lighting()
    # Begin where the original film finished. The source animation remains
    # untouched in its own file. This scene has its own zero-based clock.
    studio.frame_set(164)
    for item in list(studio.objects):
        if item.animation_data:
            item.animation_data_clear()
    studio.frame_set(0)
    layer("07    One star • a decision")
    shadow = studio.objects["Shadow • rise until the snip"]
    eye = studio.objects["Shadow • wake"]
    pivot = studio.objects["Moon • swing then tumble"]
    tail = studio.objects["Tail • falls with the moon"]
    top = studio.objects["Loose end • recoil"]
    fade = [moon.amber.copy() for _ in range(6)]
    for i, paint in enumerate(fade):
        fade_windows(33+i*3, paint, home)
    for item in studio.objects:
        if item.name.startswith("Lights on"):
            item.data.materials[0] = fade[min(5,max(0,int((item.location.x+.86)*3.5)))]
    # The glow in the eye briefly fills the glass. A soft pool of light
    # picks out the real depth of the shadow and window frame.
    warm_star((-.201, -.088, .087), shadow, "A borrowed glint", 1.26, .085,
              [(0,0), (8,.3), (16,1.), (22,.6), (35,.09), (46,0.)])
    for f, size, angle in [(0,.89,0),(6,.71,.05),(15,2.38,.55),(22,1.42,1.39),(32,.96,1.62),(48,.01,1.76)]:
        key(eye,f,rot=(0,angle,0),scale=scale(size))
    for j in range(15):
        angle = j * 2.4
        radius = rng.uniform(.095,.34)
        shard = star("From the eye", (0,0,0), rng.uniform(.004,.013), moon.snow, shadow, j)
        for f, d, size in [(0,0,.001),(8+j%4,0,.001),(15+j%4,.48,1.1),(26+j%5,1,.001)]:
            key(shard,f,(-.201+d*radius*cos(angle),-.021-.018*d,.087+d*radius*sin(angle)),scale=scale(size))
    if home:
        socket(moon.shade, "Emission Color", [(20, (*scene.linear("172334"),1)),(41,(*scene.linear("ffbe55"),1))])
        socket(moon.shade, "Emission Strength", [(16,.025),(26,.14),(36,1.4),(47,4.7),(58,2.9)])
        for f,x,z,a,s in [(0,.45,1.588,.105,1),(19,.45,1.588,.105,1),(26,.46,1.54,.15,1),
                          (38,.29,1.715,-.06,.89),(51,.105,2.12,-.32,.73),(62,.09,2.48,-.16,.47)]:
            key(shadow,f,(x,1.064,z),(0,a,0),scale(s))
        for j in range(25):
            x = rng.uniform(-.28,.22)
            little = star("A little of the night", (0,0,0),rng.uniform(.01,.034),moon.snow)
            start=32+rng.randrange(22)
            for dt,z,s in [(0,0,.001),(3,.016,1),(10,-.074,.84),(19,-.29,.001)]:
                key(little,start+dt,(x+.008*sin(dt+j),1.052-.011*j,1.43+(start-32)*.025+z),
                    (0,j+.034*dt,0),scale(s))
    else:
        # A hand-stitched lead-in. Stitch the shadow to the glass before
        # the severed string catches the eyelet on the floor.
        path=[]
        for j in range(46):
            t=j/45
            path.append((-.201-.126*sin(t*2*pi)+.035*t,-.015-.018*cos(t*4*pi),.082+.39*t))
        thread=cord("Return stitch",path,.0049,moon.cordred,shadow,round=True)
        for f,k in [(0,0.),(12,0.),(23,1.),(35,1.),(41,0.)]:
            thread.data.bevel_factor_end=k
            thread.data.keyframe_insert(data_path="bevel_factor_end",frame=f)
        for f,x,z,a in [(0,.45,1.588,.105),(31,.45,1.588,.105),(46,.36,1.275,-.07),(59,.348,1.197,.04)]:
            key(shadow,f,(x,1.064,z),(0,a,0))
        # Follow the hole, not the centre of mass, through the lift.
        for f,pos,angles in [(23,(.204,-.362,.020),(-90,0,35.5)),(26,(.194,-.36,.043),(-84,3,35)),
                             (31,(.105,-.31,.31),(-52,14,17)),(36,(-.064,-.17,.80),(-22,6,-11)),
                             (43,(-.033,.031,1.291),(5,-6,-9)),(47,(.074,.061,1.216),(4,-10,3)),
                             (54,(-.061,-.024,1.139),(-3,6,10)),(61,(-.018,0,1.19),(0,0,0))]:
            rot=tuple(map(radians,angles))
            pivot.rotation_euler=rot
            key(pivot,f,Vector(pos)+pivot.rotation_euler.to_matrix() @ Vector((moon.HOOK,0,.393)),rot)
        # A short loop remains at the eyelet, the other end stays fixed.
        for f, s in [(22,1.),(29,.54),(39,.18),(55,.07)]:
            key(tail,f,scale=scale(s))
        top.rotation_mode="QUATERNION"
        for f in range(23,63):
            studio.frame_set(f)
            along=pivot.location-top.location
            top.rotation_quaternion=along.to_track_quat("Z","Y")
            top.keyframe_insert(data_path="rotation_quaternion",frame=f)
            key(top,f,scale=(1,1,along.length/(2.965-moon.SNIP)))
    layer("09    Cuts • portrait")
    shoot("01    The eye",60,2.2,[
        (0,(.375,-1.024,1.661),(.272,1.04,1.68),(.255,1.055,1.69),.008),
        (18,(.224,-.55,1.612),(.266,1.055,1.703),(.258,1.055,1.69),-.034),
        (23,(.207,-.55,1.61),(.245,1.055,1.72),(.235,1.055,1.69),-.046)])
    if home:
        shoot("02    A light climbs",40,2.1,[
            (24,(-.17,-3.071,1.087),(.04,.35,.86),(.2,1.055,1.64),-.018),
            (42,(-.037,-2.867,1.081),(.033,.41,1.157),(.19,1.062,1.81),.027),
            (59,(.072,-1.917,1.424),(-.036,.54,1.523),(-.02,1.062,2.36),.015)])
    else:
        shoot("02    Reprise",42,2.5,[
            (24,(-.274,-2.371,.93),(.091,.19,.59),(.111,-.27,.041),.041),
            (34,(-.125,-2.672,1.092),(-.033,.194,.764),(-.19,-.25,.58),-.041),
            (46,(-.054,-2.423,1.52),(-.15,.175,1.326),(-.19,0,1.23),.016),
            (59,(-.122,-2.07,1.376),(-.121,.05,1.248),(-.22,0,1.19),-.007)])


def shell(parent, name, lower, upper, mat):
    # Loft four waterlines. The launch has a broad transom at the stern,
    # tumblehome on both sides, and a sharp stem a little higher at the bow.
    points=[]
    for z, width, run in (lower,upper):
        for j in range(48):
            a=2*pi*j/48
            x=cos(a)
            y=sin(a)*(.93-.41*x)
            points.append((x*run,y*width,z+.135*x**4+.053*x))
    faces=[tuple(reversed(range(48))),tuple(range(48,96))]
    for j in range(48):
        n=(j+1)%48
        faces.append((j,n,48+n,48+j))
    return mesh(name,points,faces,mat,(0,0,0),parent,bevel=.017)


def pilot(parent):
    # Turn the head toward the dock. The hat and braid silhouette still
    # read in the reverse cut when she has to turn back.
    face=surface("Pearwood", "ee9959", .59, grain=13)
    braid=surface("Burnt sugar", "562634", .72,grain=17)
    neck=(.08,0,1.20)
    oval("Sea coat",(.08,0,.975),(.278,.259,.3),scene.saffron,parent)
    for side in (-1,1):
        oval("Sleeve",(.278,side*.162,.911),(.204,.097,.103),scene.saffron,parent,rot=(0,.22,0))
        oval("Glove",(.45,side*.159,.887),(.089,.082,.081),scene.red,parent)
    head=obj("The pilot",None,neck,parent)
    key(head,60,rot=(.09,-.08,-.51))
    key(head,94,rot=(.015,.09,-.16))
    key(head,127,rot=(.03,-.1,-.31))
    oval("Cheeks",(.022,0,.063),(.218,.205,.216),face,head)
    oval("Hair",(-.079,0,.117),(.204,.216,.229),braid,head)
    oval("Topknot",(-.294,0,.061),(.126,.123,.126),braid,head)
    for side in (-1,1):
        oval("Ear",(-.005,side*.194,.065),(.058,.029,.056),face,head)
        oval("Stud",(-.002,side*.216,.028),(.019,.016,.019),moon.gold,head)
        oval("Eye",(.19,side*.108,.075),(.026,.024,.036),moon.ink,head)
        oval("Red cheek",(.143,side*.153,.011),(.05,.02,.033),moon.rust,head,rot=(0,0,-.55*side))
    oval("Nose",(.237,0,.035),(.044,.047,.041),face,head)
    tube("Hat",(-.029,0,.261),.239,.118,scene.red,head,top=.21)
    tube("Cuff",(-.03,0,.219),.259,.058,moon.felt,head)
    oval("Cap",(-.016,0,.301),(.202,.207,.099),scene.red,head)
    oval("Pompom",(-.007,0,.426),(.077,.072,.081),moon.wool,head)
    hoop("Wool scarf",(.074,0,1.131),.188,.059,moon.felt,parent)


def launch(home):
    boat=obj("Post boat",None,w(0,0,.24))
    shell(boat,"Copper keel",(-.64,.36,1.14),(-.215,.65,1.68),scene.red)
    shell(boat,"Blue hull",(-.216,.65,1.68),(.244,.697,1.82),scene.teal)
    shell(boat,"Gold stripe",(.141,.704,1.803),(.178,.706,1.818),moon.glint)
    shell(boat,"Wooden rail",(.24,.729,1.851),(.319,.73,1.872),moon.honey)
    shell(boat,"Deck",(.32,.668,1.814),(.355,.661,1.795),moon.trim)
    for side in (-1,1):
        face=(pi/2,0,0)
        for j in range(-3,5):
            x=j*.328
            y=.695*(.93-.41*x/1.83)*math.sqrt(1-(x/1.83)**2)
            oval("Copper nail",(x,side*(y+.006),.055),(.025,.017,.025),moon.gold,boat,n=10)
        for x in (-.83,-.28,.27):
            y=side*(.65-x*.153)
            hoop("Black fender",(x,y,.239),.135,.041,moon.coal,boat,face)
            cord("Fender lash",[(x,y,.355),(x,side*.50,.532),(x,side*.477,.684)],.016,moon.paper,boat)
        for x in (-.67,.43):
            for z in (.74,1.57):
                box("Cabin trim",(x,side*.496,z),(.093,.076,.085),moon.gold,boat)
            box("Cabin pillar",(x,side*.48,1.17),(.076,.072,.922),scene.cream,boat)
        for j in range(3):
            x=.687+.34*j
            y=side*(.554-.105*j)
            tube("Stanchion",(x,y,.572+.025*j),.019,.446,moon.gold,boat)
        cord("Foredeck rail",[(.52,side*.55,.786),(.95,side*.5,.804),(1.36,side*.351,.852),(1.75,0,.912)],
             .022,moon.glint,boat,round=True)
    box("Wheelhouse",(-.12,0,.56),(1.239,1.044,.437),scene.cream,boat,.067)
    box("Trim",(-.12,0,.743),(1.33,1.092,.123),moon.rim,boat,.035)
    box("Cabin roof",(-.137,0,1.72),(1.53,1.312,.135),moon.felt,boat,.064)
    box("Eave",(-.13,0,1.62),(1.457,1.191,.122),scene.cream,boat,.05)
    box("Oak door",(-.692,0,1.138),(.044,.96,.903),moon.honey,boat)
    pilot(boat)
    hoop("Helm",(.425,0,.95),.179,.027,moon.timber,boat,(0,pi/2,0))
    for side in (-1,1):
        # The wax seal and folded paper identify the mail boat at a glance.
        y=side*.545
        box("Letter",(-.143,y,.524),(.464,.029,.237),moon.paper,boat)
        cord("Sealed", [(-.362,y*1.04,.618),(-.136,y*1.042,.495),(.072,y*1.04,.618)],.01,moon.copper,boat)
        tube("Round red seal",(-.143,y*1.07,.494),.046,.028,moon.felt,boat,(pi/2,0,0))
    tube("Chimney",(-.53,0,2.007),.17,.51,scene.ink,boat)
    tube("Stripe",(-.53,0,2.099),.174,.093,scene.red,boat)
    tube("Cap",(-.53,0,2.239),.201,.084,moon.gold,boat)
    tube("Lamp foot",(.36,0,1.862),.139,.118,moon.gold,boat)
    oval("Lantern",(.36,0,2.026),(.126,.126,.174),scene.warm,boat)
    tube("Lantern roof",(.36,0,2.184),.166,.093,moon.copper,boat,top=.045)
    warm_star((.36,-.05,2.034),boat,"Lamp halo",8,.14,[(60,1),(95,.65),(135,1)])
    warm_star((.06,-.5,1.4),boat,"Wheelhouse lamp",5,.22,[(60,.86),(120,.87)])
    for j in range(3):
        ob=box("Parcel",(-1.092+j*.063,.00,.496+.236*j),(.427,.56,.223),
               [moon.rust,moon.trim,moon.paper][j],boat,.027)
        box("String",(0,0,0),(.029,.584,.239),moon.cordred,ob)
        box("Ribbon",(0,0,0),(.438,.032,.239),scene.cream,ob)
    tube("Socket",(1.515,0,.559),.066,.221,moon.coal,boat)
    for f in range(58,LAST+4,2):
        t=clamp((f-60)/83.)
        if home:
            # Approach, slow along the quay and nudge the rubber tyre.
            x=.172-1.974*(1-t)**2+.035*sin(t*13)
            y=.53-1.106*sin(t*1.58)
            yaw=-.31+.25*t-.024*sin(t*7.)
        else:
            # The turn describes a continuous circular arc in the water.
            a=pi*min(1,t*1.19)
            x=-1.346+1.173*sin(a)-5.1*max(0,t-.84)
            y=.984+1.113*(cos(a)-1)
            yaw=-a
        z=.24+.051*sin(8.71*t)+.011*sin(t*15.4)
        key(boat,f,w(x,y,z),(radians(2.14*sin(10.8*t)),radians(1.8*cos(8.4*t)),yaw))
    # Soft toy puffs drift independently after leaving the stack.
    for i,start in enumerate(range(39,LAST,8)):
        bpy.context.scene.frame_set(max(58,start))
        at=boat.matrix_world @ Vector((-.53,0,2.23))
        puff=oval("Trailing wool",at,(.16,.14,.16),moon.wool,n=16)
        for dt,size in [(0,.001),(6,.64),(15,1.17),(22,.75),(31,.001)]:
            key(puff,start+dt,at+Vector((-.032*dt,.0008*dt*dt,.036*dt)),scale=scale(size))
    return boat


def harbor(studio,home):
    scene.palette()
    layer("10    Winter port")
    scene.tide(BAY,-.01,61,144,length=24,pitch=.138)
    # A stage at a larger scale, still made of painted card.
    skybox=moon.dusk()
    gradient=next(n for n in skybox.node_tree.nodes if n.type=="VALTORGB").color_ramp
    # Carry the last shade above the full camera sweep. Keep the gradient
    # and its horizon exactly where the miniature buildings meet the water.
    for stop in list(gradient.elements):
        stop.position=(stop.position*19+.85)/23
    box("The sky",w(0,13.3,5.15),(40,.1,23),skybox)
    high=Random(661)
    for i in range(41):
        size=high.uniform(.012,.038)
        oval("Top of the sky",w(high.uniform(-9,9),13.1,high.uniform(12.88,16.23)),(size,.016,size),moon.snow,n=8)
    for i in range(194):
        x, z = rng.uniform(-9,9),rng.uniform(2.15,12.86)
        radius=rng.uniform(.011,.049)
        if i%6==0:
            star("Distant stars",w(x,13,z),radius*2.41,moon.snow,angle=.1)
        else:
            oval("Distant speck",w(x,13.1,z),(radius,.015,radius),moon.snow,n=8)
    if home:
        sky=surface("A lamp for one boat","ffeca2",.53,0,2.95,34,.003)
        moonlight=obj("The one light",None,w(.7,11.02,7.4))
        cutout("New moon",crescent(1.56),.125,sky,moonlight)
        moon.rimline("New moon's eye",moon.arc((-.78,.321),pi+.2,2*pi-.2,.201,24,.58),-.076,.022,moon.honey,moonlight)
        for f,x,z,a in [(60,1.54,6.44,-.41),(103,1.02,7.259,-.14),(143,.68,7.58,-.036)]:
            key(moonlight,f,w(x,11.02,z),(0,a,0))
        light("Moon path",w(.05,6.21,6.3),w(.42,0.,0.),"ffda87",1104,1.069)
    for row in range(2):
        path=[(-14,-.3)]+[(j*1.2,3.61+row*.97+rng.uniform(-.61,.52)+.494*sin(j*1.39+row)) for j in range(-11,12)]+[(14,-.3)]
        cutout("Hills",path,.26,[moon.midnight,moon.lilac][row],pos=w(0,8.4+row*.96,0.))
    dark=surface("Empty panes","132345",.19,.23)
    for j in range(-7,8):
        x=j*1.148
        y=4.192+rng.uniform(-.23,.22)
        h=2.8+.45*sin(3.29*j)+.39*cos(1.9*j)
        peak=h+rng.uniform(.47,.86)
        warm=dark if home else ([scene.warm,moon.amber,moon.snow][j%3])
        paint=[moon.deep,moon.lilac,scene.teal,moon.midnight,moon.timber][j%5]
        cutout("A house",[(-.524,0),(-.524,h),(0,peak),(.524,h),(.524,0)],.94,paint,pos=w(x,y,.052))
        box("The flue",w(x-.306,y,h+.237),(.153,.235,.71),moon.ink)
        box("The crown",w(x-.306,y,h+.6),(.207,.266,.073),moon.trim)
        for sign in (-1,1):
            slope=math.atan((peak-h)/.524)
            box("Slate",w(x+sign*.27,y,h+(peak-h)/2+.12),(.62/cos(slope),1.05,.136),moon.midnight,
                rot=(0,sign*slope,0))
            box("Snow",w(x+sign*.27,y-.02,h+(peak-h)/2+.22),(.63/cos(slope),1.07,.08),moon.wool,
                rot=(0,sign*slope,0))
            for i in range(3):
                xx=x+sign*.238
                zz=h-.208-i*.531
                box("Sash",w(xx,y-.483,zz),(.257,.065,.353),moon.deep)
                box("Light in the house",w(xx,y-.533,zz),(.2,.037,.298),warm if i or j%4 else dark)
                box("Pane",w(xx,y-.56,zz+.033),(.201,.023,.022),paint)
                box("Sill",w(xx,y-.523,zz-.177),(.298,.124,.05),moon.trim)
        box("Door",w(x,y-.509,.626),(.32,.096,.716),scene.ink)
        oval("Knocker",w(x+.089,y-.562,.645),(.027,.022,.027),moon.gold,n=12)
        tube("Clock of light",w(x,y-.492,h+.136),.095,.073,warm,None,moon.FACE)
    box("Sea wall",w(0,3.44,.116),(20,.74,.452),moon.coal)
    box("Wall cap",w(0,3.43,.38),(20,.95,.16),moon.indigo)
    layer("11    Last post")
    for i in range(28):
        box("Quay",w(3.475,3.12-i*.235,.541),(2.67,.228,.126),moon.honey,bevel=.017)
    for i in range(6):
        y=2.8-1.08*i
        tube("Bollard",w(2.186,y,.278),.135,1.496,moon.timber)
        tube("Brass rim",w(2.186,y,.88),.145,.084,moon.gold)
        tube("End grain",w(2.186,y,1.019),.138,.049,moon.honey)
        if i:
            cord("Slack", [w(2.18,y,.923),w(2.11,y+.54,.748),w(2.18,y+1.08,.923)],.032,moon.paper,round=True)
    launch(home)
    light("Harbour haze",w(-3,-2,6),w(0,0,1),"b1defe",571,4.)
    light("The dock",w(3.7,-2.9,2.16),w(0,0,1.29),"ffc390",197,1.6)
    light("Bow reflection",w(0,-3.91,1.4),w(0,0,.36),"c0e8ff",52,2.68,.47)
    light("Warm pier" if not home else "Blue pier",w(-1,2.951,3),w(0,0,0),
          "ff8b42" if not home else "529ff7",560 if not home else 287,3,.71)
    light("Roof snow",w(-2,3.1,5.2),w(0,5,2.1),"95d5fe",109,3.)
    end = .34 if home else -1.6
    shoot("03    The last mail",41,5.2,[
        (60,w(.36,-12.293,3.16),w(-.61,.35,2.391),w(-.9,.278,1.5),-.016),
        (86,w(-.047,-11.739,2.561),w(-.198,.45,2.631),w(-.25,.147,1.509),.003),
        (114,w(-.233,-11.367,2.214),w(end*.511,.42,2.751),w(end*.57,-.44,1.293),.012),
        (143,w(-.348,-11.239,1.988),w(end,.417,2.647),w(end,-.71,1.351),.002)])


SOUNDS = {
    "stitch": [
        ("stitch-1.wav", "b53d79a5162449ca1a694798ad0d58be02b89bb829e2348a33a5cb27092d6da1", "The glass"),
        ("stitch-2.wav", "a21489b257cd20d99caa4e16fee052c3a3170eb078d49dbbfc3ad8c9cf00b4e4", "At the window"),
        ("stitch-3.wav", "6d9e9e87fc07f206b9dc6c7c5fca6fbe5ae9fd2736cbbf2a272e501da4105dfc", "The harbor")
    ],
    "sky": [
        ("sky-1.wav", "63e9b6da8192f93fa38de26d0efaeacbff726ae181aad7bdf467e3ab4df7ccaf", "The glass"),
        ("sky-2.wav", "ad4e6e5890b030fbef049a8b922e355bb25552302e7d9ae9647c9fb977ed34c4", "At the window"),
        ("sky-3.wav", "5f50c8250541ca2835cd2dd3a57721e69933486ff7a15868c944810f46e97bd0", "The harbor")
    ]
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ending", required=True, choices=("stitch", "sky"))
    parser.add_argument("--out", type=Path, required=True)
    for name in ("eye", "window", "boat"):
        parser.add_argument("--" + name, nargs=2, type=int, metavar=("FRAME", "LEVEL"), default=(0, 100))
    parser.add_argument("--draft", action="store_true")
    parser.add_argument("--optix", action="store_true")
    parser.add_argument("--samples", type=int, default=32, choices=range(1,513), metavar="1-512")
    picks=parser.add_mutually_exclusive_group()
    picks.add_argument("--frames", nargs="+", type=int, choices=range(LAST+1), metavar="0-143")
    picks.add_argument("--render", action="store_true")
    args=parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if not bpy.app.background or bpy.data.filepath or bpy.data.is_dirty:
        parser.error("Use Blender background mode with --factory-startup.")
    if not any(h.__name__=="private_scene" for h in bpy.app.handlers.save_pre):
        parser.error("Run with src/blender/private-scene.py first to clear folder history.")
    out=args.out.resolve()
    out.mkdir(parents=True,exist_ok=False)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    home=args.ending=="sky"
    studio=bpy.context.scene
    studio.name="Give it the sky" if home else "Stitch the moon back"
    studio.frame_start=0
    studio.frame_end=LAST
    render=studio.render
    render.engine="CYCLES"
    render.resolution_x=1080
    render.resolution_y=1920
    render.resolution_percentage=100
    render.fps=24
    render.fps_base=1
    render.image_settings.file_format="PNG"
    render.image_settings.color_mode="RGB"
    render.filepath="//frames/"
    render.use_motion_blur=True
    render.motion_blur_shutter=.28
    studio.cycles.samples=args.samples
    studio.cycles.use_denoising=True
    studio.cycles.max_bounces=5
    studio.cycles.diffuse_bounces=2
    studio.cycles.glossy_bounces=3
    studio.cycles.transparent_max_bounces=16
    studio.cycles.sample_clamp_indirect=3
    studio.cycles.seed=14
    studio.world=bpy.data.worlds.new("The winter coast")
    studio.world.color=scene.linear("38425b")
    studio.view_settings.view_transform="AgX"
    studio.view_settings.look="AgX - Medium High Contrast"
    moon.S=scene.SCENE=studio
    moon.colors()
    the_eye(studio,home)
    harbor(studio,home)
    cameras=sorted((m.frame,m.camera) for m in studio.timeline_markers if m.camera)
    if [f for f,_ in cameras]!=[0,24,60]:
        raise RuntimeError("Check the three camera cuts.")
    studio.frame_set(0)
    studio.camera=cameras[0][1]
    for area in bpy.context.screen.areas:
        if area.type=="VIEW_3D":
            area.spaces.active.region_3d.view_perspective="CAMERA"
            area.spaces.active.overlay.show_overlays=False
            area.spaces.active.shading.color_type="MATERIAL"
    notes=bpy.data.texts.new("Start here")
    notes.write(studio.name+"\n\nThis is one possible ending of Thread of Hope. Play the original film through F164 first.\n"
                "The three cameras cut on F0, F24 and F60. Look for the light in the eye, then follow the mail boat.\n"
                "The harbor is a second set in the same project. Use the camera view to see the change.\n"
                "Use Space to play. You can move each shot’s sound in the Video Sequencer.\n"
                "The sounds are inside this file. A muted track can be brought back at any time.")
    cues = [args.eye, args.window, args.boat]
    starts = [0, 24, 60]
    frames = [24, 36, 84]
    studio["Sound starts"] = [start + cue[0] for start, cue in zip(starts, cues)]
    studio["Levels (%)"] = [cue[1] for cue in cues]
    moon.pack_tracks(studio, out, studio.name + ".blend", [
        (name, starts[i], frames[i], cues[i], frames[i] * 2000, digest, title)
        for i, (name, digest, title) in enumerate(SOUNDS[args.ending])
    ])
    print("GameBrain Blender version: " + bpy.app.version_string)
    print("SET",studio.name,len(bpy.data.objects),len(bpy.data.materials),len(bpy.data.actions),flush=True)
    if args.optix:
        prefs=bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type="OPTIX"
        prefs.get_devices()
        if not any(device.type=="OPTIX" for device in prefs.devices):
            raise RuntimeError("No OptiX device found. Leave off --optix to use the CPU.")
        for device in prefs.devices:
            device.use=device.type=="OPTIX"
        studio.cycles.device="GPU"
    render.resolution_percentage=40 if args.draft else 100
    render.use_persistent_data=True
    for f in range(LAST+1) if args.render else dict.fromkeys(args.frames or []):
        studio.frame_set(f)
        if studio.camera!=next(cam for start,cam in reversed(cameras) if f>=start):
            raise RuntimeError("Unexpected camera at F%d" % f)
        render.filepath=str(out/("F%03d.png"%f))
        if "FINISHED" not in bpy.ops.render.render(write_still=True):
            raise RuntimeError("Missing frame F%d"%f)


if __name__=="__main__":
    main()
