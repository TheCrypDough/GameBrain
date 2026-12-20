import * as T from './vendor/three.module.js';
import {randomFrom} from './rules.mjs';

// Bake the small solid parts into two batches per moving object. Keep the
// lit stonework and flat lamp glass separate without a draw call per window.
const shapes=new Map();
function shape(type,n=8,ratio=1){
  const key=[type,n,ratio].join('|');
  if(!shapes.has(key)){
    const geometry=type==='box'?new T.BoxGeometry():type==='gem'?new T.IcosahedronGeometry(1,0):
      type==='ring'?new T.TorusGeometry(1,ratio,6,n):new T.CylinderGeometry(ratio,1,1,n);
    const raw=geometry.index?geometry.toNonIndexed():geometry;
    raw.computeVertexNormals();
    shapes.set(key,raw.getAttribute('position').array);
    geometry.dispose();raw.dispose();
  }
  return shapes.get(key);
}
function sculpt(){
  const pieces=[{positions:[],colors:[]},{positions:[],colors:[]}];
  const v=new T.Vector3(),q=new T.Quaternion(),rot=new T.Euler(),color=new T.Color();
  function shapeAt(points,c,x,y,z,w,h,d,turn=[0,0,0],lamp=false){
    const part=pieces[Number(lamp)];
    q.setFromEuler(rot.set(...turn));
    color.set(c);
    for(let i=0;i<points.length;i+=3){
      v.set(points[i]*w,points[i+1]*h,points[i+2]*d).applyQuaternion(q);
      part.positions.push(v.x+x,v.y+y,v.z+z);
      part.colors.push(color.r,color.g,color.b);
    }
  }
  const box=(...args)=>shapeAt(shape('box'),...args);
  const rock=(...args)=>shapeAt(shape('gem'),...args);
  function tower(c,x,y,z,r,h,ratio=1,n=10,lit=false){
    shapeAt(shape('tower',n,ratio),c,x,y,z,r,h,r,undefined,lit);
  }
  function hoop(c,x,y,z,r,turn,lit=false,depth=.045){
    shapeAt(shape('ring',28,depth),c,x,y,z,r,r,r,turn,lit);
  }
  function mesh(){
    const group=new T.Group();
    pieces.forEach((part,index)=>{
      if(!part.positions.length)return;
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(part.positions,3));
      g.setAttribute('color',new T.Float32BufferAttribute(part.colors,3));
      g.computeVertexNormals();
      const material=index?new T.MeshBasicMaterial({vertexColors:true}):
        new T.MeshStandardMaterial({vertexColors:true,roughness:.78,metalness:.08,flatShading:true});
      group.add(new T.Mesh(g,material));
    });
    return group;
  }
  return {box,rock,tower,hoop,mesh};
}

const iron='#274057',slate='#344b63',white='#f1dab0',bronze='#c47d45',copper='#438780',tile='#bf4a32',gold='#ffcd65';
const pi=Math.PI,flat=[pi*.5,0,0];

function pine(b,x,y,z,h){
  b.tower('#514443',x,y+h*.22,z,h*.047,h*.44,.55,5);
  for(let i=0;i<3;i++)b.tower(['#163d45','#24605b','#387d6d'][i],x,y+h*(.41+.18*i),z,h*(.29-.043*i),.5*h,0,6);
}
function hut(b,x,z,h,roof,scale=1){
  const w=.88*scale,d=.87*scale;
  b.box(white,x,h+.41*scale,z,w,.82*scale,d);
  b.box(slate,x,h+.08*scale,z,w*1.05,.19*scale,d*1.04);
  for(const side of [-1,1]){
    b.box(roof,x+.265*scale*side,h+.94*scale,z,.76*scale,.13*scale,d*1.35,[0,0,-.62*side]);
    b.box(iron,x+.214*side*scale,h+.5*scale,z+d*.505,.23*scale,.38*scale,.035*scale);
    b.box('#ffd879',x+.214*side*scale,h+.5*scale,z+d*.535,.16*scale,.3*scale,.036*scale,undefined,true);
    b.box(iron,x+w*.502*side,h+.46*scale,z,.03*scale,.5*scale,.33*scale);
  }
  b.box(bronze,x+w*.29,h+.95*scale,z-.21*scale,.165*scale,.69*scale,.165*scale);
  b.box(iron,x+w*.29,h+1.29*scale,z-.21*scale,.22*scale,.12*scale,.22*scale);
}
function island(b,rng,radius){
  b.tower(slate,0,-.25,0,radius,1.65,.77,10);
  b.tower('#73967b',0,.55,0,radius*.81,.19,.94,11);
  for(let i=0;i<27;i++){
    const a=i*2.4,r=radius*(.74+.27*rng()),y=.17+rng()*.28;
    const x=Math.sin(a)*r,z=Math.cos(a)*r;
    b.rock([iron,'#486281','#495b6c','#64768b'][i%4],x,y-.34,z,
      .29+rng()*.44,.31+rng()*.55,.46,[rng(),a,rng()*.5]);
    if(i%2===0)b.rock('#87cccc',x*1.32,.018,z*1.29,.22,.05,.06,[0,a,0]);
  }
  b.hoop('#88d0c3',0,.04,0,radius*1.25,flat,false,.009);
  for(let i=0;i<11;i++){
    const a=i*2.4,r=radius*(.42+rng()*.34);
    if(Math.cos(a)<.41)pine(b,Math.sin(a)*r,.59,Math.cos(a)*r,.48+rng()*.98);
  }
  for(let i=0;i<10;i++)b.box(i%2?'#b07651':'#cf9b70',0,.45-i*.013,.9+i*.128,.68,.12,.115);
  for(const x of [-.32,.32])for(const z of [1.1,1.6,2.06])b.tower('#714832',x,.25,z,.06,.65,.92,6);
}

