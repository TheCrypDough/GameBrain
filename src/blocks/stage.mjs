import * as T from './vendor/three.module.js';
import {sea} from './ocean.mjs';
import {model} from './model.mjs';
import {hits} from './volume.mjs';

const moods={
  clear:[0xb6e2f4,0x42adbe,0xfff8e6,0xffebc0,0xe6effb,0xf2baa0,2.55,2.16,[-67,96,54]],
  warm:[0xffd1a4,0x52809c,0xffece4,0xffb068,0xeedbf8,0xe39884,3.7,1.64,[75,51,49]],
  cool:[0x243450,0x1f546c,0x637a9c,0x99d9ff,0x90baff,0xee8d5c,1.42,1.08,[56,96,-58]]
};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function orbit(from,portion){
  return {...from,yaw:from.yaw+portion*Math.PI*2,
    tilt:from.tilt-Math.min(.19,from.tilt-.09)*Math.sin(Math.PI*portion)};
}
export function createStage(canvas,world){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(30,1,.08,3500);
  scene.background=new T.Color();
  scene.fog=new T.Fog(0xffffff,335,660);
  const day=new T.HemisphereLight(),sun=new T.DirectionalLight();
  const {nx,ny,nz}=world;
  const w=sea(scene,world),land=model(scene);
  scene.add(day,sun,sun.target);
  sun.castShadow=true;
  sun.shadow.mapSize.set(1536,1536);
  const extent=Math.hypot(nx,nz)*.54;
  Object.assign(sun.shadow.camera,{near:1,far:360,left:-extent,right:extent,top:extent,bottom:-extent});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=.091;sun.shadow.bias=-.00021;sun.shadow.radius=1.4;
  const centre=new T.Vector3(nx*.5,Math.min(12+ny*.078,ny*.44),nz*.5);
  sun.target.position.copy(centre);
  const bounds=new T.BoxGeometry(),wire=new T.EdgesGeometry(bounds);
  bounds.dispose();
  const cursor=new T.LineSegments(wire,new T.LineBasicMaterial({color:0xffec8c,depthTest:false,transparent:true,opacity:.97}));
  cursor.visible=false;cursor.renderOrder=99;scene.add(cursor);
  const ray=new T.Raycaster();
  let current,pose,redraw=true,pass={};
  function light(kind){
    const [sky,water,cloud,direct,air,bounce,lit,fill,from]=moods[kind];
    scene.background.set(sky);scene.fog.color.set(sky);w.light(water,sky,cloud);
    day.color.set(air);day.groundColor.set(bounce);day.intensity=fill;
    sun.color.set(direct);sun.intensity=lit;
    sun.position.copy(centre).add(new T.Vector3(...from).normalize().multiplyScalar(166));
    refresh();
  }
  function refresh(){renderer.shadowMap.needsUpdate=true;redraw=true;}
  function change(volume,full=false){
    current=volume;
    const delta=land.sync(current,full);
    if(delta.chunks){w.map(current);refresh();}
    pass=delta;
    return delta;
  }
  const initial=()=>({yaw:-.59,tilt:.72,scale:1,centre:centre.toArray()});
  function place(view){
    if(view.feet){
      camera.fov=67;
      camera.position.fromArray(view.feet);
      camera.rotation.set(view.pitch,-view.yaw,0,'YXZ');
      camera.near=.07;
    }else{
      camera.fov=30;
      const {yaw,tilt,scale}=view;
      const dx=Math.sin(yaw)*Math.cos(tilt),dy=Math.sin(tilt),dz=Math.cos(yaw)*Math.cos(tilt);
      const dist=clamp(Math.max(extent*3.28,extent*3.49/camera.aspect)*scale,15,745);
      camera.position.set(dx*dist,dy*dist,dz*dist);
      camera.position.add(new T.Vector3(...view.centre));
      camera.lookAt(...view.centre);
      camera.near=.5;
    }
    camera.updateProjectionMatrix();camera.updateMatrixWorld(true);
  }
  function resize(){
    const {clientWidth:width,clientHeight:height}=canvas;
    if(!width||!height)return false;
    const s=Math.min(devicePixelRatio,1.65,1728/width,1344/height);
    const x=Math.round(width*s),y=Math.round(height*s);
    if(x===canvas.width&&y===canvas.height&&pose)return false;
    renderer.setSize(x,y,false);
    camera.aspect=x/y;
    redraw=true;
    return true;
  }
  function draw(view,time){
    resize();
    pose=view;
    place(view);
    w.time(time);
    renderer.render(scene,camera);
    redraw=false;
  }
  function target(u,v){
    ray.setFromCamera(new T.Vector2(u,v),camera);
    return hits(current,ray.ray.origin.toArray(),ray.ray.direction.toArray());
  }
  function marker(hit,tool,radius){
    cursor.visible=!!hit&&tool!=='look';
    if(cursor.visible){
      cursor.position.set(...hit.cell.map((x,i)=>x+.5+(tool==='add'?hit.normal[i]:0)));
      cursor.material.color.set(tool==='cut'?0xff6947:tool==='paint'?0xffdc64:0x60efc4);
      cursor.scale.setScalar(radius*2+1.02);
    }
    redraw=true;
  }
  light('clear');
  change(world,true);
  return {initial,draw,marker,light,target,change,resize,pass:()=>pass,
    pending:()=>redraw,faces:land.faces,points:()=>renderer.info.render.triangles,
    lost:()=>renderer.getContext().isContextLost()};
}
