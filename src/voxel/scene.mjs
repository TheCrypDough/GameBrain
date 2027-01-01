import * as T from '../cast/three.module.js';
import {surface} from '../blocks/surface.mjs';
import {sea,side,spot,water} from './track.mjs';

const skies={
  Valley:[0xffefc9,0xaacfdc,0x327da2],Orchard:[0xffddb7,0xf1bac4,0x6276a5],
  Volcanic:[0xffd297,0x9891c3,0x44335b],Snow:[0xf8fbff,0xbde2e9,0x2f7397]
};
const cube=new T.BoxGeometry(),jewel=new T.OctahedronGeometry(.59);
const tile=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
const border=new T.EdgesGeometry(cube);
const cursorInk=new T.LineBasicMaterial({color:0xffffff,depthTest:false,transparent:true,opacity:.93});
const terrain=new T.MeshLambertMaterial({vertexColors:true});
const emissive=color=>new T.MeshBasicMaterial({color});
const flat=color=>new T.MeshLambertMaterial({color});

function explorer(){
  const group=new T.Group(),cloth=flat(0xd8412b),sole=flat(0x212e46),cream=flat(0xfff2ca),teal=flat(0x207a7b);
  function block(material,x,y,z,w,h,d){
    const part=new T.Mesh(cube,material);
    part.position.set(x,y,z);part.scale.set(w,h,d);group.add(part);return part;
  }
  block(cloth,0,1.38,0,.83,.8,.79);
  block(cream,0,1.37,-.34,.68,.49,.2);
  block(sole,-.17,1.4,-.46,.07,.15,.06);block(sole,.17,1.4,-.46,.07,.15,.06);
  block(cloth,0,.79,0,.61,.61,.51);
  block(cream,0,1,0,.69,.14,.57);
  block(teal,0,.76,.33,.5,.53,.29);
  const legs=[-1,1].map(s=>{
    block(cream,.37*s,.79,-.02,.16,.38,.26);
    return block(sole,.16*s,.31,0,.23,.45,.32);
  });
  return {group,legs};
}

function landMesh(volume,key){
  const {position,normal,color,index,count}=surface(volume,key);
  if(!count)return null;
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(new Float32Array(position),3));
  g.setAttribute('normal',new T.BufferAttribute(new Float32Array(normal),3));
  g.setAttribute('color',new T.BufferAttribute(color,3,true));
  g.setIndex(new T.BufferAttribute(index,1));
  const mesh=new T.Mesh(g,terrain);
  mesh.castShadow=true;mesh.receiveShadow=true;
  return mesh;
}

