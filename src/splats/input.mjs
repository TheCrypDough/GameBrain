// Optional PLY harmonics must be complete, finite, channel-major float sets.
// Other scalar fields are skipped by width. No payload, comment or filename
// is evaluated or used to resolve a file or URL.
export const fileLimit=64*1024*1024;
export const drawLimit=120000;
export const maxCount=1_500_000;
const widths={float:4,float32:4,uchar:1,uint8:1,char:1,short:2,ushort:2,int:4,uint:4,double:8};
const names=['x','y','z','scale_0','scale_1','scale_2','rot_1','rot_2','rot_3','rot_0','f_dc_0','f_dc_1','f_dc_2','opacity'];
const invalid=()=>new Error('Choose a standard .splat or a binary little-endian 3D Gaussian PLY with float position, scale, rotation, DC color and opacity.');
const damaged=()=>new Error('The capture has an invalid position, scale, orientation, color or opacity. Check the source export.');
function header(bytes) {
  const end=Math.min(32768,bytes.length);
  const tag=bytes.subarray(0,end).indexOf('\nend_header');
  if(tag<0)throw invalid();
  const start=tag+11, suffix=bytes[start]===13?2:1;
  if(bytes[start+suffix-1]!==10)throw invalid();
  const lines=bytes.subarray(0,tag).toString('utf8').replaceAll('\r','').split('\n')
    .filter(s=>!/^(?:comment|obj_info)(?: |$)/u.test(s));
  const count=Number(/^element vertex ([1-9]\d{0,6})$/u.exec(lines[2])?.[1]);
  if(lines[0]!=='ply'||lines[1]!=='format binary_little_endian 1.0'||!Number.isSafeInteger(count)||count>maxCount)throw invalid();
  const keys=new Map();
  let stride=0,directional=false;
  for(const line of lines.slice(3)) {
    const match=/^property (\w+) (\w+)$/u.exec(line.trim());
    if(!match)throw invalid();
    const [,type,key]=match;
    if(keys.has(key)||!Object.hasOwn(widths,type)||keys.size>=160)throw invalid();
    if(/^f_rest_\d+$/u.test(key))directional=true;
    keys.set(key,{offset:stride,type});
    stride+=widths[type];
  }
  const offsets=names.map(name=>{
    const property=keys.get(name);
    if(!property||!['float32','float'].includes(property.type))throw invalid();
    return property.offset;
  });
  const rest=[...keys.keys()].filter(k=>/^f_rest_\d+$/u.test(k)).length;
  const found=[1,2,3].find(n=>3*((n+1)**2-1)===rest);
  const channels=Array.from({length:found?rest:0},(_,i)=>keys.get('f_rest_'+i));
  const bands=found&&channels.every(s=>s&&['float32','float'].includes(s.type))?found:0;
  return {start:start+suffix,stride,count,offsets,directional,bands,extra:bands?channels.map(p=>p.offset):[]};
}

export function decode(bytes,filename) {
  if(!Buffer.isBuffer(bytes)||bytes.length===0||bytes.length>fileLimit)throw invalid();
  const raw=/\.splat$/iu.test(filename);
  if(!raw&&!/\.ply$/iu.test(filename))throw invalid();
  const {start,stride,count,offsets,directional,bands=0,extra}=raw?
    {start:0,stride:32,count:bytes.length/32,directional:false}:header(bytes);
  if(!Number.isSafeInteger(count)||count<1||count>maxCount||start+count*stride!==bytes.length)throw invalid();
  const used=Math.min(count,drawLimit);
  const points=new Float32Array(used*14);
  const coeffs=(bands+1)**2;
  let color=bands?new Float32Array(used*3*coeffs):undefined;
  const row=new Float64Array(14);
  let target=0,visible=0;
  const f=(source,index)=>bytes.readFloatLE(source+offsets[index]);
  for(let i=0,base=start;i<count;i++,base+=stride){
    if(raw) {
      for(let k=0;k<6;k++)row[k]=bytes.readFloatLE(base+k*4);
      // Stored quaternion is w,x,y,z. Keep x,y,z,w for the viewer.
      for(let k=0;k<4;k++) {
        row[k+6]=(bytes[base+28+((k+1)%4)]-128)/128;
        row[k+10]=bytes[base+24+k]/255;
      }
    }else{
      for(let k=0;k<3;k++){
        row[k]=f(base,k);
        const log=f(base,k+3);
        if(!Number.isFinite(log))throw damaged();
        row[k+3]=Math.exp(log);
        const color=f(base,k+10);
        if(!Number.isFinite(color))throw damaged();
        row[k+10]=Math.max(0,Math.min(1,.5+.28209479177387814*color));
      }
      for(let k=6;k<10;k++)row[k]=f(base,k);
      const opacity=f(base,13);
      if(!Number.isFinite(opacity))throw damaged();
      row[13]=1/(1+Math.exp(-opacity));
    }
    const length=Math.hypot(row[6],row[7],row[8],row[9]);
    if(!Number.isFinite(length)||length<1e-8)throw damaged();
    for(let k=0;k<3;k++)if(!Number.isFinite(row[k])||Math.abs(row[k])>1e8||
      !(row[k+3]>=1e-12&&row[k+3]<=1e6))throw damaged();
    // One unusable optional channel falls back to the original constant-color
    // preview. Older pinned walks must still open with their original colors.
    const sampled=i===Math.floor((target+.5)*count/used);
    if(color){
      for(let j=0;j<extra.length;j++){
        const value=bytes.readFloatLE(base+extra[j]);
        if(!Number.isFinite(value)||Math.abs(value)>1e4){color=undefined;break;}
        if(sampled){
          const k=j%(coeffs-1)+1,c=Math.floor(j/(coeffs-1));
          color[3*(target*coeffs+k)+c]=value;
        }
      }
      if(sampled&&color)for(let c=0;c<3;c++){
        const value=f(base,10+c);
        if(Math.abs(value)>1e4){color=undefined;break;}
        color[target*coeffs*3+c]=.5+.28209479177387814*value;
      }
    }
    // Validate all records, even those outside the deterministic sample.
    if(!sampled)continue;
    for(let k=6;k<10;k++)row[k]/=length;
    points.set(row,14*target++);
    if(row[13]>=.01)visible++;
  }
  if(!visible || target!==used)throw new Error('No visible points remain. Check opacity in the source capture.');
  return {points,count,directional,degree:color?bands:0,...(color&&{color})};
}
