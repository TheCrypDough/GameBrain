import * as T from './vendor/three.module.js';
import { makeCharacter } from './model.mjs';
import { defaultLook } from './look.mjs';
import { locationSet } from './set.mjs';
import { rainHood } from './oilskin.mjs';
import { age, fps, motion, panelCamera } from './gust-motion.mjs';

const { sin, cos, min, exp } = Math;
const pulse = (x,c,w) => exp(-(((x-c)/w)**2));

const harbor = `
  varying vec2 point;
  uniform vec3 top,line,low;
  uniform float time;
  float grain(vec2 p) {
    vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  float rippleNoise(vec2 p) {
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),
      mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
  }
  void main() {
    float x=point.x, y=point.y;
    vec3 col;
    if(y<0.){
      // The ripples crowd together toward the horizon. Light from the
      // lighthouse breaks across the crests and falls away between them.
      float z=-y+.24;
      float swell=sin(5.*x/z+time*.66+2.*sin(.72*x+time)+y*7.);
      vec2 p=vec2(x*3.5/z, 97./z+time*3.+swell*.47);
      float ripple=.65*rippleNoise(p+vec2(time*.48,0.))+.35*rippleNoise(p*2.3+vec2(-time*.7,time*.9));
      float sharp=smoothstep(.63,.88,ripple);
      float flare=exp(-abs(x+2.05)*2./(.53+z*.59));
      float far=smoothstep(0.,1.9,z);
      col=mix(vec3(.055,.142,.206),vec3(.005,.021,.053),far)*(.43+1.31*ripple);
      col+=vec3(.026,.093,.122)*max(0.,swell+.36)*ripple;
      col+=mix(vec3(.11,.18,.22),vec3(1.,.49,.28),flare)*sharp*(1.+flare*2.);
      col+=vec3(.64,.44,.33)*flare*ripple*.28;
    }else{
      vec2 p=vec2(x*.32+time*.04,y*1.9+.23*sin(x*.64));
      float clouds=.53*rippleNoise(p)+.30*rippleNoise(2.6*p)+.17*rippleNoise(5.1*p);
      col=mix(line*.78,top*.68,smoothstep(-.11,3.6,y));
      col*=mix(1.17,.53,smoothstep(.38,.72,clouds)*smoothstep(0.,1.5,y));
      float ridge=.39+.18*sin(x*1.24)+.065*sin(x*3.5)+.045*cos(10.*x);
      col=mix(low*1.19,col,smoothstep(ridge-.04,ridge+.05,y));
      ridge=.26+.087*sin(x*2.73)+.047*sin(x*3.5)+.019*cos(14.*x);
      col=mix(low*.51,col,smoothstep(ridge-.02,ridge+.02,y));
      col+=line*.21*exp(-.28*length(vec2(x+2.18,3.*(y-.56))));
    }
    gl_FragColor=vec4(col,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// An original blocking exercise. Wardrobe and props are stage copies.
export const rehearsalLook = {
  ...defaultLook, hair:'ink', skin:'ochre', eyes:'pine', makeup:'wind', expression:'soft', accent:'oyster',
  cut:'crop', detail:'none', hat:'none', wardrobe:'slicker', dye:'marigold'
};

// The close study uses a portrait bust. Put the bridge console between
// the camera and the bust mount when the artist pulls back far enough.
function bridgeConsole() {
  const desk=new T.Group();
  const wood=new T.MeshStandardMaterial({color:'#6c3f2b',metalness:.07,roughness:.43});
  const enamel=new T.MeshStandardMaterial({color:'#12343d',metalness:.34,roughness:.55});
  const brass=new T.MeshStandardMaterial({color:'#dba568',metalness:.6,roughness:.33});
  const inset=new T.MeshStandardMaterial({color:'#07181e',roughness:.39});
  const box=new T.BoxGeometry();
  const shaft=new T.CylinderGeometry(1,1,1,16);
  function block(material,x,y,z,w,h,d) {
    const mesh=new T.Mesh(box,material);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    desk.add(mesh);
  }
  function rail(material,x,y,z,w,r) {
    const mesh=new T.Mesh(shaft,material);
    mesh.position.set(x,y,z);
    mesh.rotation.z=Math.PI/2;
    mesh.scale.set(r,w,r);
    desk.add(mesh);
  }
  block(enamel,0,-.56,1.27,36,1.86,.78);
  block(wood,0,.368,1.28,36,.10,.82);
  rail(wood,0,.388,1.69,36,.067);
  rail(brass,0,.287,1.676,36,.013);
  for (let i=-3;i<=3;i++) {
    const x=i*2.22;
    block(inset,x,-.088,1.67,2.13,.56,.03);
    block(enamel,x,-.09,1.69,2.045,.49,.025);
    for(const side of [-1,1]) {
      rail(brass,x+side*1.06,.388,1.69,.05,.072);
      block(brass,x+side*.966,.108,1.708,.035,.035,.016);
    }
  }
  return desk;
}

export function deck(canvas, look=rehearsalLook) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:false});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.11;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(22,1,.1,70);
  const setting=locationSet(scene,'night',harbor);
  const actor=makeCharacter(T,look);
  const hood=rainHood(actor.head);
  const eyes=[];
  actor.lids.traverse(node=>{
    if(node.isMesh && /^(Iris|Pupil|Glint|Catchlight)/u.test(node.name)) eyes.push([node,node.position.x]);
  });
  scene.add(actor.base,new T.HemisphereLight('#e0f2ff','#826379',.91));
  function beam(color,power,x,y,z) {
    const lamp=new T.DirectionalLight(color,power);
    lamp.position.set(x,y,z);
    scene.add(lamp);
    return lamp;
  }
  const key=beam('#ffdeb4',2.54,-2.9,3.5,4);
  beam('#91dff7',4.8,3.45,1.34,-2.88);
  beam('#ff9b40',4.7,-3,1,-3.4);
  beam('#99cef9',.41,2,-1,3.5);
  // A second rain plane crosses the field between the lens and the coat.
  const sheet=new T.BufferGeometry();
  const rain=new T.BufferAttribute(new Float32Array(6*78),3);
  sheet.setAttribute('position',rain);
  const drops=new T.LineSegments(sheet,new T.LineBasicMaterial({color:'#cbf0ff',transparent:true,opacity:.124,depthWrite:false}));
  drops.frustumCulled=false;
  scene.add(drops);
  let lastWidth=0,lastHeight=0,consolePanel;
  function draw(frame,trigger,secured,shot) {
    const elapsed=age(frame,trigger);
    const t=frame/fps;
    const direction=motion(elapsed);
    const {neck,dip,tilt,chest,gaze,lid,gust}=direction;
    const scale=min(2,window.devicePixelRatio||1,1920/Math.max(canvas.clientWidth,1));
    const width=Math.max(1,Math.round(canvas.clientWidth*scale)),height=Math.max(1,Math.round(canvas.clientHeight*scale));
    if(lastWidth!==width || lastHeight!==height) {
      renderer.setSize(width,height,false);
      camera.aspect=width/height;
      lastWidth=width;
      lastHeight=height;
    }
    const framing=min(1,Math.max(0,(camera.aspect-.84)/.86));
    actor.base.position.x=.53*framing;
    if (shot && !consolePanel) {
      consolePanel=bridgeConsole();
      scene.add(consolePanel);
    }
    if (consolePanel) consolePanel.visible=Boolean(shot);
    if (shot) {
      const lens=panelCamera(shot,frame,trigger,camera.aspect,actor.base.position.x);
      camera.position.set(lens.x,lens.y,lens.z);
      camera.lookAt(lens.aimX,lens.aimY,lens.aimZ);
    } else {
      camera.position.set(.48*framing,1.98,8.7-.52*framing-.19*min(1,t/6));
      camera.lookAt(0,1.945,.24);
    }
    camera.updateProjectionMatrix();
    actor.body.position.y=.009*sin(t*2.9)+.013*cos(t*1.87);
    actor.body.rotation.set(.025,chest,.014*sin(2.34*t),'YXZ');
    actor.head.rotation.set(dip+.006*sin(2.69*t),neck,tilt,'YXZ');
    for (const eye of actor.lids.children) eye.scale.y=min(lid,1-.93*pulse(t%4,1.31,.049));
    for (const [mesh,x] of eyes) mesh.position.x=x+gaze;
    hood(elapsed,secured);
    key.intensity=2.47+.16*sin(1.99*t);
    setting(t);
    for(let i=0;i<rain.count/2;i++) {
      const f=(i*.43703+t*(.81+.155*(i%6)))%1;
      const x=3.76*sin(i*7.467)-f*1.21-gust*.18, y=4.46-f*5.1, z=1.27+(i%5)*.271;
      rain.setXYZ(2*i,x,y,z);
      rain.setXYZ(2*i+1,x-.03-gust*.044,y-.116-.012*(i%4),z);
    }
    rain.needsUpdate=true;
    renderer.render(scene,camera);
  }
  function dispose(){
    const materials=new Set();
    scene.traverse(object=>{
      object.geometry?.dispose();
      if (object.material) materials.add(object.material);
    });
    for(const material of materials){material.map?.dispose();material.dispose();}
    renderer.dispose();
  }
  return {draw,dispose};
}
