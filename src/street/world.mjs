import * as T from './vendor/three.module.js';
import { assemble } from './kit.mjs';
import { atlasSize, trimSheet } from './mesh.mjs';
import { daylight, glowTexture } from './light.mjs';
import { camera, xyz, road, floorAt, random } from './plan.mjs';

function shape(item) {
  const g=new T.BufferGeometry();
  const attrib=(name,array,count)=>g.setAttribute(name,new T.BufferAttribute(array,count));
  attrib('position',item.pos,3);
  attrib('normal',item.normal,3);
  attrib('uv',item.uv,2);
  attrib('color',item.color,3);
  g.setIndex(new T.BufferAttribute(item.indices,1));
  return g;
}

function groundMaterials() {
  const sheet=new T.DataTexture(trimSheet(),atlasSize,atlasSize,T.RGBAFormat);
  sheet.wrapS=T.RepeatWrapping;
  sheet.colorSpace=T.SRGBColorSpace;
  sheet.magFilter=T.LinearFilter;
  sheet.minFilter=T.LinearFilter;
  sheet.needsUpdate=true;
  const options={map:sheet,side:T.DoubleSide,vertexColors:true};
  return { sheet, paint:new T.MeshLambertMaterial(options), lamp:new T.MeshBasicMaterial(options),
    block:new T.MeshLambertMaterial({color:0xd0c9bf,side:T.DoubleSide}) };
}

function details(set,model,scene) {
  const tint=glowTexture();
  const lamps=new T.Group(), tokens=new T.Group(), effects=new T.Group();
  const halo=new T.SpriteMaterial({map:tint,opacity:set.config.time==='blue'?.78:.49,color:0xff9e34,
    transparent:true,blending:T.AdditiveBlending,depthWrite:false});
  function light(group,v,r,m=halo) {
    const sprite=new T.Sprite(m);
    sprite.position.set(...v);
    sprite.scale.setScalar(r);
    group.add(sprite);
  }
  for(const v of model.glints) light(lamps,v,1.87);
  light(lamps,[0,set.config.rise+13,32-set.tower.d+1.8],7);
  const star=new T.Shape();
  for(let i=0;i<10;i++) {
    const r=i%2===0?.46:.215, angle=i*Math.PI/5;
    star[i===0?'moveTo':'lineTo'](r*Math.sin(angle),r*Math.cos(angle));
  }
  star.closePath();
  const crystal=new T.ExtrudeGeometry(star,{depth:.086,bevelSize:.025,bevelThickness:.021,bevelSegments:1});
  crystal.center();
  const rim=new T.TorusGeometry(.64,.019,6,30);
  const yellow=new T.MeshBasicMaterial({color:0xffdd39});
  const dark=new T.MeshBasicMaterial({color:0xf26815});
  const glass=new T.MeshBasicMaterial({color:0x2aeee8});
  const pillar=new T.CylinderGeometry(.25,.46,.21,8);
  const stars=set.stars.map(star=>{
    const group=new T.Group();
    group.position.set(...xyz(set,star.x,.1,star.d));
    const gem=new T.Mesh(crystal,yellow), ring=new T.Mesh(rim,dark),haloRing=new T.Mesh(rim,yellow);
    const base=new T.Mesh(pillar,dark);
    ring.scale.setScalar(1.11);
    group.add(gem,ring,haloRing,base);
    light(group,[0,1.37,0],2.8);
    tokens.add(group);
    return {group,ring,haloRing,gem,base};
  });
  const rng=random(set.config.seed+1), dust=[];
  for(let i=0;i<460;i++) {
    const d=70*rng();
    dust.push(road(set,d)+(rng()-.5)*7,floorAt(set,d)+.24+5*rng(),32-d);
  }
  const particles=new T.BufferGeometry();
  particles.setAttribute('position',new T.Float32BufferAttribute(dust,3));
  const sparks=new T.Points(particles,new T.PointsMaterial({color:0xffdf9b,transparent:true,opacity:.68,
    depthWrite:false,map:tint,size:.14,blending:T.AdditiveBlending}));
  effects.add(sparks);
  scene.add(lamps,effects,tokens);
  return {
    update(t,walk,play,block,small) {
      lamps.visible=!block;
      tokens.visible=play;
      effects.visible=!small&&!block;
      sparks.position.set(Math.sin(t*.56)*.46,Math.cos(t*.25)*.46,Math.sin(t*.12));
      for(const [i,{group,ring,haloRing,gem,base}] of stars.entries()) {
        const collected=walk.lit.includes(i);
        const up=1.22+.14*Math.cos(3*t+i*.4);
        gem.position.y=ring.position.y=haloRing.position.y=up;
        gem.rotation.set(Math.PI/12,.64*Math.sin(t*1.8),.12*Math.sin(t));
        ring.rotation.y=haloRing.rotation.y=.29*Math.cos(t*2.58);
        gem.visible=ring.visible=haloRing.visible=!collected;
        group.children[4].visible=!collected;
        base.material=collected?glass:dark;
      }
    }, dispose(){ tint.dispose(); for (const m of [dark,yellow,glass,halo])m.dispose(); }
  };
}

