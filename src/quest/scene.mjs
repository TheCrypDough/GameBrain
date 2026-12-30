import * as T from '../cast/three.module.js';
import {costume} from './costume.mjs';
import {timing} from '../figure/recipe.mjs';
import {buildActor} from '../figure/mesh.mjs';
import {action} from '../figure/action.mjs';
import {palettes} from './atlas.mjs';
import {terrain} from './terrain.mjs';
import {entrance} from './roads.mjs';

// Batch the model by primitive so a forest costs a few draws. Each batch
// owns its geometry and colors, including the tiny details added for play.
function batches(group,build){
  const make={
    block:()=>new T.BoxGeometry(),
    ball:()=>new T.SphereGeometry(.5,12,8),
    drum:()=>new T.CylinderGeometry(.5,.5,1,16),
    peak:()=>new T.ConeGeometry(.5,1,8),
    gem:()=>new T.OctahedronGeometry(.5),
    ring:()=>new T.TorusGeometry(.5,.025,6,48).rotateX(-Math.PI/2)
  };
  const lists=new Map();
  function add(shape,color,x,z,y,w,d,h,light=false){
    const key=shape+(light?'*':'');
    if(!lists.has(key))lists.set(key,{shape,light,rows:[]});
    lists.get(key).rows.push([new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z),new T.Color(color)]);
  }
  build(add);
  for(const {shape,light,rows} of lists.values()){
    const material=light?new T.MeshBasicMaterial():new T.MeshLambertMaterial({flatShading:true});
    const obj=new T.InstancedMesh(make[shape](),material,rows.length);
    obj.castShadow=obj.receiveShadow=!light;
    rows.forEach(([matrix,color],i)=>{obj.setMatrixAt(i,matrix);obj.setColorAt(i,color);});
    group.add(obj);
  }
}
function clear(group){
  const release=new Set();
  group.traverse(obj=>{
    if(obj.isInstancedMesh)release.add(obj);
    if(obj.skeleton)release.add(obj.skeleton);
    if(obj.geometry)release.add(obj.geometry);
    if(obj.material)release.add(obj.material);
  });
  group.clear();
  for(const resource of release)resource.dispose();
}
function landscape(add,data,paths){
  const [sea,foam,ground,,deep,,leaf,sand]=palettes[data.theme];
  add('block',sea,10,6,-.74,180,180,.64);
  for(let i=1;i<400;i++){
    const x=(i*67%403)*.12-14,z=(i*91%431)*.08-11;
    if(x>0&&x<20&&z>0&&z<12)continue;
    add('block',i%3?foam:sea,x,z,-.42,.25+Math.sin(i)*.18,.05,.025);
  }
  terrain(data,(name,...row)=>{
    const [shape,color,x,z,y,w]=row;
    if(name==='Roads')return;
    if((name==='Trees'||name==='Foliage')&&paths.near([x,z],.49))return;
    if((name==='Snowcaps'||name==='Ridgeline')&&paths.near([x,z],.8))return;
    add(...row);
    if(shape==='block'&&color===sand&&w>.4){
      for(const step of [-1,1]){
        add('block','#ffeaa2',x+step*w*.28,z+w*.505,y+.05,w*.14,.024,.13,true);
        add('block',deep,x+step*w*.28,z+w*.52,y-.024,w*.21,.037,.028);
      }
    }
  });
  for(const id of data.roads){
    const path=paths.get(id[0],id[1]),n=Math.ceil(path.length/.16);
    for(let i=0;i<=n;i++){
      const {x,z}=path.sample(i*path.length/n);
      add('drum',sand,x,z,.047,.31,.31,.05);
    }
  }
  for(let j=0;j<290;j++){
    const x=.3+(j*59%193)*.1,z=1.05+(j*37%107)*.1;
    if(paths.near([x,z],.34)||data.points.some(([u,v])=>Math.hypot(u-x,v-z)<1))continue;
    add('peak',j%2?ground:leaf,x,z,.055,.077,.078,.16);
    if(j%7===0)add('ball',j%3?'#fff7cd':'#ee7e57',x,z,.14,.085,.085,.085);
  }
}

function signs(add,data,paths,m,options,goal){
  const gold='#ffca4e',white='#fff5c4',water='#55f6f5';
  for(const i of [m.here,...options]){
    const [x,z]=data.points[i],here=i===m.here,on=goal===i;
    add('ring',here||on?gold:white,x,z,.14,2,2,1,true);
    if(!here){
      const path=paths.get(m.here,i);
      for(let j=0;j<path.length;j+=.32){
        const p=path.sample(j);
        add('drum',on?'#fe8f29':white,p.x,p.z,on ? .084:.078,on ? .14:.082,on ? .14:.082,.009,true);
      }
      add('gem',on?gold:water,x,z,[1.95,1.44,1.97,1.51,2.43,2.94,1.91][i],.38,.38,.58,true);
    }
  }
  if(m.end){
    const [x,z]=data.points[m.end==='first'?0:3];
    for(let i=0;i<9;i++){
      const u=x+.88*Math.sin(i*.69),v=z+.88*Math.cos(i*.69),color=i%2?gold:'#ff6781';
      if(data.memory==='Bloom'){
        add('peak','#429061',u,v,.29,.22,.22,.55);
        add('ball',color,u,v,.61,.35,.35,.35);
      }else if(data.memory==='Beacon'){
        add('block','#49253b',u,v,.58,.06,.06,.9);
        add('gem',i%2?gold:white,u,v,1.2,.25,.25,.48,true);
      }else{
        add('block','#61422d',u,v,.78,.038,.038,1.4);
        add('block',color,u+.13,v,1.38,.27,.05,.2,true);
      }
    }
  }
}

