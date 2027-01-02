import * as T from '../cast/three.module.js';
import {lineAt} from './rally.mjs';

// Tapered cross sections along the local Z axis. The nose faces -Z.
function shell(rings){
  const points=[];
  const polygon=[[.54,1],[1,.36],[1,-.36],[.5,-1],[-.5,-1],[-1,-.36],[-1,.36],[-.54,1]];
  const ring=([z,x,y,w,h])=>polygon.map(([u,v])=>[x+u*w,y+v*h,z]);
  const profiles=rings.map(ring);
  for(let j=1;j<profiles.length;j++){
    const a=profiles[j-1],b=profiles[j];
    for(let i=0;i<8;i++){
      const k=(i+1)%8;
      points.push(...a[i],...b[i],...b[k],...a[i],...b[k],...a[k]);
    }
  }
  for(const cap of [profiles[0],profiles.at(-1).slice().reverse()])
    for(let i=1;i<7;i++)points.push(...cap[0],...cap[i],...cap[i+1]);
  const mesh=new T.BufferGeometry();
  mesh.setAttribute('position',new T.Float32BufferAttribute(points,3));
  mesh.computeVertexNormals();
  return mesh;
}

export function rallyModel(world,course){
  const root=new T.Group(),body=new T.Group(),sun=new T.DirectionalLight(0xffe6bc,2.2);
  const sky=new T.HemisphereLight(0xe5efff,0x857e79,1.5);
  const box=new T.BoxGeometry(1,1,1),materials=new Map(),jets=[];
  const paint=(color,glow=false)=>{
    const key=color+(glow?' glow':'');
    if(!materials.has(key))materials.set(key,glow?new T.MeshBasicMaterial({color}):
      new T.MeshStandardMaterial({color,roughness:.39,metalness:.16,flatShading:true}));
    return materials.get(key);
  };
  const white=paint(0xffe7c9),red=paint(0xe04c19),black=paint(0x13202d),glass=paint(0x1a4054);
  const lamp=paint(0x63fff1,true),tail=paint(0xff301a,true),bright=paint(0xffffe7,true);
  function add(parent,geometry,material,x=0,y=0,z=0){
    const part=new T.Mesh(geometry,material);
    part.position.set(x,y,z);
    parent.add(part);
    return part;
  }
  function bar(parent,material,x,y,z,w,h,d){
    const part=add(parent,box,material,x,y,z);
    part.scale.set(w,h,d);
    return part;
  }

  // Center keel, wraparound canopy and twin outboard lift nacelles.
  root.add(body,sun,sky);
  world.add(root);
  add(body,shell([[-2.68,0,.03,.18,.08],[-.84,0,.04,.86,.35],[.94,0,0,1.14,.5],[1.94,0,.02,.77,.33]]),white);
  add(body,shell([[-1.54,0,.23,.15,.05],[-.1,0,.53,.61,.4],[.68,0,.5,.62,.38],[1.45,0,.33,.44,.14]]),glass);
  add(body,shell([[-1.75,0,-.1,.25,.16],[.3,0,-.2,1.34,.22],[2,0,-.2,.82,.19]]),black);
  bar(body,black,0,.12,1.94,1.55,.28,.14);
  bar(body,tail,0,.19,2.025,1.21,.055,.035);
  for(const side of [-1,1]){
    const x=1.19*side;
    add(body,shell([[-1.9,side*.76,.05,.1,.06],[-.32,x,.14,.28,.31],
      [1.18,x,.19,.37,.42],[1.97,x,.23,.29,.32]]),red);
    bar(body,white,x,.6,1.17,.21,.065,.61);
    bar(body,black,side*1.46,.67,1.57,.09,.95,.68).rotation.x=.42;
    bar(body,red,side*1.46,1.11,1.77,.12,.12,.72).rotation.x=.42;
    bar(body,black,x,.19,2,.51,.42,.17);
    bar(body,lamp,x,.2,2.1,.38,.26,.12);
    bar(body,bright,x,.2,2.17,.22,.14,.05);
    bar(body,tail,x,.5,2.016,.44,.05,.05);
    const glow=paint(0x4de9ff,true);
    glow.transparent=true;
    glow.depthWrite=false;
    glow.opacity=.37;
    const jet=add(body,new T.ConeGeometry(.185,1,8),glow,x,.2,2.2);
    jet.rotation.x=Math.PI/2;
    jets.push(jet);
    for(let i=0;i<4;i++)bar(body,black,side*.39,.48-i*.027,1.28+i*.13,.52,.06,.07);
  }
  const shadow=add(root,new T.PlaneGeometry(4.8,6.4),new T.ShaderMaterial({
    transparent:true,depthWrite:false,vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader:'varying vec2 v;void main(){vec2 d=v-.5;gl_FragColor=vec4(.02,.04,.08,.47*exp(-13.*dot(d,d)));}'
  }));
  const active=paint(0xffbf4a,true),waiting=paint(0x88c5d4,true),done=paint(0x5c817a);
  const route=new T.Group();
  root.add(route);
  const gates=course.gates.map(p=>{
    const gate=new T.Group(),lights=[];
    gate.position.set(p.east,0,-p.north);
    gate.rotation.y=Math.PI/2-p.angle;
    route.add(gate);
    const height=offset=>course.floor(p.east+Math.sin(p.angle)*offset,p.north+Math.cos(p.angle)*offset);
    const w=course.width;
    const top=Math.max(...Array.from({length:13},(_,i)=>height(w*(i/6-1))))+8.5;
    for(const side of [-1,1]){
      const x=side*(w+.36),base=height(x)-1.4,h=top-base;
      bar(gate,black,x,base+h/2,0,.84,h,.92);
      lights.push(bar(gate,waiting,x-side*.43,base+h/2,0,.19,h,.95));
      for(let i=0;i<3;i++)lights.push(bar(gate,waiting,x,top-1.4-i*.66,0,.92,.28,1));
      const arrow=bar(gate,waiting,side*.87,top-1.32,.1,2.28,.42,.52);
      arrow.rotation.z=side*.54;
      lights.push(arrow);
    }
    bar(gate,black,0,top,0,w*2+1.6,.82,1);
    lights.push(bar(gate,waiting,0,top-.44,0,w*2+.8,.23,1));
    return lights;
  });
  // A pair of low posts at regular intervals outlines the racing line.
  const posts=new T.InstancedMesh(box,waiting,96);
  const matrix=new T.Matrix4();
  for(let i=0;i<96;i++){
    const a=(Math.floor(i/2)+.5)*Math.PI/24;
    const p=lineAt(a),d=(i%2?1:-1)*(course.width+1);
    const x=p.east+Math.sin(a)*d,y=p.north+Math.cos(a)*d;
    matrix.makeScale(.24,1.95,.24).setPosition(x,course.floor(x,y)+.74,-y);
    posts.setMatrixAt(i,matrix);
  }
  route.add(posts);
  return {
    draw({ride:r,courseVisible=true},u){
      route.visible=courseVisible;
      const {east,north,up,heading}=r;
      body.position.set(east,up,-north);
      body.rotation.set(r.tilt,-heading,r.roll,'YXZ');
      shadow.position.set(east,course.floor(east,north)+.12,-north);
      shadow.rotation.set(-Math.PI/2,-heading,0,'YXZ');
      sun.position.copy(u.sun.value);
      sun.intensity=2.3*u.energy.value;
      sky.intensity=1.1+u.energy.value;
      for(const jet of jets){
        jet.scale.y=.14+Math.max(0,r.speed)*(r.boost?.066:.027);
        jet.position.z=2.18+jet.scale.y/2;
      }
      gates.forEach((lights,i)=>{
        const paint=i===r.next?active:i<r.next?done:waiting;
        for(const item of lights)item.material=paint;
      });
    },
    dispose(){
      const resources=new Set([shadow.material,...materials.values()]);
      root.traverse(item=>{if(item.geometry)resources.add(item.geometry);});
      posts.dispose();
      for(const item of resources)item.dispose();
      world.remove(root);
    }
  };
}
