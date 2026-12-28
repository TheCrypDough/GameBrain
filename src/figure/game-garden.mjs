import * as T from '../cast/three.module.js';
import {edges,islands,markers} from './game-motion.mjs';

// A compact movement range. Build the repeated set dressing in batches.
// Collision centres and goals come from the same course as the controller.
export function garden(world){
  const near=new T.Group(),outside=new T.Group(),posts=new T.Group();
  world.add(near,outside,posts);
  const sky=document.createElement('canvas');sky.width=2;sky.height=512;
  const pen=sky.getContext('2d'),paint=pen.createLinearGradient(0,0,0,512);
  for(const [r,color] of [[0,'#76b4c9'],[.24,'#ffd5a0'],[.47,'#fff4d4'],[1,'#ffda9d']])paint.addColorStop(r,color);
  pen.fillStyle=paint;pen.fillRect(0,0,2,512);
  world.background=new T.CanvasTexture(sky);
  world.background.colorSpace=T.SRGBColorSpace;
  world.fog=new T.FogExp2(0xf5d4ae,.034);
  const unit={
    box:new T.BoxGeometry(1,1,1),cone:new T.ConeGeometry(1,1,7),
    pot:new T.CylinderGeometry(.98,.78,1,10),crown:new T.IcosahedronGeometry(1,0),
    peak:new T.ConeGeometry(1,1,5)
  };
  const stone=new T.MeshStandardMaterial({roughness:.94,flatShading:true});
  const light=new T.MeshBasicMaterial({toneMapped:false});
  function batch(parent,make){
    const groups=new Map(),pivot=new T.Object3D();
    function add(id,color,x,y,z,w,h,d,rotation=0,glow=false){
      const key=id+'/'+glow;
      if(!groups.has(key))groups.set(key,{id,glow,items:[]});
      pivot.position.set(x,y,z);pivot.scale.set(w,h,d);pivot.rotation.y=rotation;pivot.updateMatrix();
      groups.get(key).items.push([pivot.matrix.clone(),new T.Color(color)]);
    }
    make(add);
    for(const {id,glow,items} of groups.values()){
      const mesh=new T.InstancedMesh(unit[id],glow?light:stone,items.length);
      items.forEach(([transform,color],i)=>{mesh.setMatrixAt(i,transform);mesh.setColorAt(i,color);});
      mesh.castShadow=!glow&&parent===near;
      mesh.receiveShadow=!glow&&parent!==outside;parent.add(mesh);
    }
  }
  batch(posts,add=>{
    add('box',0x7d685e,0,-.32,0,16,.55,11);
    for(let i=0;i<16;i++)for(let j=0;j<11;j++){
      add('box',[0xc89573,0xb38972,0xc0987d,0xb48d78][(j*7+i*3+Math.floor(i*j/5))%4],
        i-7.5,-.05,j-5,.989,.1,.989);
    }
    for(const side of [-1,1]){
      for(const [z,w] of [[edges.z+.37,.048],[edges.z+.49,.022]])add('box',0xffedb8,0,.004,side*z,15,.008,w);
      for(const [x,w] of [[edges.x+.37,.048],[edges.x+.49,.022]])add('box',0xffedb8,side*x,.004,0,w,.008,9.92);
      for(let i=-7;i<=7;i++)add('box',0x7b5748,i,.06,side*5.32,.98,.2,.36);
      for(let i=-5;i<=5;i++)add('box',0x7b5748,side*7.77,.06,i,.36,.2,.98);
    }
    for(let i=0;i<24;i++){
      const a=i*Math.PI/12;
      add('box',0xefe5bb,Math.sin(a)*.94,.009,Math.cos(a)*.94,.165,.008,.032,a);
    }
  });
  batch(near,add=>{
    for(const [x,z] of islands){
      add('pot',0x355957,x,.26,z,.56,.52,.56);
      add('pot',0xffb967,x,.5,z,.59,.08,.59,0,true);
      add('crown',0x386558,x,.64,z,.49,.25,.49);
      for(let i=0;i<5;i++){
        const a=i*2.513;
        add('crown',i%2?0x90b265:0x46826a,x+Math.sin(a)*.22,.79,z+Math.cos(a)*.22,.24,.33,.26,a);
      }
    }
  });
  batch(outside,add=>{
    for(let i=-8;i<=8;i++){
      const h=3.2+Math.sin(i*1.7);
      add('box',0x3a7771,i*1.2,-2,-14,1.5,h+1,3);
      add('crown',i%2?0x507940:0x328676,i*1.2,h*.55-1.43,-14,1.6,1.63,1.6,i);
    }
    for(let i=0;i<66;i++){
      const a=i*2.399,dist=21+(i%6)*5,scale=10.6+4.9*Math.sin(i*7.2);
      add('peak',[0x458887,0x70546e,0x74898a][i%3],
        Math.sin(a)*dist,-9.1,Math.cos(a)*dist,6+i%6,scale*1.8,8+i%7,a);
    }
    for(const side of [-1,1])for(let i=0;i<8;i++){
      const x=side*(4.7+i*1.71),z=-9-1.3*Math.cos(i*2.912);
      const h=1.85+Math.sin(i*2)*1.31;
      add('box',0x835544,x,-2,z,1.74,4+h,2.5);
      for(let j=0;j<2;j++){
        const ht=1.24+1.41*Math.abs(Math.cos(i*3.4+j));
        add('crown',j?0x1b534d:0x2c6e53,x+j*.8,h*.53,z+j*.62,.6,ht,.56,i);
      }
    }
    for(const side of [-1,1])for(const x of [3.5,8.65]){
      add('box',0x954d34,x*side,.6,-7,.55,6.4,.55);
      add('box',0x603531,x*side,3.94,-7,.86,.28,.86);
      add('box',0x50a093,x*side,2.23,-6.64,.8,2.7,.065);
      add('box',0xffbd5b,x*side,1.9,-6.598,.28,.28,.04,0,true);
    }
    for(const side of [-1,1])add('box',0x984d31,side*6,3.7,-7,6.8,.23,.5);
  });
  const gold=new T.MeshBasicMaterial({color:0xffcf53,toneMapped:false});
  const shade=new T.MeshBasicMaterial({color:0x524130});
  const beacon=new T.Group(),halo=new T.Mesh(new T.TorusGeometry(.4,.045,8,40),gold);
  halo.rotation.x=Math.PI/2;halo.position.y=.046;
  const gem=new T.Mesh(new T.OctahedronGeometry(.22),gold);
  gem.scale.y=1.42;
  const base=new T.Mesh(new T.CylinderGeometry(.5,.51,.038,36),shade);
  base.position.y=.022;
  beacon.add(gem,halo,base);world.add(beacon);
  function update(state,moment){
    near.visible=state.view!=='lane';
    const point=state.visiting?(state.visitTarget&&[state.visitTarget.x,state.visitTarget.z]):markers(state.view)[state.marked];
    beacon.visible=!!point;
    if(point){
      beacon.position.set(point[0],0,point[1]);
      gem.rotation.y=moment*1.8;gem.position.y=.92+.08*Math.sin(moment*3);
    }
  }
  return update;
}
