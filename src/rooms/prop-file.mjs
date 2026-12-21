// Read only the glTF 2 container headers and JSON. Never follow references,
// fetch textures, load an add-on or give the selected file to the Studio host.
const fail=()=>new Error('Choose a GLB exported from one selected prop. Enable Custom Properties and keep +Y Up.');
const bytes=async(file,start,n)=>{
  const data=await file.slice(start,start+n).arrayBuffer();
  if(data.byteLength!==n)throw fail();
  return new DataView(data);
};
const word=(view,index)=>view.getUint32(index*4,true);

async function read(file){
  if(!file||file.size<32||file.size>64*1024*1024)throw fail();
  const header=await bytes(file,0,20);
  const n=word(header,3);
  if(word(header,0)!==0x46546c67||word(header,1)!==2||word(header,2)!==file.size||
    !n||n>1024*1024||n%4||word(header,4)!==0x4e4f534a||n+28>=file.size)throw fail();
  const bin=await bytes(file,20+n,8);
  if(word(bin,1)!==0x004e4942||word(bin,0)%4||word(bin,0)+28+n!==file.size)throw fail();
  let model;
  try{model=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(file,20,n)));}
  catch{throw fail();}
  const one=v=>Array.isArray(v)&&v.length===1;
  const scene=model?.scenes?.[0],size=model?.buffers?.[0]?.byteLength;
  if(model?.asset?.version!=='2.0'||model?.scene!==0||!one(model.scenes)||!one(scene?.nodes)||scene.nodes[0]!==0||
    !one(model.nodes)||!one(model.meshes)||model.nodes[0]?.mesh!==0||!one(model.buffers)||
    !Number.isSafeInteger(size)||size<=0||Math.ceil(size/4)*4!==word(bin,0)||
    model.buffers[0].uri!==undefined||model.animations||model.skins||model.cameras)throw fail();
  return model.nodes[0];
}

const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
const clean=n=>Number(n.toFixed(4));
export async function placementFromGlb(file){
  const node=await read(file);
  const {translation:t=[0,0,0],rotation:q=[0,0,0,1],scale:s=[1,1,1],extras,name}=node;
  if(typeof name!=='string'||!/^([a-z]+)-[1-9]\d{0,2}$/u.test(name)||extras?.gamebrain_part!==name||
     typeof extras?.gamebrain_set!=='string'||!/^[0-9a-f]{64}$/u.test(extras.gamebrain_set)||
     node.children||node.matrix||node.skin!==undefined||node.camera!==undefined||
     !vector(q,4)||!vector(t,3)||!vector(s,3)||Math.max(Math.abs(t[0]),Math.abs(t[2]))>500)throw fail();
  if(Math.abs(t[1])>.00001||Math.abs(q[0])>.00001||Math.abs(q[2])>.00001||
     Math.abs(Math.hypot(...q)-1)>.00001||s.some(n=>Math.abs(n-1)>.00001))
    throw new Error('Keep the prop upright at floor height and at its original scale. Move in X and Y or rotate about Z in Blender.');
  // Rotation about Blender Z becomes rotation about +Y after glTF export.
  // The original layout heading is baked into the prop's vertex positions.
  const turn=clean(Math.atan2(2*q[1]*q[3],1-2*q[1]*q[1])*180/Math.PI);
  return {name,stamp:extras.gamebrain_set,east:clean(t[0]),north:clean(-t[2]),turn};
}
