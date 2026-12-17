import * as T from './vendor/three.module.js';
import { makeCharacter, mouth, performance as animate } from './model.mjs';

// The camera is just inside the cabin. Keep the horizon and tower behind
// the actor at the narrowest camera angle, with room for the reply motion.
export function locationSet(scene, setting, skySource) {
  const stage = setting === 'stage';
  const morning = setting === 'daylight';
  const box = new T.BoxGeometry();
  function panel(color, width, height, depth, x, y, z, tilt = 0) {
    const item = new T.Mesh(box, new T.MeshStandardMaterial({ color, roughness:.59, metalness:.24 }));
    item.scale.set(width, height, depth);
    item.position.set(x, y, z);
    item.rotation.z = tilt;
    scene.add(item);
  }
  const sky = new T.Mesh(new T.PlaneGeometry(90,30), new T.ShaderMaterial({
    uniforms: {
      top: { value:new T.Color(morning ? '#62b4cb' : stage ? '#391829' : '#16365e') },
      line: { value:new T.Color(morning ? '#fff4b4' : stage ? '#aa4350' : '#f19a76') },
      low: { value:new T.Color(morning ? '#27768c' : stage ? '#330c24' : '#164767') },
      time: { value:0 }, curtain: { value:stage }
    },
    vertexShader: 'varying vec2 point; void main(){point=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: skySource ?? `
      varying vec2 point;
      uniform vec3 top,line,low;
      uniform float time;
      uniform bool curtain;
      void main() {
        float x=point.x, y=point.y;
        vec3 col;
        if(curtain){
          float fold=cos(6.4*x+.17*sin(y*.42));
          col=mix(top,line*(.36+.20*fold+.10*sin(13.*x)),.25+.63*smoothstep(-6.,7.,y));
        }else if(y<0.){
          float flicker=sin(38.*y+2.*sin(x*2.1+y*5.2+time)+sin(x*5.6-time*1.8));
          float spec=pow(max(0.,flicker),5.)*exp(-.32*abs(x+3.1));
          col=mix(low,top,.35-.32*flicker)+line*(.055+.72*spec)*exp(.48*y);
        }else{
          col=mix(line,top,smoothstep(-.45,3.2,y));
          col+=line*.39*exp(-.23*length(vec2(x+2.7,3.*(y-.65))));
          float ridge=.39+.18*sin(x*1.24)+.065*sin(x*3.5)+.045*cos(10.*x);
          col=mix(low*.70,col,smoothstep(ridge-.04,ridge+.05,y));
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  sky.position.set(0,1.74,-14);
  scene.add(sky);
  const glow = document.createElement('canvas');
  glow.width = glow.height = 96;
  const ctx = glow.getContext('2d');
  const wash = ctx.createRadialGradient(48,48,1,48,48,48);
  for (const [p, a] of [[0,1],[.12,1],[.18,.56],[.43,.14],[1,0]]) wash.addColorStop(p,'rgba(255,255,255,'+a+')');
  ctx.fillStyle = wash;
  ctx.fillRect(0,0,96,96);
  const pin = new T.CanvasTexture(glow);
  function bulb(x, y, z, width, color, strength = .9) {
    const source = new T.Sprite(new T.SpriteMaterial({ color, map:pin, transparent:true, depthWrite:false,
      blending:T.AdditiveBlending, opacity:strength }));
    source.scale.setScalar(width);
    source.position.set(x,y,z);
    scene.add(source);
    return source;
  }
  const band = morning ? '#476064' : stage ? '#3a1f29' : '#0e2434';
  panel(band,42,.18,.29,0,.31,-1.62);
  panel('#b88462',42,.035,.3,0,.4,-1.62);
  panel(band,42,.16,.25,0,3.69,-1.9);
  if (stage) {
    for (const direction of [-1,1]) for (let i=0; i<8; i++) {
      bulb(2.04*direction,.11+i*.55,-3,.56,'#ffd296');
    }
    return t => { sky.material.uniforms.time.value=t; };
  }
  for (const x of [-8,-4.7,-1.66,1.66,4.7,8]) {
    panel(band,.16,5,.18,x,1.82,-1.93,-.093);
    panel('#98614a',.023,5,.2,x+.068,1.82,-1.93,-.093);
  }
  const tower = new T.Mesh(new T.CylinderGeometry(.104,.21,1.5,12),new T.MeshStandardMaterial({ color:'#fde2b3' }));
  tower.position.set(-2.05,2.48,-9.5);
  scene.add(tower);
  panel('#822820',.45,.09,.36,-2.05,3.18,-9.5);
  panel('#401c20',.35,.12,.29,-2.05,3.48,-9.5);
  const beacon = bulb(-2.05,3.32,-9.3,1.32,'#ffdb94');
  for(let i=0;i<31;i++) {
    const x=(i-15)*.44+.16*Math.cos(i*4.2);
    if(Math.abs(x+2.05)<.3) continue;
    bulb(x,1.79+.08*Math.sin(i*7.49),-9.9,.18+.18*(1+Math.sin(i*2.21)), i%4===0?'#f6fdff':'#ffbd71',morning?.28:.84);
  }
  const rain = new Float32Array(2*3*160);
  const streaks = new T.BufferGeometry();
  const points = new T.BufferAttribute(rain,3);
  streaks.setAttribute('position',points);
  const drops = new T.LineSegments(streaks,new T.LineBasicMaterial({ color:'#c7f4ff',transparent:true,opacity:morning?.1:.22 }));
  drops.frustumCulled = false;
  if (!morning) scene.add(drops);
  return time => {
    sky.material.uniforms.time.value=time*.64;
    beacon.material.opacity=.60+.38*Math.cos(time*2.26);
    if(morning)return;
    for(let i=0;i<160;i++) {
      const f=(i*.205314+time*(.81+.077*(i%5)))%1;
      const x=6*Math.sin(i*1.48)-f*1.7, y=5.2-6*f;
      const z=-2.4-(i%8)*.32;
      points.setXYZ(i*2,x,y,z);
      points.setXYZ(i*2+1,x-.035,y-.12,z);
    }
    points.needsUpdate=true;
  };
}

export function performanceView(canvas, button, story, speechLevel) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(1.65,window.devicePixelRatio || 1));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.17;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(22,1,.1,90);
  const advance = locationSet(scene,story.setting);
  const warm = story.setting === 'stage';
  const day = story.setting === 'daylight';
  scene.add(new T.HemisphereLight(day?'#fff3e0':'#dfedff',warm?'#b76257':'#596885',day?1.4:.96));
  for(const [color,power,x,y,z] of [[day?'#fff4d0':'#ffdab6',2.85,-3,4,4],
    [warm?'#fb7ea8':'#f9ac52',4,-3,2,-4],[day?'#dcf4ff':warm?'#ffbb89':'#80d4f9',3.5,3.4,1,-2]]) {
    const source = new T.DirectionalLight(color,power);
    source.position.set(x,y,z);
    scene.add(source);
  }
  let actor, mixer, animation, last, visible = true;
  let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let worldTime = 0;
  let time = 0;
  function draw() {
    if (!actor || !visible || document.hidden) return;
    advance(worldTime);
    // Let the gesture finish once. Only breathing and blinking repeat.
    mixer.setTime(time);
    const [level, width] = paused ? [0, 1] : speechLevel();
    actor.lipFrame.scale.fromArray(mouth.frame(width));
    actor.opening.scale.fromArray(mouth.opening(level));
    actor.lower.position.fromArray(mouth.position(level));
    actor.lower.scale.fromArray(mouth.lower(level));
    renderer.render(scene,camera);
  }
  function tick(now) {
    if (!visible || paused || document.hidden) return;
    animation = requestAnimationFrame(tick);
    const delta = (now-last)*.001;
    if (delta < .037) return;
    time += Math.min(.12,delta);
    worldTime += Math.min(.12,delta);
    last = now;
    draw();
  }
  function update() {
    cancelAnimationFrame(animation);
    last = performance.now();
    button.textContent = paused ? 'Play motion' : 'Pause motion';
    draw();
    tick(last);
  }
  function resize() {
    const { clientWidth:w, clientHeight:h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.position.set(0,1.86,Math.max(9.18,7.28/camera.aspect));
    camera.updateProjectionMatrix();
    draw();
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(canvas);
  resize();
  function clear() {
    if (!actor) return;
    mixer.stopAllAction();
    mixer.uncacheRoot(actor.base);
    scene.remove(actor.base);
    const materials = new Set();
    actor.base.traverse(obj => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      materials.add(obj.material);
    });
    materials.forEach(material => material.dispose());
  }
  button.hidden = false;
  button.addEventListener('click', () => {
    paused = !paused;
    update();
  });
  document.addEventListener('visibilitychange',update);
  window.addEventListener('pagehide',e => {
    if (e.persisted) return;
    cancelAnimationFrame(animation);
    resizeObserver.disconnect();
    clear();
    renderer.dispose();
  });
  return {
    show(route) {
      visible=true;
      const pose = route?.pose ?? story.pose;
      const expression = route?.expression ?? story.look.expression;
      clear();
      actor = makeCharacter(T,{...story.look,expression});
      actor.base.rotation.y = route ? .085 : -.168;
      scene.add(actor.base);
      mixer = new T.AnimationMixer(actor.base);
      const clip = animate(T,actor,pose);
      const gesture = new T.AnimationClip('Gesture', clip.duration, clip.tracks.filter(t => t.name.endsWith('.quaternion')));
      const idle = new T.AnimationClip('Rest', clip.duration, clip.tracks.filter(t => !t.name.endsWith('.quaternion')));
      const action = mixer.clipAction(gesture).setLoop(T.LoopOnce, 1);
      action.clampWhenFinished = true;
      action.play();
      mixer.clipAction(idle).play();
      time = paused ? 1.18 : 0;
      update();
    },
    hide() { visible=false; cancelAnimationFrame(animation); }
  };
}
