import * as T from '../cast/three.module.js';
import {defaultFigure} from '../figure/recipe.mjs';
import {buildActor} from '../figure/mesh.mjs';
import {action} from '../figure/action.mjs';
import {household,mark} from './home.mjs';

function release(root){
  const items=new Set();
  root.traverse(node=>{
    if(node.geometry)items.add(node.geometry);
    if(node.isInstancedMesh)items.add(node);
    for(const material of [node.material].flat())if(material){
      if(material.map)items.add(material.map);
      items.add(material);
    }
  });
  for(const item of items)item.dispose();
}

function setPieces(d){
  const group=new T.Group();
  const shapes={block:new T.BoxGeometry(),drum:new T.CylinderGeometry(.5,.5,1,16),
    ball:new T.SphereGeometry(.5,16,10),peak:new T.ConeGeometry(.5,1,16)};
  const batches=new Map();
  household((_,shape,color,x,z,y,w,depth,h,light=false)=>{
    const key=[shape,color,light].join('/');
    if(!batches.has(key))batches.set(key,{shape,color,light,transforms:[]});
    const matrix=new T.Matrix4().makeScale(w,h,depth);
    matrix.setPosition(x,y,z);
    batches.get(key).transforms.push(matrix);
  },d);
  for(const {shape,color,light,transforms} of batches.values()){
    const material=new T.MeshStandardMaterial({color,roughness:.8,emissive:light?color:0,emissiveIntensity:.55});
    const batch=new T.InstancedMesh(shapes[shape],material,transforms.length);
    transforms.forEach((m,i)=>batch.setMatrixAt(i,m));
    batch.receiveShadow=true;batch.castShadow=!light;
    group.add(batch);
  }
  return group;
}

function person(i){
  const figure=i?{...defaultFigure,body:'line',suit:'knit',fabric:'#26b8b1',trim:'#b9fbd8',pants:'#233968',
    look:{...defaultFigure.look,skin:'walnut',hair:'ink',cut:'braid',face:'heart',detail:'brass'}}:
    {...defaultFigure,suit:'rally',fabric:'#ec4d25',trim:'#ffd480',look:{...defaultFigure.look,hair:'copper'}};
  const rig=buildActor(T,figure),group=new T.Group();
  group.add(rig.base);
  group.traverse(mesh=>{if(mesh.isMesh)mesh.castShadow=mesh.receiveShadow=true;});
  const halo=new T.Mesh(new T.RingGeometry(.393,.48,32),new T.MeshBasicMaterial({color:figure.fabric}));
  halo.rotation.x=-Math.PI/2;halo.position.y=.034;group.add(halo);
  const mixer=new T.AnimationMixer(rig.base),clips={};
  for(const motion of ['still','walk','greet'])clips[motion]=mixer.clipAction(action(T,rig,{...figure,motion,travel:false}));
  let last;
  function pose(motion,time){
    const clip=clips[motion];
    if(last!==clip){last?.stop();clip.reset().play();clip.paused=true;last=clip;}
    clip.time=time%clip.getClip().duration;mixer.update(0);
  }
  return {group,pose,mixer};
}

// Walk via the clear central aisle instead of crossing furniture.
function walk(a,b,t,i){
  if(t>=1||a===b)return [...mark(b,i),false];
  const [x,z]=mark(a,i),[u,v]=mark(b,i),lane=i?.274:-.274;
  const points=[[x,z],[x,lane],[u,lane],[u,v]];
  const lengths=points.slice(1).map(([px,pz],k)=>Math.hypot(px-points[k][0],pz-points[k][1]));
  let left=t*lengths.reduce((a,b)=>a+b,0);
  for(let j=0;j<3;j++){
    const [x0,z0]=points[j],[x1,z1]=points[j+1];
    if(left<lengths[j]){
      const r=left/lengths[j];
      return [x0+(x1-x0)*r,z0+(z1-z0)*r,Math.atan2(x1-x0,z1-z0),true];
    }
    left-=lengths[j];
  }
  return [...mark(b,i),false];
}

export function stage(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.2;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-8,8,5,-5,.1,80);
  const sky=new T.HemisphereLight('#fff7e8','#e3b495',1.8),sun=new T.DirectionalLight('#fff2d2',2.4);
  Object.assign(sun.shadow.camera,{left:-10,right:10,top:9,bottom:-9,near:.1,far:35});
  sun.shadow.camera.updateProjectionMatrix();sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.00023;sun.shadow.normalBias=.016;
  const lamp=new T.PointLight('#ffc190',18,11);
  lamp.position.set(-.1,3.9,.3);
  scene.add(sky,sun,lamp);
  const actors=[person(0),person(1)];
  for(const actor of actors)scene.add(actor.group);
  let current,set,frame,latest;
  function draw(d,s,view,from,t){
    latest={d,s,view};
    if(current!==d.home){
      if(set){scene.remove(set);release(set);}
      set=setPieces(d);scene.add(set);current=d.home;
    }
    const scale=Math.min(devicePixelRatio,1.8),w=Math.max(1,Math.round(canvas.clientWidth*scale)),h=Math.max(1,Math.round(canvas.clientHeight*scale));
    if(w!==canvas.width||h!==canvas.height)renderer.setSize(w,h,false);
    const day=Math.max(.08,Math.sin(Math.PI*(s.hour-6)/14));
    sun.position.set((14-s.hour)*1.2,3+day*9,6);
    sun.intensity=.45+day*2.25;
    sky.intensity=1.1+day*.9;
    sky.color.set('#bdc6ff').lerp(new T.Color('#fffae4'),day);
    lamp.intensity=16+(1-day)*35;
    scene.background=new T.Color('#18264b').lerp(new T.Color(current==='Skyline'?'#4e668e':'#8ebfbc'),day);
    for(const [i,{group,pose}] of actors.entries()){
      const where=s.people[i].where;
      const [x,z,yaw,moving]=walk(from?.people[i].where??where,where,Math.min(1,t*1.23),i);
      group.position.set(x,.034,z);group.rotation.y=yaw;
      pose(moving?'walk':where==='Meet'||where==='Talk'?'greet':'still',t*1.76+i*.17);
    }
    const actor=view==='a'?actors[0]:view==='b'?actors[1]:null;
    const at=actor?actor.group.position.clone().add(new T.Vector3(0,.94,0)):new T.Vector3(0,.53,0);
    const span=actor?Math.max(3.2,4*h/w):Math.max(9.15,14.45*h/w);
    const half=span*w/h*.5;
    Object.assign(camera,{left:-half,right:half,top:span*.5,bottom:-span*.5});
    camera.position.copy(at).add(view==='over'?new T.Vector3(0,20,2):actor?new T.Vector3(4,5,10):new T.Vector3(2.5,14,15));
    camera.lookAt(at);camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  const resize=new ResizeObserver(()=>{
    if(latest&&!frame)draw(latest.d,latest.s,latest.view,null,1);
  });
  resize.observe(canvas);
  function show(d,s,view,from){
    cancelAnimationFrame(frame);frame=null;
    if(!from||matchMedia('(prefers-reduced-motion: reduce)').matches){draw(d,s,view,null,1);return;}
    const start=performance.now();
    function animate(time){
      const t=Math.max(0,Math.min(1,(time-start)/1510));
      draw(d,s,view,from,t);
      frame=t<1?requestAnimationFrame(animate):null;
    }
    animate(start);
  }
  function dispose(){
    cancelAnimationFrame(frame);resize.disconnect();
    for(const actor of actors)actor.mixer.stopAllAction();
    release(scene);sun.shadow.dispose();renderer.dispose();
  }
  return {show,dispose};
}