// The player uses the same articulated walk cycle as a studio performance.
// Moving a given distance advances the same number of strides at any fps.
function character(group,figure,scale){
  const rig=buildActor(T,figure);
  group.add(rig.base);rig.base.scale.setScalar(scale);
  const mixer=new T.AnimationMixer(rig.base);
  const layers=['still','run'].map(motion=>{
    const recipe={...figure,motion,travel:false};
    const track=mixer.clipAction(action(T,rig,recipe));
    track.play();track.paused=true;
    return {track,...timing(recipe)};
  });
  const disk=new T.Mesh(new T.CircleGeometry(.26,24).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:0x1a2015,transparent:true,depthWrite:false,opacity:.35}));
  group.add(disk);
  return {
    pose({x,z,yaw},distance,running){
      for(const [i,{track,stride,seconds}] of layers.entries()){
        track.setEffectiveWeight(Number(!!i===running));
        track.time=i?(distance/(stride*scale)%1)*seconds:1;
      }
      mixer.update(0);
      rig.base.rotation.y=yaw;
      rig.base.position.set(x,.088,z);
      disk.position.set(x,.087,z);
    },
    stop(){mixer.stopAllAction();}
  };
}

export function board(canvas){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const world=new T.Scene(),land=new T.Group(),marks=new T.Group(),actors=new T.Group();
  const sun=new T.DirectionalLight(0xffedcb,2.25);
  sun.position.set(2,16,10);sun.target.position.set(10,0,6);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-13,right:13,top:13,bottom:-13,near:.1,far:42});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.bias=-.00025;sun.shadow.normalBias=.014;
  sun.shadow.mapSize.set(1536,1536);
  world.add(land,marks,actors,new T.HemisphereLight(0xfffaff,0xb5cfd6,1.85),sun,sun.target);
  const table=new T.OrthographicCamera(-11,11,6.6,-6.6,.1,85);
  table.position.set(10,19,17);table.lookAt(10,.35,6);table.updateMatrixWorld();
  const close=new T.PerspectiveCamera(46,5/3,.05,64);
  let model='',cast='',people={},camera=table,locations=[];
  function stage(data,paths,m,options,goal,figures){
    const next=JSON.stringify([data.theme,data.points,data.roads]);
    if(next!==model){
      clear(land);
      batches(land,add=>landscape(add,data,paths));
      renderer.shadowMap.needsUpdate=true;model=next;
    }
    clear(marks);
    batches(marks,add=>signs(add,data,paths,m,options,goal));
    const hero=costume(m.hero||'maker',figures),ally=m.friend&&costume('ally',figures);
    const keeper=costume('keeper',figures);
    const who=JSON.stringify([hero,ally,keeper]);
    if(who!==cast){
      for(const player of Object.values(people))player.stop();
      clear(actors);
      people={hero:character(actors,hero,.55)};
      if(ally)people.ally=character(actors,ally,.44);
      people.host=character(actors,keeper,.51);
      cast=who;
    }
    locations=options.map(i=>({i,point:data.points[i]}));
  }
  function show(data,m,leg,follow){
    const [x,z]=entrance(data.points[m.here]);
    const pose=leg?leg.path.sample(leg.distance):{x,z,yaw:.26};
    const run=!!leg?.speed,reverse=leg?.speed<0;
    if(reverse)pose.yaw+=Math.PI;
    people.hero.pose(pose,leg?.travelled??0,run);
    if(people.ally){
      const second=leg&&leg.distance>.6?leg.path.sample(leg.distance-.6):
        {x:x-.52,z:z+.16,yaw:.5};
      if(reverse)second.yaw+=Math.PI;
      people.ally.pose(second,leg?.travelled??0,run);
    }
    const {host}=people;
    if(host){
      const [u,v]=entrance(data.points[0]);
      host.pose({x:u+.66,z:v-.12,yaw:m.here===0?-.9:-.16},0,false);
    }
    close.position.set(pose.x,3.85,pose.z+3.5);
    close.lookAt(pose.x,.4,pose.z-.4);
    camera=follow?close:table;
    renderer.render(world,camera);
  }
  function pick(x,y){
    const rect=canvas.getBoundingClientRect(),ray=new T.Raycaster(),p=new T.Vector3();
    ray.setFromCamera({x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
    if(!ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-.28),p))return;
    let best=1.35,to;
    for(const {i,point:[u,v]} of locations){
      const distance=Math.hypot(u-p.x,v-p.z);
      if(distance<best){best=distance;to=i;}
    }
    return to;
  }
  function project([x,z]){
    const point=new T.Vector3(x,.15,z+1.02).project(table);
    return {left:(point.x+1)*50+'%',top:(1-point.y)*50+'%'};
  }
  return {stage,show,pick,project,dispose(){
    for(const player of Object.values(people))player.stop();
    clear(world);sun.shadow.dispose();renderer.dispose();
  }};
}
