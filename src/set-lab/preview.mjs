import * as T from '../cast/three.module.js';
import {shapes,shot} from './geometry.mjs';

const radians=Math.PI/180;

function build(trial,silhouette){
  const {settings:s,key,scene:{slots},placement}=trial;
  const city=key==='futurekit'||key==='vstage';
  const world=new T.Scene(),materials=new Map();
  const day=s.light==='morning',target=placement?.point??[0,0,city?-5:0];
  const hemi=new T.HemisphereLight(day?0xfffbee:0xd6ebff,{blue:0x759fc9,grass:0x86a269,sand:0xfeb98c}[s.bounce]??0xa4776b,day?2.45:1.91);
  const sky=day?'#97c9d4':'#a78182';
  if(city)world.fog=new T.FogExp2(sky,day?.019:.024);
  const phi=(s.sun??304)*radians;
  const keyLight=new T.DirectionalLight(day?0xfff9e3:0xffd0a0,day?3.65:3.12);
  keyLight.target.position.set(...target);
  keyLight.position.copy(keyLight.target.position).add(new T.Vector3(15*Math.sin(phi),12,15*Math.cos(phi)));
  keyLight.castShadow=true;
  keyLight.shadow.mapSize.set(1024,1024);
  const side=city?14:3.2;
  Object.assign(keyLight.shadow.camera,{left:-side,right:side,top:side,bottom:-side,near:.2,far:55});
  keyLight.shadow.camera.updateProjectionMatrix();
  keyLight.shadow.normalBias=.009;
  keyLight.shadow.bias=-.0002;
  const rim=new T.DirectionalLight(0x86d4ff,2.03);
  rim.position.set(5,4,-9);
  world.add(hemi,keyLight,keyLight.target,rim);
  for(const {slot,zone,position,normal} of shapes(T,trial)){
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
    const [color,roughness,metalness,emissive]=slots[slot];
    if(!materials.has(slot)){
      const mat=silhouette?new T.MeshBasicMaterial({color:'#071619',toneMapped:false}):
        new T.MeshStandardMaterial({color,roughness,metalness,...(emissive?{emissive,emissiveIntensity:1.34}:{})});
      materials.set(slot,mat);
    }
    const mesh=new T.Mesh(geo,materials.get(slot));
    mesh.castShadow=!silhouette&&zone!=='floor'&&zone!=='city';
    mesh.receiveShadow=!silhouette;
    world.add(mesh);
  }
  if(!city&&!silhouette){
    const mat=new T.ShadowMaterial({opacity:.48});
    const ground=new T.Mesh(new T.PlaneGeometry(18,18),mat);
    ground.rotation.x=-Math.PI/2;
    ground.position.set(...target);
    ground.receiveShadow=true;
    world.add(ground);materials.set('receiver',mat);
  }
  return {world,dispose(){
    world.traverse(o=>o.geometry?.dispose());
    keyLight.shadow.dispose();
    for(const v of materials.values())v.dispose();
    world.clear();
  }};
}

function fill(ctx,w,h,trial,silhouette){
  const {key,settings:s}=trial;
  const colors=silhouette?['#e8e5d1','#e8e5d1','#e8e5d1']:
    key==='lowmesh'?['#486170','#98b7be','#789194']:
    key==='platefit'?['#6e9dbf','#f8e2be','#9a8e7a']:
    s.light==='morning'?['#548cab','#cde4db','#dcba89']:['#273354','#f69c73','#ffc79b'];
  const gradient=ctx.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,colors[0]);gradient.addColorStop(.55,colors[1]);gradient.addColorStop(1,colors[2]);
  ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
  if(key==='vstage'||key==='futurekit'){
    ctx.fillStyle=s.light==='morning'?'#fffbda':'#ffd88e';
    ctx.beginPath();ctx.arc(.7*w,.20*h,.088*h,0,Math.PI*2);ctx.fill();
  }else if(key==='platefit'){
    const y=h*s.horizon/100;
    ctx.fillStyle='#8c9187';ctx.fillRect(0,y,w,h-y);
    ctx.fillStyle='#6d776e';
    for(let i=0;i<13;i++){
      const height=12+(i*67)%48;
      ctx.fillRect(w*i/13,y-height,w*.068,height);
    }
  }
}