function perspective(set,view) {
  const {mode,walk,frame,yaw=0,pitch=0,mirrored=false} = view;
  if (mode==='film') return camera(set,frame);
  if (mode==='walk') {
    const eye=xyz(set,walk.x,1.65+Math.sin(walk.steps*2.68)*.033,walk.d);
    const d=walk.d;
    const aim=Math.atan2(road(set,d+5)-road(set,d),5)+yaw;
    const lift=Math.atan2(floorAt(set,d+6)-floorAt(set,d)+.23,6)+pitch;
    return { eye, look:[eye[0]+Math.sin(aim),eye[1]+Math.tan(lift),eye[2]-Math.cos(aim)], fov:67 };
  }
  if(mode==='overview') return { eye:[mirrored?-42:42,53,49], look:[0,2,-3], fov:54 };
  if(mode==='tower') return { eye:xyz(set,8,6,56), look:xyz(set,0,8,71), fov:66 };
  return { eye:xyz(set,-.35,2.03,.37), look:xyz(set,road(set,11),2.83,11), fov:63 };
}

export function stage(canvas, options={}) {
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,preserveDrawingBuffer:!!options.capture,
    powerPreference:'low-power'});
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const eye=new T.PerspectiveCamera(60,16/9,.055,710);
  let items,scene,lighting,artist,bits,current,lastBlock,low;
  const materials=groundMaterials();
  function forget() {
    if(!scene) return;
    bits.dispose();
    lighting.lamp.shadow.dispose();
    const owned=new Set(Object.values(materials));
    const free=new Set();
    scene.traverse(node=>{
      if(node.geometry && !node.isSprite) free.add(node.geometry);
      if(node.material && !owned.has(node.material)) free.add(node.material);
    });
    for(const asset of free) asset.dispose();
    scene.clear();
  }
  function create(set,small) {
    forget();
    current=set;
    low=small;
    lastBlock=undefined;
    scene=new T.Scene();
    lighting=daylight(scene,set.config.time,small);
    const model=assemble(set);
    bits=details(set,model,scene);
    renderer.shadowMap.enabled=!small;
    renderer.shadowMap.needsUpdate=true;
    items=model.items.map(item=>{
      const obj=new T.Mesh(shape(item),item.lit?materials.lamp:materials.paint);
      obj.name=item.name;
      obj.castShadow=!item.lit;
      obj.receiveShadow=true;
      scene.add(obj);
      return { obj,item };
    });
    artist=items.reduce((n,x)=>n+x.item.indices.length/3,0);
  }
  function draw(set,view,time,width,height) {
    const { small=false,block=false }=view;
    if(current!==set || low!==small) create(set,small);
    if(canvas.width!==width||canvas.height!==height)renderer.setSize(width,height,false);
    const {eye:position,look,fov}=perspective(set,view);
    eye.position.set(...position);
    eye.lookAt(...look);
    eye.aspect=width/height;
    eye.fov=fov;
    eye.updateProjectionMatrix();
    const limit=small ? 26 : 52;
    for(const {obj,item} of items) {
      const distance=item.region==='common'?0:Math.abs((Number(item.region.slice(1))-1)*8+4-(32-position[2]));
      const active=!(block && ['detail','distance'].includes(item.kind)) &&
        (item.kind!=='detail' || distance<=limit || view.mode==='overview');
      if(obj.visible!==active)renderer.shadowMap.needsUpdate=true;
      obj.visible=active;
      obj.material=block?materials.block:item.lit?materials.lamp:materials.paint;
    }
    if(lastBlock!==block)renderer.shadowMap.needsUpdate=true;
    lastBlock=block;
    scene.fog.density=view.mode==='overview' ? .006 : set.config.time==='blue'?.017:.012;
    lighting.clock.value=time;
    bits.update(time,view.walk,view.mode==='walk',block,small);
    renderer.render(scene,eye);
    return { triangles:renderer.info.render.triangles, calls:renderer.info.render.calls, staticTriangles:artist,
      textures:renderer.info.memory.textures, width, height };
  }
  return { draw, dispose() {forget();for(const v of Object.values(materials)) v.dispose();renderer.dispose();} };
}