export function islandSet(seed,slot){
  const b=sculpt(),rng=randomFrom(seed+slot*9001);
  island(b,rng,slot===0?1.85:1.51);
  if(slot===0){
    hut(b,-.49,.18,.66,tile);
    hut(b,.54,.04,.66,copper,.8);
    hut(b,-.36,-.7,.66,slate,.69);
    b.tower('#d99d5b',.49,1.57,-.62,.29,1.85,.8,6);
    b.tower(iron,.49,2.51,-.62,.43,.67,0,6);
    b.tower(gold,.49,2.16,-.62,.248,.24,.97,6,true);
    for(const x of [-.28,.28])b.tower(bronze,x,.79,1.17,.045,.8,1,6);
    b.box(tile,0,1.1,1.17,.83,.18,.1);
    b.box('#fff5bc',0,1.11,1.23,.39,.06,.02,undefined,true);
  }else{
    const roof=slot===1?tile:copper;
    b.tower(iron,0,.79,0,.72,.31,.83,9);
    b.tower(white,0,1.62,0,.49,1.79,.66,12);
    for(let i=0;i<3;i++)b.tower(roof,0,1.13+i*.57,0,.49-.046*i,.205,.94,12);
    b.tower(iron,0,2.53,0,.57,.17,.95,12);
    b.tower('#244b51',0,2.84,0,.355,.58,.98,8);
    for(let i=0;i<8;i++){
      const a=i*pi/4;
      b.tower(bronze,.39*Math.cos(a),2.85,.39*Math.sin(a),.034,.61,.9,5);
    }
    b.tower(roof,0,3.32,0,.6,.51,.05,8);
    b.tower(gold,0,3.7,0,.051,.42,.5,6);
    hut(b,.61,.41,.62,roof,.6);
    b.box(iron,0,1.27,.47,.24,.58,.13);
    b.box('#f8c67f',0,1.32,.54,.13,.35,.05,undefined,true);
    b.hoop(bronze,0,2.62,0,.58,flat,false,.04);
  }
  return b.mesh();
}
export function lamp(){
  const b=sculpt();
  b.tower('#ffed99',0,2.87,0,.375,.49,1,8,true);
  for(let i=0;i<3;i++)b.hoop('#f8d779',0,2.88,0,.6+.14*i,flat,true,.018);
  return b.mesh();
}
export function dome(){
  const b=sculpt();
  b.tower(iron,0,.12,0,2,.48,.87,16);
  b.tower(bronze,0,.4,0,1.78,.14,.97,16);
  b.tower('#315365',0,1.21,0,1.28,1.68,1,16);
  for(let i=0;i<16;i++){
    const angle=i*pi/8,x=Math.cos(angle),z=Math.sin(angle);
    b.tower(white,x*1.42,1.19,z*1.42,.136,1.57,.77,7);
    b.tower(bronze,x*1.42,1.9,z*1.42,.188,.14,1,7);
    b.box('#ffc862',x*1.26,1.27,z*1.26,.15,1.05,.15,[0,-angle,0],true);
  }
  b.tower(white,0,2.1,0,1.69,.25,.96,16);
  b.tower(bronze,0,2.29,0,1.59,.17,.97,16);
  for(let j=0;j<6;j++){
    const angle=j*pi/12,next=(j+1)*pi/12;
    const h=1.6*(Math.sin(next)-Math.sin(angle));
    b.tower(j===5?bronze:copper,0,2.33+Math.sin(angle)*1.6+h/2,0,
      1.5*Math.cos(angle),h,Math.cos(next)/Math.cos(angle),16);
  }
  b.tower(gold,0,4.07,0,.15,.47,.45,6,true);
  b.hoop(gold,0,3.3,0,1.83,[0,.29,.25],true,.018);
  b.hoop(bronze,0,3.3,0,1.98,[.7,-.36,.16],false,.023);
  return b.mesh();
}
export function skiff(slot){
  const b=sculpt(),coat=slot?'#1aa797':'#f69441',flag=slot?'#6affdf':'#ffbb4f';
  for(let i=0;i<3;i++){
    b.box([iron,coat,white][i],0,.06+i*.105,.08,.49+i*.08,.15,1.08+i*.13);
    b.rock([iron,coat,white][i],0,.055+i*.1,-.42,.32+i*.065,.13,.5);
  }
  b.box('#8e5942',0,.34,.07,.62,.07,1.2);
  b.box(coat,0,.55,.17,.53,.42,.51);
  b.box('#1b3e50',0,.62,.17,.54,.2,.54);
  b.box('#ffe398',0,.62,.45,.25,.12,.03,undefined,true);
  b.box(white,0,.79,.17,.63,.096,.56);
  b.tower(iron,0,.94,-.26,.032,1.2,.8,5);
  b.box(flag,.18,1.39,-.25,.41,.23,.04,[.06,-.32,-.15],true);
  b.tower(gold,0,1.57,-.26,.066,.11,.78,5,true);
  b.hoop(flag,0,.075,0,1.04,flat,true,.018);
  return b.mesh();
}
export function horizon(seed){
  const b=sculpt(),rng=randomFrom(seed+12);
  for(let i=0;i<68;i++){
    const angle=(rng()-.5)*pi*1.46,r=23+rng()*26,h=2+rng()*4.5;
    if(Math.abs(angle-.23)<.21)continue;
    b.rock(i%2?'#416177':'#59727e',Math.sin(angle)*r,-2.5,-Math.cos(angle)*r,2+rng()*5,h,4,[.2,angle,.22]);
  }
  return b.mesh();
}