function backdrop(ctx,w,h,photo){
  const scale=Math.max(w/photo.width,h/photo.height);
  const x=photo.width*scale,y=photo.height*scale;
  ctx.drawImage(photo,(w-x)/2,(h-y)/2,x,y);
}

function mark(ctx,w,h,trial,camera){
  const {key,settings:s}=trial;
  if(key==='vstage'){
    const px=w*s.lens/36/s.wall;
    const left=w/2-((camera.position.x*100)+s.width/2)*px;
    const right=left+s.width*px;
    const top=h/2-(s.roof-s.height)*px,floor=h/2+s.height*px;
    ctx.save();
    // The wall ends at the floor. The physical deck covers the lower rays.
    ctx.beginPath();ctx.rect(0,0,w,Math.min(h,floor));ctx.clip();
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(left,top,right-left,floor-top);ctx.clip('evenodd');
    ctx.fillStyle='#491527aa';ctx.fillRect(0,0,w,h);
    ctx.strokeStyle='#ffb5a5';ctx.lineWidth=2;
    ctx.beginPath();
    for(let x=-h;x<w;x+=18){ctx.moveTo(x,0);ctx.lineTo(x+h,h);}
    ctx.stroke();ctx.restore();
    ctx.strokeStyle='#8dffe6';ctx.lineWidth=2;
    ctx.strokeRect(left,top,right-left,floor-top);
  }
  if(key==='platefit'){
    const y=h*s.horizon/100,x=w*s.x/100,b=h*s.y/100;
    ctx.strokeStyle='#ffc078';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke();
    if(s.edge!=='none'){
      ctx.beginPath();ctx.moveTo(w*s.cut/100,0);ctx.lineTo(w*s.cut/100,h);ctx.stroke();
    }
    ctx.strokeStyle='#caffed';ctx.beginPath();ctx.arc(x,b,10,0,2*Math.PI);ctx.stroke();
  }
}

export function preview(){
  const camera=new T.PerspectiveCamera(40,16/9,.025,260);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  renderer.setSize(960,540,false);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;
  const cache=new Map();
  function paint(canvas,trial,frame,{far=false,silhouette=false,guides=false,photo=null}={}){
    if(renderer.getContext().isContextLost())throw new Error('3D view interrupted. Keep the settings and reopen this sheet.');
    const item=cache.get(trial);
    if(!item||item.silhouette!==silhouette){
      if(item){item.dispose();cache.delete(trial);}
      if(cache.size>=2){
        const oldest=cache.keys().next().value;
        cache.get(oldest).dispose();cache.delete(oldest);
      }
      cache.set(trial,{...build(trial,silhouette),silhouette});
      renderer.shadowMap.needsUpdate=true;
    }
    const {world}=cache.get(trial);
    const {at,rotation,yfov}=shot(T,trial,frame,far);
    camera.fov=yfov/radians;camera.position.set(...at);camera.quaternion.copy(rotation);
    camera.updateProjectionMatrix();
    renderer.render(world,camera);
    const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
    ctx.save();
    try{
      fill(ctx,w,h,trial,silhouette);
      if(photo)backdrop(ctx,w,h,photo);
      ctx.drawImage(renderer.domElement,0,0,w,h);
      const s=trial.settings;
      if(trial.key==='platefit'&&s.edge!=='none'){
        ctx.save();
        const x=w*s.cut/100;
        ctx.beginPath();ctx.rect(s.edge==='left'?0:x,0,s.edge==='left'?x:w-x,h);ctx.clip();
        if(photo)backdrop(ctx,w,h,photo);else fill(ctx,w,h,trial,false);
        ctx.restore();
      }
      if(guides)mark(ctx,w,h,trial,camera);
    }finally{ctx.restore();}
  }
  return {paint,dispose(){
    for(const obj of cache.values())obj.dispose();
    cache.clear();
    renderer.dispose();
  }};
}
