import { looks, readLook } from './look.mjs';

const pi = Math.PI;
const { sin, cos, exp, abs, sqrt, max, min } = Math;

// The stage, export and Blender import all use this single geometric design.
// Y up. The head can turn independently of the shoulders and jacket.
export function makeCharacter(T, fields, headOnly = false, animateGaze = false) {
  const look = readLook(fields);
  const color = key => looks[key][look[key]][1];
  const dye = color('dye'), skin = color('skin'), hair = color('hair'), trim = color('accent');
  const shade = (hex, s) => new T.Color(hex).multiplyScalar(s);
  const mix = (a, b, t) => new T.Color(a).lerp(new T.Color(b), t);
  const ink = '#231c29', cream = '#ffecd3', metal = '#dda957', rubber = '#26313e';
  const materials = new Map();
  let count = 0;
  function node(name, parent, x = 0, y = 0, z = 0) {
    const pivot = new T.Group();
    pivot.name = name;
    pivot.position.set(x, y, z);
    parent?.add(pivot);
    return pivot;
  }
  const base = node('Portrait');
  const body = node('Shoulders', base);
  const head = node('Head', body, 0, 1.92, 0);
  let parent = head;
  function put(name, geometry, tint, x = 0, y = 0, z = 0, rough = .72, metallic = 0) {
    const value = new T.Color(tint), key = value.getHexString() + '/' + rough + '/' + metallic;
    if (!materials.has(key)) {
      const mat = new T.MeshStandardMaterial({ color: value, roughness: rough, metalness: metallic });
      mat.name = name + '_' + value.getHexString();
      materials.set(key, mat);
    }
    const mesh = new T.Mesh(geometry, materials.get(key));
    mesh.name = name + '_' + ++count;
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function oval(name, c, x, y, z, w, h, d, rough, metallic, steps = 18) {
    return put(name, new T.SphereGeometry(1, steps, max(6, Math.floor(steps * .66))).scale(w, h, d), c, x, y, z, rough, metallic);
  }
  function ring(name, c, x, y, z, radius, thick, metalness = .6) {
    return put(name, new T.TorusGeometry(radius, thick, 7, 32), c, x, y, z, .38, metalness);
  }
  function ribbon(name, c, path, radius, segments = 16, sides = 7) {
    const curve = new T.CatmullRomCurve3(path.map(p => new T.Vector3(...p)));
    const geo = new T.TubeGeometry(curve, segments, radius, sides, false);
    const taper = ['Brow', 'Lip', 'Vermilion', 'Smile', 'Lash', 'Shine', 'Moustache'].includes(name);
    if (taper) {
      const attr = geo.attributes.position, center = new T.Vector3(), v = new T.Vector3();
      for (let i=0; i<=segments; i++) {
        curve.getPointAt(i / segments, center);
        const scale = .04 + .96 * sin(pi * i / segments) ** .49;
        for (let j=0; j<=sides; j++) {
          const index = i * (sides+1) + j;
          v.fromBufferAttribute(attr,index).sub(center).multiplyScalar(scale).add(center);
          attr.setXYZ(index, v.x, v.y, v.z);
        }
      }
      geo.computeVertexNormals();
    }
    return put(name, geo, c);
  }
  function surface(name, c, rows, steps, vertex) {
    const pos = [], indices = [];
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < steps; j++) {
        pos.push(...vertex(i, j * 2 * pi / steps));
        if (i + 1 === rows) continue;
        const a = i * steps + j, b = i * steps + (j + 1) % steps;
        indices.push(a, b, b + steps, a, b + steps, a + steps);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return put(name, geo, c);
  }
  function loft(name, c, rings, steps = 40, offset) {
    return surface(name, c, rings.length, steps, (i, t) => {
      const [y, w, d, z = 0] = rings[i];
      return [w * sin(t), y + (offset?.(i, t) ?? 0), d * cos(t) + z];
    });
  }
  const wide = look.face === 'wide';
  const jaw = [
    [-.53, .012, .012, .32], [-.50, .19, .18, .27], [-.44, .32, .31, .205],
    [-.31, .48, .425, .128], [-.145, .592, .525, .045], [.045, .662, .605, .012],
    [.235, .673, .622, -.002], [.44, .668, .648, -.02], [.66, .65, .627, -.06],
    [.83, .59, .57, -.063], [1, .47, .47, -.06], [1.105, .29, .30, -.07], [1.18, .01, .01, -.075]
  ].map(([y, w, d, z]) => {
    const lower = max(0, 1 - ((y + .38) / .465) ** 2);
    const side = wide ? .158 * lower : look.face === 'heart' ? -.086 * lower : look.face === 'long' ? -.061 : 0;
    return [y, w + min(w,1)*side, d, z];
  });
  const bump = (x, y, x0, y0, w, h) => exp(-(((abs(x) - x0) / w) ** 2 + ((y - y0) / h) ** 2));
  function depth(x, y) {
    return .035 * bump(x, y, .33, -.012, .19, .17) - .055 * bump(x, y, .285, .26, .18, .135) +
      .059 * bump(x, y, 0, -.18, .27, .11) + .045 * bump(x, y, 0, .214, .095, .33);
  }
  function profile(y) {
    const next = jaw.findIndex(item => item[0] >= y);
    const i = next < 0 ? jaw.length - 1 : max(1, next);
    const a = jaw[i - 1], b = jaw[i], f = (y - a[0]) / (b[0] - a[0]);
    return a.map((v, j) => v + (b[j] - v) * f);
  }
  function face(x, y) {
    const [, w, d, z] = profile(y);
    return z + d * sqrt(max(0, 1 - (x / w) ** 2)) + depth(x, y);
  }
  const faceMesh = surface('Face', skin, 66, 80, (i, t) => {
    const y = -.53 + 1.71 * i / 65;
    const [, w, d, z] = profile(y);
    const x = w * sin(t);
    return [x, y, z + d * cos(t) + (cos(t) > 0 ? depth(x, y) : 0)];
  });
  const lipColor = mix(skin, '#a02a39', .69);
  const shadow = mix(skin, '#8f3f36', .52);
  const blushTone = mix(skin, '#c82c1e', look.makeup === 'wind' ? .51 : .28);
  const colors = [], points = faceMesh.geometry.attributes.position;
  for (let i=0; i<points.count; i++) {
    const x = points.getX(i), y = points.getY(i);
    const tint = points.getZ(i) > 0 ? bump(x, y, .385, .016, .17, .093) : 0;
    const amount = look.makeup === 'clean' ? .15 : 1;
    const value = mix(skin, blushTone, tint*amount).multiplyScalar(.79 + .21*min(1, (y+.53)*2.6));
    colors.push(...value.toArray());
  }
  faceMesh.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const mat = faceMesh.material.clone();
  mat.color.set('#ffffff');
  mat.vertexColors = true;
  mat.name = 'Blush';
  faceMesh.material = mat;
  const nose = loft('Nose', mix(skin, '#c46149', .15), [[-.083,.013,.012,.67],[-.063,.090,.063,.676],
    [-.023,.106,.076,.681],[.022,.098,.093,.68],[.078,.071,.071,.643],[.26,.042,.045,.61],[.35,.015,.03,.568]], 28);
  nose.rotation.x = -.022;
  nose.scale.y = .9;
  const smile = { alert: .013, soft: .054, frown: -.025 }[look.expression];
  const lips = (extra, curvature) => [-1,-.68,-.29,0,.29,.68,1].map(t => {
    const x = t * .207, y = -.214 + t * t * smile + extra * (1 - t * t) + curvature * sin(pi * abs(t));
    return [x, y, face(x, y) + .014];
  });
  const lipFrame = node('LipFrame', head);
  parent = lipFrame;
  const upperLip = ribbon('Lip', lipColor, lips(.014, .013), .019);
  const lower = node('LowerLip', lipFrame);
  parent = lower;
  const lowerLip = ribbon('Vermilion', mix(lipColor, '#ff966f', .28), lips(-.024, -.003), .021);
  const opening = node('Mouth', lipFrame, 0, -.214, face(0, -.214) + .019);
  parent = opening;
  const inside = oval('Aperture', '#401b26', 0, -.044, -.004, .188, .055, .018);
  const surfacePoints = inside.geometry.attributes.position;
  for (let i=0; i<surfacePoints.count; i++) {
    const x = surfacePoints.getX(i);
    surfacePoints.setZ(i, surfacePoints.getZ(i) - .036*(x/.162)**2);
    surfacePoints.setY(i, surfacePoints.getY(i) + smile*(x/.205)**2);
  }
  // Preserve the smooth sphere pole normals after this shallow bend.
  oval('Tongue', '#921f34', 0,-.067,.008,.073,.022,.009);
  oval('Teeth', '#f8dbc2', 0,-.015,.009,.103,.017,.006);
  opening.scale.y = .02;
  parent = lipFrame;
  const mouthLine = ribbon('Smile', '#592631', lips(.001, .002).map(([x, y, z]) => [x, y, z + .012]), .012);
  parent = head;
  const dark = shade(hair, .42);
  if (look.beard !== 'smooth') {
    for (const s of [-1,1]) {
      const path = [.003, .112, .211, .268].map((x,i) => {
        const y = -.119 - i*i*.013;
        return [x*s, y, face(x, y) + .022];
      });
      ribbon('Moustache', hair, path, .059, 15, 9);
    }
  }
  if (look.beard === 'full') {
    surface('Beard', hair, 20, 54, (i,t) => {
      const bottom = -.652;
      const top = -.311 + .417*(1-max(0,cos(t))**4.1);
      const y = bottom + (top - bottom)*i/19;
      const radius = min(1,sqrt(max(0,(y-bottom)/.245)));
      const [, w, d, z] = profile(max(-.44, y));
      const x = radius*(w+.051)*sin(t);
      return [x, y, z + radius*(d+.067)*cos(t) + (cos(t)>0?depth(x,y):0)];
    });
  }
  const lids = node('Eyes', head);
  const gaze=[], brows=[];
  const brow = { alert: -.012, soft: -.052, frown: .092 }[look.expression];
  for (const s of [-1, 1]) {
    oval('Ear', skin, .65 * s, .065, -.002, .117, .19, .092).rotation.z = -s * .26;
    oval('InnerEar', shadow, .671 * s, .075, .065, .061, .112, .031);
    oval('Nostril', shade(shadow,.43), s * .065, -.047, .723, .018, .008, .007);
    const angle = s * .375;
    const x = s * .267;
    const eye = node('Eye' + (s < 0 ? 'Left' : 'Right'), lids, x, .211, .51);
    eye.rotation.y = angle;
    parent = eye;
    oval('White', '#fff3de', 0, 0, 0, .168, .113, .079, .38, 0, 28);
    if(animateGaze){
      parent=node(s>0?'Gaze_L':'Gaze_R',eye);
      gaze.push(parent);
    }
    oval('IrisRim', ink, -.024 * s, 0, .065, .088, .102, .023, .42);
    oval('Iris', color('eyes'), -.024 * s, -.003, .071, .078, .095, .021, .37);
    oval('Pupil', '#1c1926', -.024 * s, .009, .086, .052, .073, .012, .19);
    oval('Catchlight', '#fffdf4', -.037 - .024*s, .052, .097, .026, .024, .009, .12);
    oval('Glint', '#ffedbd', .028 - .024*s, -.04, .097, .009, .009, .005);
    parent=eye;
    ribbon('Lash', ink, [[-.151*s,.02,.021],[-.09*s,.09,.036],[.012*s,.11,.038],
      [.11*s,.087,.036],[.172*s,.045,.012],[.217*s,.085,-.017]], look.makeup === 'line' ? .024 : .016);
    parent = head;
    // Both sides use the actor's resting expression as the zero pose.
    const eyebrow=ribbon('Brow', dark, [0,.36,.62,1].map(f => {
      const bx = (.116 + .317 * f) * s, by = .385 + sin(f * .9 * pi) * .052 + (f - .5) * brow;
      return [bx, by, face(bx, by) + .018];
    }), .037);
    brows.push(eyebrow);
    if (look.makeup === 'salt') {
      for (const [fx, fy, r] of [[.26,.048,.009],[.316,.021,.012],[.356,.063,.012],[.386,.006,.009],
        [.423,.045,.01],[.208,.005,.007],[.165,.046,.007]]) {
        oval('Freckle', shade(skin,.47), s * fx, fy, face(fx, fy) + .001, r, r, r, .8, 0, 8);
      }
    }
    if (look.detail === 'brass') ring('Hoop', metal, .681*s, -.143, .076, .091, .014);
  }
  const highlight = mix(hair, '#eca16d', .063);
  const bob = look.cut === 'bob', cropped = look.cut === 'crop';
  const hairBase = bob ? -.52 : cropped ? -.055 : -.272;
  surface('Hair', hair, 38, 64, (i, t) => {
    const inner = i < 18;
    const fraction = inner ? (17 - i) / 17 : (i - 18) / 19;
    const front = max(0, min(1, (cos(t) - .18) * 2.35));
    const y0 = hairBase + front * (.685 - hairBase) + .034 * sin(7*t);
    const y = y0 + (1.23 - y0) * fraction;
    const radius = sqrt(max(.0005, 1 - (max(0, y - .49) / .74) ** 2)) * (inner ? .91 : 1) * (1 + .016*sin(15*t));
    return [sin(t)*radius*(bob ? .77 : .712), y + (inner ? .03*(1-fraction) : 0), cos(t)*radius*.745 - .067];
  });
  if (look.cut === 'curl') {
    for (let i = -7; i <= 8; i++) {
      const t = i * pi / 8;
      const y = .17 + max(0, cos(t))*.534 + .034*sin(t*5);
      oval('Curl', i % 3 ? hair : highlight, .59*sin(t), y + (look.hat === 'visor' ? .055 : .028), .535*cos(t)-.041, .193, .17+cos(t)*.032, .172);
    }
  } else if (!cropped) {
    for (const [x,y,z,tilt,size] of [[-.307,.697,.531,-.968,.407],[.116,.808,.522,-.802,.287],
      [.422,.698,.374,.659,.334],[-.559,.464,.278,-.308,.324],[.56,.482,.265,.388,.317]]) {
      const lock = oval('Fringe', hair, x,y,z,.14,size,.127,.64,0,24);
      lock.rotation.z = tilt;
    }
    ribbon('Shine', highlight, [[-.58,.481,.447],[-.451,.551,.633],[-.233,.66,.672],[-.06,.845,.636]], .019);
    ribbon('Shine', highlight, [[.28,.856,.565],[.39,.712,.597],[.523,.56,.477]], .014);
  }
  if (look.cut === 'braid') {
    for (let i=0; i<9; i++) {
      const f = i/8, x = -.553 - .187*sin(pi*f) + (i%2 ? .052 : -.052);
      const lock = oval('Braid', i%2 ? hair : highlight, x, -.154-i*.145, -.04+.752*sin(f*1.54),
        .18-.052*f,.225-.068*f,.172-.058*f);
      lock.rotation.z = i%2 ? -.58 : .47;
      lock.rotation.x = -.52;
    }
    oval('Tie', metal, -.522,-1.401,.705,.102,.074,.121,.42,.38);
    oval('Tassel', hair, -.49,-1.542,.721,.121,.153,.088).rotation.z = .32;
  }
  if (look.hat === 'watch') {
    const wool = shade(trim,.9);
    const cap = node('Beanie', head, 0, .837, -.072);
    cap.rotation.set(-.111, 0, -.083);
    parent = cap;
    loft('Crown', wool, [[-.05,.765,.76],[.121,.785,.798],[.312,.666,.685],[.492,.435,.465],[.566,.222,.254],[.59,.001,.001]]);
    loft('Band', trim, [[-.204,.733,.744],[-.198,.779,.781],[-.156,.80,.793],[.059,.80,.788],
      [.116,.785,.778],[.122,.707,.724]], 64);
    for (let i=0;i<56;i++) {
      const t=i*pi/28;
      ribbon('Rib', shade(trim,1.09), [[.779*sin(t),-.177,.777*cos(t)],[.794*sin(t),-.049,.787*cos(t)],
        [.784*sin(t),.081,.772*cos(t)]],.013,5,5);
    }
    const pin = node('Enamel', cap,.367,-.028,.715);
    pin.rotation.y = .42;
    parent = pin;
    oval('Pin', rubber, 0,0,0,.119,.114,.028);
    ring('Trim', metal,0,0,.015,.099,.012);
    ribbon('North', cream,[[-.054,-.045,.031],[0,.064,.031],[.054,-.045,.031],[0,-.011,.033],[-.054,-.045,.031]],.011,12);
  } else if (look.hat === 'visor') {
    loft('Cap', dye, [[.607,.691,.69,-.065],[.63,.755,.773,-.055],[.83,.805,.802],
      [1.032,.859,.817],[1.156,.685,.739],[1.268,.299,.362],[1.28,.004,.004]]);
    oval('Visor', rubber,0,.622,.523,.765,.055,.483).rotation.x = .117;
    ribbon('Band', metal,[-1,-.7,-.4,0,.4,.7,1].map(t=>[.79*sin(t),.711,.79*cos(t)-.019]),.02);
    ring('Badge', metal,0,.897,.81,.102,.019);
  }
  parent = head;
  if (look.detail === 'headphones') {
    const radius = look.hat === 'none' ? 1.128 : look.hat === 'watch' ? 1.324 : 1.219;
    ribbon('Radio band', rubber, Array.from({length:13},(_,i)=>{
      const t=i*pi/12;
      return [(.865 + .029*sin(t))*cos(t), .175+radius*(1-abs(cos(t))**3.3)**.49, -.075-.05*sin(t)];
    }), .052,36);
    for (const s of [-1,1]) {
      oval('Pad', ink,.76*s,.166,-.014,.127,.289,.225);
      oval('Headphones', rubber,.85*s,.168,-.022,.113,.257,.206);
      ring('Tuning', metal,.942*s,.168,-.022,.136,.015).rotation.y = pi*.5;
      oval('Dial', trim,.968*s,.169,-.022,.014,.068,.069);
    }
    ribbon('Mic', rubber, [[.913,.106,.06],[.841,-.037,.451],[.639,-.188,.754],[.438,-.226,.806]],.024);
    oval('Microphone', '#2d2c35',.428,-.221,.806,.124,.068,.08).rotation.z = -.044;
  }
  if (look.face === 'long') head.scale.set(.955,1.039,1);
  if (look.face === 'wide') head.scale.set(1.05,.978,1);
  // Lazily add shape keys only for full-body performances with facial
  // animation. Keep each vertex on the curved facial surface. Speech can
  // still narrow the whole mouth and open the jaw on its own clock.
  function expressionKeys() {
    const lips=[upperLip,lowerLip,mouthLine,inside];
    function shapes(mesh,targets) {
      const geo=mesh.geometry;
      if(geo.morphAttributes.position)return;
      const basis=geo.attributes.position;
      const offsets=[];
      for(const [name,shift] of Object.entries(targets)){
        const delta=basis.clone();
        delta.name=name;
        for(let i=0;i<basis.count;i++){
          const x=basis.getX(i),y=basis.getY(i)+mesh.position.y+(mesh===inside?opening.position.y:0);
          const next=y+shift(x);
          delta.setXYZ(i,0,next-y,face(x,next)-face(x,y));
        }
        offsets.push(delta);
      }
      geo.morphTargetsRelative=true;
      geo.morphAttributes.position=offsets;
      geo.boundingBox=geo.boundingSphere=null;
      mesh.updateMorphTargets();
      mesh.material.needsUpdate=true;
    }
    for(const mesh of lips){
      const corner=target=>x=>(target-smile)*min(1,(x/.207)**2);
      shapes(mesh,{Smile:corner(.096),Frown:corner(-.057)});
    }
    for(const mesh of brows){
      const slope=target=>x=>(target-brow)*max(-.5,min(.5,(abs(x)-.116)/.317-.5));
      shapes(mesh,{Furrow:slope(.118),Worry:slope(-.114),Raise:()=>.077,Lower:()=>-.023});
    }
    return {lips,brows};
  }
  if (headOnly) return { head, lids, opening, lower, lipFrame, gaze, expressionKeys };
  parent = body;
  loft('Neck', skin, [[.843,.348,.343],[1.08,.302,.286],[1.546,.285,.282],[1.735,.323,.303]]);
  const slicker = look.wardrobe === 'slicker';
  const bridge = look.wardrobe === 'bridge';
  const knit = shade(rubber, 1.13);
  loft('Plinth', rubber, [[-.086, .001, .001],[-.086,1.178,.588],[-.041,1.203,.61],
    [.044,1.21,.607],[.072,1.181,.55],[.073,.001,.001]],64);
  const jacket = [[.013,.963,.46],[.028,1.045,.513],[.121,1.071,.538],[.327,1.104,.575],
    [.635,1.047,.538],[.846,.978,.486],[.934,.803,.448],[1.073,.508,.38],[1.1,.324,.306]];
  loft('Jacket', dye, jacket, 58);
  loft('Sweater', knit, [[.81,.463,.501],[.992,.438,.476],[1.194,.369,.384],[1.243,.344,.366],[1.251,.307,.312]],36);
  for (let i = -9;i <= 9;i++) {
    const t = i*.168;
    ribbon('Knit', shade(knit, 1.4), [[.416*sin(t),1.012,.469*cos(t)],[.389*sin(t),1.128,.409*cos(t)],
      [.355*sin(t),1.228,.372*cos(t)]],.012,4,4);
  }
  loft('Collar', slicker ? dye : bridge ? shade(dye,.72) : cream,
    [[.86,.435,.41],[.939,.578,.534],[1.03,.66,.619],[1.245,.693,.671],
      [1.32,.661,.649],[1.324,.616,.619],[1.28,.58,.583],[.988,.387,.382]],56,
    (i,t)=> (i>1 && i<7 ? -.312*max(0,cos(t))**4 : 0));
  const cord = bridge ? metal : slicker ? cream : ink;
  for (const s of [-1,1]) {
    const arm=oval('Sleeve', dye,s*.896,.407,-.006,.325,.434,.43,.8,0,24);
    arm.rotation.z = .163*s;
    if (bridge) {
      const shoulder=oval('Epaulette', shade(dye,.59), .779*s,.927,0,.292,.061,.271);
      shoulder.rotation.z=-s*.326;
      oval('Button',metal,.842*s,.982,.025,.047,.045,.055,.29,.64);
    } else {
      ribbon('Seam', shade(dye,.70), [[.667*s,.976,.19],[.758*s,.849,.297],[.736*s,.652,.393],[.684*s,.433,.464],
        [.681*s,.191,.418],[.679*s,.043,.399]],.016);
      ribbon('Stripe', cord, [[1.135*s,.657,-.103],[1.126*s,.639,.19],[1.04*s,.622,.345],[.842*s,.643,.384],
        [.745*s,.651,.367]], .047);
    }
    if (bridge) ribbon('Lapel',metal,[[.574*s,1.234,.372],[.48*s,1.108,.501],[.315*s,.947,.581],
      [.115*s,.761,.539]],.013);
    if (slicker) {
      ribbon('Drawcord', ink, [[.299*s,.998,.621],[.301*s,.797,.615],[.277*s,.593,.59],[.291*s,.446,.592]],.014);
      oval('Toggle', rubber,.289*s,.462,.595,.036,.073,.034);
      ring('Eyelet',metal,.299*s,.998,.625,.037,.009);
    }
  }
  const zip = x => [[x,.027,.523],[x,.225,.571],[x,.351,.59],[x,.641,.557],[x,.764,.543],[x,.892,.462]];
  if (!bridge) {
    ribbon('Zipper', rubber, zip(0),.042);
    ribbon('Zipper teeth', metal,zip(0).map(([x,y,z])=>[x,y,z+.035]),.013);
    ring('Pull', metal, .002,.675,.611,.047,.012);
  } else {
    for (const s of [-1,1]) for (const y of [.24,.481,.697]) {
      oval('Button',metal,s*.208,y,.559-(y>.65?.054:0),.048,.048,.026,.32,.56);
    }
  }
  const patch = node('Patch',body,.532,.503,.499);
  patch.rotation.y=.315;
  parent = patch;
  oval('Backing',rubber,0,0,0,.123,.123,.024);
  ring('Edge',cream,0,0,.007,.115,.009);
  oval('Sun',trim,.012,.023,.026,.058,.058,.008);
  for(const y of [-.031,-.064]) {
    ribbon('Wave',cream,[[-.066,y,.029],[-.027,y+.011,.031],[.022,y-.007,.031],[.066,y,.029]],.007,12,5);
  }
  return { base, head, body, lids, opening, lower, lipFrame };
}
// One four-second listening gesture. All stage motion is exported as node
// tracks so game engines and Blender can play it without a Studio runtime.
export const acting = {
  listen: ['Listen', [0, -.115, -.19, -.195, -.14, .015, .036, 0], [0, -.02, -.05, -.035, .028, .032, .006, 0]],
  agree: ['Nod', [0, -.017, -.03, -.02, .032, .04, .021, 0], [0, -.044, .189, -.045, .175, -.016, .008, 0]],
  search: ['Look around', [0, -.09, -.252, -.195, .014, .261, .227, 0], [0, -.049, -.044, -.021, -.087, -.055, -.026, 0]]
};

// The GLB timing tracks and the in-game voice use the same mouth rig.
export const mouth = {
  // Round the lips forward as they narrow so the corners stay on the face.
  frame: width => [width, 1, 1 + .13 * (1 - width)],
  opening: v => [1 - .078*v, .02 + .98*v, 1],
  position: v => [0, -.073*v, -.009*v],
  lower: v => [1 - .195*v, 1, 1]
};

export function performance(T, rig, pose, voice) {
  if (!Object.hasOwn(acting, pose)) throw new Error('Choose an available performance.');
  const [name, turns, nods] = acting[pose];
  const times = [0, .53, .89, 1.28, 1.7, 2.43, 3.11, 4];
  const rotation = turns.flatMap((yaw, i) => new T.Quaternion().setFromEuler(
    new T.Euler(nods[i], yaw, yaw * .18, 'YXZ')).toArray());
  const tracks = [
    new T.QuaternionKeyframeTrack(rig.head.name + '.quaternion', times, rotation),
    new T.VectorKeyframeTrack(rig.body.name + '.position', [0,1.2,2,3.27,4],
      [0,0,0, 0,.024,0, 0,.019,0, 0,-.003,0, 0,0,0])
  ];
  for (const eye of rig.lids.children) {
    const blink = [1, 1, .042, 1, 1, .042, 1, 1];
    tracks.push(new T.VectorKeyframeTrack(eye.name + '.scale', [0,.61,.68,.774,2.71,2.764,2.844,4],
      blink.flatMap(y => [1,y,1])));
  }
  if (voice) {
    const level = Array.isArray(voice) ? voice : voice.opening;
    const valid = (values, low, high) => Array.isArray(values) && values.length === 96 &&
      values.every(v => Number.isInteger(v) && v >= low && v <= high);
    if (!valid(level, 0, 100) || (!Array.isArray(voice) && !valid(voice.width, 60, 115))) {
      throw new Error('Use the saved voice timing for this performance.');
    }
    const frames = [...level, level[0]].map(value => value / 100);
    const ticks = frames.map((_, i) => i / 24);
    tracks.push(new T.VectorKeyframeTrack(rig.opening.name + '.scale', ticks,
      frames.flatMap(mouth.opening)));
    tracks.push(new T.VectorKeyframeTrack(rig.lower.name + '.position', ticks,
      frames.flatMap(mouth.position)));
    tracks.push(new T.VectorKeyframeTrack(rig.lower.name + '.scale', ticks,
      frames.flatMap(mouth.lower)));
    if (voice.width) {
      const width = [...voice.width, voice.width[0]];
      tracks.push(new T.VectorKeyframeTrack(rig.lipFrame.name + '.scale', ticks, width.flatMap(x => mouth.frame(x / 100))));
    }
  }
  return new T.AnimationClip(name, 4, tracks);
}
