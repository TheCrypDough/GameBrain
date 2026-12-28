import * as T from '../cast/three.module.js';
import {center,columns,height} from './track.mjs';
import {beaconAt,radius} from './physics.mjs';
import {skies} from './palette.mjs';

function skydome(p,night){
  const canvas=document.createElement('canvas');
  const w=canvas.width=2048,h=canvas.height=1024;
  const c=canvas.getContext('2d');
  const air=c.createLinearGradient(0,115,0,h*.54);
  for(const [at,tone] of [[0,p.upper],[.65,p.air],[1,p.low]])air.addColorStop(at,tone);
  c.fillStyle=air;c.fillRect(0,0,w,h);
  for(let i=0;i<(night?740:0);i++){
    c.fillStyle=i%5===0?'#ffffffaa':'#fff4d980';
    c.fillRect(i*31%w,35+(i*i*73+i)%415,i%4===0?2:1,1.6);
  }
  for(const x of [100,w/2+270]){
    const y=night?354:415;
    const g=c.createRadialGradient(x,y,6,x,y,152);
    g.addColorStop(0,'#fff5bd');g.addColorStop(.44,'#fff4cd55');g.addColorStop(1,'#ffddc100');
    c.fillStyle=g;c.fillRect(x-150,y-150,300,300);
    c.fillStyle=night?'#e4edff':'#fff3ca';c.beginPath();c.arc(x,y,x<500?44:23,0,Math.PI*2);c.fill();
    if(night){c.fillStyle=p.air;c.beginPath();c.arc(x+11,y-9,x<500?39:19,0,Math.PI*2);c.fill();}
  }
  for(let i=0;i<43;i++){
    const x=(37+i*233)%w,y=287+(i*i*7+i*47)%183;
    c.fillStyle=night?'#eeceff20':'#f5ffff60';
    c.beginPath();c.ellipse(x,y,34+i%5*13,2+i%4,.02,0,Math.PI*2);c.fill();
  }
  for(let j=0;j<3;j++){
    c.beginPath();c.moveTo(0,h);
    c.fillStyle=j===2?p.base:p.ridge;c.globalAlpha=[.52,.73,1][j];
    for(let x=0;x<=w;x+=16){
      const theta=x/w*Math.PI*2;
      const ridge=Math.max(0,Math.sin(theta*9+j*2)+Math.sin(theta*23+j)+Math.cos(theta*39+j*2)*.46);
      c.lineTo(x,526+j*9-ridge*(38-j*7));
    }
    c.lineTo(w,h);c.closePath();c.fill();
  }
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.SphereGeometry(64,48,24),new T.MeshBasicMaterial({map:tex,side:T.BackSide,fog:false,depthWrite:false}));
  mesh.renderOrder=-2;
  return mesh;
}