export function islandScene(canvas,world){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,preserveDrawingBuffer:true});
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.autoUpdate=false;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-30,30,20,-20,.1,260);
  const sun=new T.DirectionalLight(0xffedcd,2.1);
  sun.position.set(0,69,54);sun.target.position.set(24,5,24);sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-37,right:37,top:36,bottom:-36,near:.1,far:160});
  sun.shadow.camera.updateProjectionMatrix();sun.shadow.mapSize.set(1536,1536);
  sun.shadow.bias=-.0004;sun.shadow.normalBias=.036;
  const sky=new T.HemisphereLight(0xfff6de,0xa9b1eb,1.88);
  // Keep the ocean outside the island grid. Digging below sea level
  // must expose exactly the blocks that the walker collides with.
  const ocean=flat(0x60afca),lagoon=new T.Group();
  for(const [x,z,w,d] of [[-50,24,100,248],[98,24,100,248],[24,-50,48,100],[24,98,48,100]]){
    const edge=new T.Mesh(tile,ocean);edge.position.set(x,sea-.32,z);
    edge.scale.set(w,1,d);edge.receiveShadow=true;lagoon.add(edge);
  }
  const patch=new T.Mesh(new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),emissive(0x182031));
  patch.material.transparent=true;patch.material.opacity=.36;
  const cursor=new T.LineSegments(border,cursorInk);
  cursor.scale.setScalar(1.045);cursor.renderOrder=4;
  const {group:hero,legs}=explorer();
  const markers=world.points.slice(1).map(()=>{
    const group=new T.Group(),gem=new T.Mesh(jewel,emissive(0xfffc94));
    const beam=new T.Mesh(cube,emissive(0xffea8a));
    beam.material.transparent=true;beam.material.opacity=.49;beam.scale.set(.19,6,.19);beam.position.y=3;
    group.add(gem,beam);scene.add(group);return {group,gem,beam};
  });
  const glints=new T.InstancedMesh(cube,emissive(0xc9f8f8),180);
  glints.material.transparent=true;glints.material.opacity=.58;glints.frustumCulled=false;
  scene.add(sun,sun.target,sky,lagoon,cursor,patch,glints);
  // A separate pass keeps the walker readable through a tall canopy.
  // The island shadow map changes only when the terrain does.
  const cast=new T.Scene(),keyLight=new T.DirectionalLight(0xffedcd,2);
  keyLight.position.set(-2,6,3);
  cast.add(hero,keyLight,sky.clone());
  const cache=new Map(),queue=new Set(),ray=new T.Raycaster();
  let previous,drawn=0;

  function remove(key){
    const mesh=cache.get(key);
    if(mesh){scene.remove(mesh);mesh.geometry.dispose();renderer.shadowMap.needsUpdate=true;}
    cache.delete(key);
  }
  function load(w,center,all){
    const v=w.volume;
    if(previous!==v){
      for(const key of cache.keys())remove(key);
      queue.clear();previous=v;
      const [direct,blue,seaTone]=skies[w.rules.biome];
      sun.color.setHex(direct);scene.background=new T.Color(blue);ocean.color.setHex(seaTone);
      scene.fog=new T.Fog(blue,115,178);
      w.points.slice(1).forEach(({x,y,z},i)=>markers[i].group.position.set(x+.5,y,z+.5));
    }
    for(const key of v.takeDirty())queue.add(key);
    const far=all||w.rules.horizon==='Whole island'?100:w.rules.horizon==='Near'?10:18;
    const cost=key=>Math.hypot(Math.max(0,Math.abs((key%8)*16+8-center.x)-8),
      Math.max(0,Math.abs((key>>6)*16+8-center.z)-8));
    const pending=[];
    for(let z=0;z<3;z++)for(let x=0;x<3;x++)for(let y=0;y<2;y++){
      const key=x+y*8+z*64,distance=cost(key);
      if(distance>far){if(cache.has(key))remove(key);continue;}
      if(!cache.has(key)||queue.has(key))pending.push([key,distance]);
    }
    pending.sort((a,b)=>a[1]-b[1]);
    const limit=all?pending.length:w.rules.budget;
    for(const [key] of pending.slice(0,limit)){
      const mesh=landMesh(v,key);remove(key);cache.set(key,mesh);queue.delete(key);
      if(mesh)scene.add(mesh);
      renderer.shadowMap.needsUpdate=true;
    }
    drawn=cache.size;
    return pending.length>limit;
  }
  function resize(){
    const {width,height}=canvas.getBoundingClientRect();
    if(!width||!height)return 1;
    const scale=Math.min(devicePixelRatio||1,2,1550/width);
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if(canvas.width!==w||canvas.height!==h)renderer.setSize(w,h,false);
    return width/height;
  }
  function render(w,{view,angle,center,player,next,selected,facing,stride,clock}){
    const ratio=resize();
    const whole=view==='Island',over=view==='Top',distance=whole?Math.max(47,69/ratio):over?Math.max(16,17/ratio):Math.max(10.5,13/ratio);
    const target=whole?{x:side/2-.5,y:7,z:side/2-.5}:center;
    const pending=load(w,center,whole||selected!==null);
    const a=angle*Math.PI/2+(whole?.59:over?0:.36);
    const tilt=over?1.57:whole?.65:.68;
    const at=new T.Vector3(target.x+.5,target.y+.6,target.z+.5);
    camera.position.set(Math.sin(a)*Math.cos(tilt),Math.sin(tilt),Math.cos(a)*Math.cos(tilt)).multiplyScalar(98).add(at);
    camera.left=-distance*ratio/2;camera.right=-camera.left;camera.top=distance/2;camera.bottom=-camera.top;
    camera.lookAt(at);camera.updateProjectionMatrix();
    hero.position.set(player.x+.5,player.y,player.z+.5);
    hero.rotation.y=-facing*Math.PI/2;
    legs[0].rotation.x=Math.sin(stride)*.55;legs[1].rotation.x=-legs[0].rotation.x;
    patch.position.set(player.x+.5,player.ground+.04,player.z+.5);
    patch.scale.set(.76,1,.76);
    cursor.visible=selected!==null;
    if(cursor.visible){
      const [x,y,z]=spot(selected);
      cursor.position.set(x+.5,y+.5,z+.5);
    }
    markers.forEach(({group,gem,beam},i)=>{
      group.visible=i+1>=next;
      const current=i+1===next;
      gem.material.color.setHex(current?0xfffc94:0xa3fbff);
      gem.position.y=(i===3?5:2)+.21*Math.sin(clock*2+i);
      beam.visible=current;gem.rotation.y=clock;
    });
    const mat=new T.Matrix4();
    let count=0;
    for(let i=0;i<180;i++){
      const x=24+Math.sin(i*127.7)*39,z=24+Math.cos(i*41.05)*41;
      const inside=w.volume.inside(x,1,z);
      if(inside&&w.volume.get(Math.floor(x),sea-1,Math.floor(z))!==water)continue;
      mat.makeScale(.23+.2*Math.sin(clock*2+i),.03,.08);
      mat.setPosition(x,inside?sea+.05:sea-.28,z);
      glints.setMatrixAt(count++,mat);
    }
    glints.count=count;glints.instanceMatrix.needsUpdate=true;
    present();
    return {pending,drawn};
  }
  function present(){
    renderer.render(scene,camera);
    renderer.autoClear=false;
    try{
      renderer.clearDepth();
      renderer.render(cast,camera);
    }finally{renderer.autoClear=true;}
  }
  function hit(e){
    const r=canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height),camera);
    const point=ray.intersectObjects([...cache.values()].filter(Boolean),false)[0];
    if(!point)return null;
    const p=point.point.addScaledVector(point.face.normal,-.002).floor();
    return previous.inside(p.x,p.y,p.z)?previous.index(p.x,p.y,p.z):null;
  }
  return {render,hit,photograph:take=>take(renderer,present)};
}
