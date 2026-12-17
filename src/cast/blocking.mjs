import { makeCharacter } from './model.mjs';
import { defaultLook } from './look.mjs';
import { rainHood } from './oilskin.mjs';
import { age, fps, motion, panelCamera } from './gust-motion.mjs';

const { sin, cos, min, exp } = Math;
const pulse = (x,c,w) => exp(-(((x-c)/w)**2));

// An original blocking exercise. Wardrobe and props are stage copies.
export const rehearsalLook = {
  ...defaultLook, hair:'ink', skin:'ochre', eyes:'pine', makeup:'wind', expression:'soft', accent:'oyster',
  cut:'crop', detail:'none', hat:'none', wardrobe:'slicker', dye:'marigold'
};

// The close study uses a portrait bust. Put the bridge console between
// the camera and the bust mount when the artist pulls back far enough.
export function bridgeConsole(T) {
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

export const span = aspect => min(1,Math.max(0,(aspect-.84)/.86));

export function aim(camera,shot,actor,frame,trigger) {
  const lens=panelCamera(shot,frame,trigger,camera.aspect,actor.base.position.x);
  camera.position.set(lens.x,lens.y,lens.z);
  camera.lookAt(lens.aimX,lens.aimY,lens.aimZ);
}

export function stageActor(T,look=rehearsalLook) {
  const actor=makeCharacter(T,look);
  const coat=rainHood(T,actor.head);
  const eyes=[];
  actor.lids.traverse(node=>{
    if(node.isMesh && /^(Iris|Pupil|Glint|Catchlight)/u.test(node.name)) eyes.push([node,node.position.x]);
  });

  function pose(aspect,frame,trigger) {
    const elapsed=age(frame,trigger);
    const t=frame/fps;
    const {neck,dip,tilt,chest,gaze,lid,gust}=motion(elapsed);
    actor.base.position.x=.53*span(aspect);
    actor.body.position.y=.009*sin(t*2.9)+.013*cos(t*1.87);
    actor.body.rotation.set(.025,chest,.014*sin(2.34*t),'YXZ');
    actor.head.rotation.set(dip+.006*sin(2.69*t),neck,tilt,'YXZ');
    for (const eye of actor.lids.children) eye.scale.y=min(lid,1-.93*pulse(t%4,1.31,.049));
    for (const [mesh,x] of eyes) mesh.position.x=x+gaze;
    return {gust,t,elapsed};
  }
  return {actor,hood:coat.drape,coat,eyes,pose};
}