function yard(root,w,p){
  // Batch the static geometry by finish. Keep the sight and collision
  // envelope identical to the simple axis-aligned volumes in physics.
  const batches=new Map();
  function box(color,x,y,z,width,depth,tall,lit=false){
    const key=color+lit;
    if(!batches.has(key))batches.set(key,{color,lit,transforms:[]});
    const m=new T.Matrix4().makeScale(width,tall,depth);
    m.setPosition(x,z,y);batches.get(key).transforms.push(m);
  }
  box(p.water,12,7,-.42,96,80,.1,true);
  box(p.base,12,7,-.18,24,14,.32);
  for(let y=0;y<height;y++)for(let x=0;x<columns;x++){
    const u=x+.5,v=y+.5;
    box((x+y)%3===0?p.deck:p.floor,u,v,-.015,.984,.984,.03);
    for(const i of [-.44,.44])box(p.rim,u+i,v-.39,.0015,.038,.05,.003);
    if((x*y+2*x+y)%11===2)for(const i of [-.1,0,.1])box(p.rim,u+i,v+.29,.001,.043,.19,.003);
    if(y===7&&x%2===1)box(p.edge,u,v,.002,.38,.045,.003,true);
  }
  for(const block of w.blocks){
    const {x,y,height:h}=block,u=x+.5,v=y+.5,low=h<1;
    box(p.dark,u,v,h*.5,.992,.992,h);
    box(low?p.stripe:p.paint,u,v,h*.5+.035,.994,.994,h-.115);
    box(low?p.paint:p.stripe,u,v,h*.79,.999,.999,low?.055:.13);
    box(p.dark,u,v,.075,1,1,.15);
    if(!low){
      box(p.rim,u,v,1.493,.88,.88,.014);
      for(const i of [-1,1]){
        box(p.dark,u+.491*i,v,1,.018,.43,.08);
        box(p.edge,u+.495*i,v,1,.011,.25,.027,true);
        box(p.dark,u,v+.491*i,1,.43,.018,.08);
        box(p.edge,u,v+.495*i,1,.25,.011,.027,true);
        for(const j of [-1,1])box(p.rim,u+.461*i,v+.461*j,.61,.078,.078,.91);
      }
    }
  }
  for(const side of [0,1]){
    for(const k of [-.02,columns+.02]){
      const shift=side&&k>1?height+.02:k;
      const span=side?columns:height;
      const rail=(color,at,z,len,thick,tall,lit)=>box(color,side?at:shift,side?shift:at,z,side?len:thick,side?thick:len,tall,lit);
      rail(p.dark,span/2,.08,span,.14,.18);
      rail(p.edge,span/2,.35,span,.048,.044,true);
      for(let i=0;i<=span;i+=2)rail(p.paint,i,.2,.13,.15,.5);
    }
  }
  // The skyline sits outside the arena.
  for(let i=0;i<44;i++){
    const a=i*.83,d=18+i%7*1.75,x=12+d*Math.sin(a),y=7+d*Math.cos(a),h=1.2+(i*3.1)%6;
    box(p.ridge,x,y,h/2-1,1+i%3*.53,1.2,h);
    box(p.edge,x,y,h-.88,.13,.13,.22,true);
    if(i%3===0){
      box(p.stripe,x,y,h-1.48,1.05,1.24,.24);
      box(p.dark,x,y,h-.32,.13,.13,1.5);
    }
  }
  const geometry=new T.BoxGeometry(1,1,1);
  for(const {color,lit,transforms} of batches.values()){
    const material=lit?new T.MeshBasicMaterial({color}):new T.MeshLambertMaterial({color});
    const items=new T.InstancedMesh(geometry,material,transforms.length);
    transforms.forEach((matrix,i)=>items.setMatrixAt(i,matrix));
    items.castShadow=!lit;items.receiveShadow=!lit;
    root.add(items);
  }
}
function portal(root,world,p){
  const node=new T.Group(),exit=center(world.gate);
  const lamp=new T.MeshBasicMaterial({color:p.rim});
  const base=new T.Mesh(new T.CylinderGeometry(.47,.49,.06,36),new T.MeshLambertMaterial({color:p.dark}));
  node.add(base);
  const torus=new T.TorusGeometry(.41,.028,8,48);
  for(const h of [.08,.95]){
    const hoop=new T.Mesh(torus,lamp);
    hoop.position.y=h;hoop.rotation.x=Math.PI/2;
    node.add(hoop);
  }
  for(let i=0;i<6;i++){
    const rod=new T.Mesh(new T.CylinderGeometry(.012,.012,.89,6),lamp);
    rod.position.set(Math.cos(i*Math.PI/3)*.41,.51,Math.sin(i*Math.PI/3)*.41);node.add(rod);
  }
  node.position.set(exit.x,0,exit.y);root.add(node);
  return active=>lamp.color.set(active?p.lit:p.rim);
}
function build(root,w,p,night){
  const dome=skydome(p,night);
  root.add(dome);
  root.fog=new T.FogExp2(p.air,.025);
  root.add(new T.HemisphereLight(0xfff8ed,0x6494c5,1.98));
  const sun=new T.DirectionalLight(0xffebbd,2.25);
  sun.position.set(20,17,-4);sun.target.position.set(12,0,7);
  sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-15,right:15,top:15,bottom:-15,near:1,far:46});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.mapSize.set(1024,1024);
  sun.shadow.normalBias=.012;sun.shadow.bias=-.00014;
  root.add(sun,sun.target);
  yard(root,w,p);
  const exit=portal(root,w,p);
  const ball=new T.SphereGeometry(radius,20,16);
  const circle=new T.TorusGeometry(radius*.73,.019,8,34);
  const line=new T.MeshBasicMaterial({color:'#fff6c5'});
  const cap=new T.MeshBasicMaterial({color:p.lit});
  const skin=new T.MeshLambertMaterial({color:p.flash,emissive:'#cc4100',emissiveIntensity:.35});
  const icons=w.beacons.map(b=>{
    const body=new T.Group();
    body.add(new T.Mesh(ball,skin));
    const front=new T.Mesh(circle,line);
    front.position.z=.18;body.add(front);
    const dot=new T.Mesh(new T.CircleGeometry(.064,22),line);
    dot.position.z=.251;body.add(dot);
    const pad=new T.Mesh(new T.CylinderGeometry(.22,.28,.055,14),new T.MeshLambertMaterial({color:p.dark}));
    pad.position.set(b.x,.028,b.y);
    const rim=new T.Mesh(circle,cap);
    rim.position.set(b.x,.063,b.y);rim.rotation.x=-Math.PI/2;
    root.add(body,pad,rim);
    return {body,b,rim};
  });
  return (r,camera)=>{
    dome.position.copy(camera.position);
    for(const {body,b,rim} of icons){
      const v=beaconAt(r,b);
      body.visible=!r.lit.has(b.k);rim.visible=!body.visible;
      if(!body.visible)continue;
      body.position.set(v.x,v.z,v.y);
      body.quaternion.copy(camera.quaternion);
    }
    exit(r.lit.size===w.total);
  };
}

function dispose(root){
  const resources=new Set();
  root.traverse(node=>{
    if(node.geometry)resources.add(node.geometry);
    if(node.shadow)resources.add(node.shadow);
    if(node.material){resources.add(node.material);if(node.material.map)resources.add(node.material.map);}
    if(node.isInstancedMesh)resources.add(node);
  });
  for(const item of resources)item.dispose();
}

export function scene(canvas){
  const gl=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'low-power'});
  const camera=new T.PerspectiveCamera(70,960/560,.03,100);
  gl.setSize(960,560,false);
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap;
  gl.shadowMap.autoUpdate=false;
  let root,world,render;
  function close(){
    if(root)dispose(root);
    root=world=render=null;
    gl.renderLists.dispose();
  }
  function draw(r){
    if(r.world!==world){
      close();
      world=r.world;
      root=new T.Scene();
      gl.shadowMap.needsUpdate=true;
      camera.fov=r.data.fov;camera.updateProjectionMatrix();
      render=build(root,world,skies[r.data.theme],r.data.theme==='Eclipse');
    }
    camera.position.set(r.x,r.eye,r.y);
    camera.rotation.set(r.pitch,-Math.PI/2-r.yaw,0,'YXZ');
    render(r,camera);
    gl.render(root,camera);
  }
  return {draw,close,dispose(){close();gl.dispose();}};
}
