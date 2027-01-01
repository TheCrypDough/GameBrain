import * as T from '../cast/three.module.js';
import {markers} from './game-motion.mjs';
import {courtyard} from './garden-layout.mjs';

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
  const layers={near,posts,outside},pivot=new T.Object3D(),paintColor=new T.Color();
  for(const {layer,shape,glow,items} of courtyard()){
    const mesh=new T.InstancedMesh(unit[shape],glow?light:stone,items.length);
    items.forEach(([color,x,y,z,w,h,d,yaw],i)=>{
      pivot.position.set(x,y,z);pivot.scale.set(w,h,d);pivot.rotation.y=yaw;pivot.updateMatrix();
      mesh.setMatrixAt(i,pivot.matrix);mesh.setColorAt(i,paintColor.setHex(parseInt(color,16)));
    });
    mesh.castShadow=!glow&&layer==='near';
    mesh.receiveShadow=!glow&&layer!=='outside';layers[layer].add(mesh);
  }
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
