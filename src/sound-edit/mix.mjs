// A sound edit lives on one picture clock. Project at sample boundaries
// once, even when 48,000 does not divide evenly by the frame rate.
export const hz=48000,maxTime=30,maxTracks=8;
export const stems=['Dialogue','Pickup','Foley','Atmosphere','Effects','Score'];
export const samples=(frame,fps)=>Math.round(frame*hz/fps);
export const minutes=t=>Math.floor(t/60)+':'+String((t%60).toFixed(3)).padStart(6,'0');
export const limit=(n,a,b)=>Math.min(b,Math.max(a,n));
export function startEdit(){
  return {fps:24,frames:144,tracks:[]};
}
export function track(kind,at=0){
  return {kind,caption:'',at,in:0,length:0,inFade:0,outFade:0,level:-6,mute:false,
    spatial:kind==='Foley'||kind==='Effects',from:[-1,1],to:[1,1],move:false,wall:0,endWall:0};
}

const integer=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
const point=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=-10&&n<=10);
export const validCaption=v=>typeof v==='string'&&v.length<=120&&v.isWellFormed()&&!/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(v);
const shape=(o,spec)=>o&&typeof o==='object'&&!Array.isArray(o)
  &&Object.keys(o).length===Object.keys(spec).length&&Object.keys(spec).every(k=>Object.hasOwn(o,k));
export function validate(scene){
  if(!shape(scene,startEdit())||!integer(scene.fps,1,60)||!integer(scene.frames,1,scene.fps*maxTime)||
     !Array.isArray(scene.tracks)||scene.tracks.length>maxTracks)throw new Error('Set a picture rate from 1 to 60 fps and a length of up to 30 seconds.');
  const valid=v=>integer(v,0,scene.fps*maxTime);
  for(const row of scene.tracks){
    if(!shape(row,track(''))||!stems.includes(row.kind)||!validCaption(row.caption)||!integer(row.at,0,scene.frames-1)||
        !valid(row.in)||!valid(row.length)||!valid(row.inFade)||!valid(row.outFade)||
        !integer(row.level,-60,12)||!point(row.from)||!point(row.to)||!integer(row.wall,0,100)||!integer(row.endWall,0,100)||
        [row.mute,row.spatial,row.move].some(v=>typeof v!=='boolean'))
      throw new Error('Check the start, length, level and positions of each sound.');
  }
  return scene;
}
export function interval(scene,index,source){
  const {fps,frames}=scene,t=scene.tracks[index];
  const at=samples(t.at,fps),skip=samples(t.in,fps);
  const stop=samples(Math.min(frames,t.length?t.at+t.length:frames),fps);
  const length=Math.min(stop-at,source.length-skip);
  if(length<=0)throw new Error('Move the trim on track '+(index+1)+' inside this recording.');
  return {at,skip,length,end:at+length,fadeIn:Math.min(length,samples(t.inFade,fps)),
    fadeOut:Math.min(length,samples(t.outFade,fps)),truncated:skip+length<source.length};
}
export function editClock(scene,key,value){
  const {fps,frames}=scene;
  const rate=key==='fps'?value:fps;
  const count=key==='fps'?Math.max(1,Math.round(frames*rate/fps)):value;
  const time=n=>n?Math.max(1,Math.round(n*rate/fps)):0;
  const tracks=scene.tracks.map(t=>({...t,at:Math.round(t.at*rate/fps),in:Math.round(t.in*rate/fps),
    length:time(t.length),inFade:time(t.inFade),outFade:time(t.outFade)}));
  if(tracks.some(t=>t.at>=count))throw new Error('An event would start after the end. Move that sound earlier first.');
  return validate({fps:rate,frames:count,tracks});
}

// Listener at the origin facing up. Interpolate a straight path in metres.
// A common envelope applies to both channels. Blockage is a gentle low pass
// and level change. These controls make a stereo sketch.
export function space(t,f){
  const amount=t.move?limit(f,0,1):0;
  const x=t.from[0]+(t.to[0]-t.from[0])*amount;
  const z=t.from[1]+(t.to[1]-t.from[1])*amount;
  const distance=Math.hypot(x,z),pan=x/Math.max(.3,distance);
  const wall=(t.wall+(t.endWall-t.wall)*amount)*.01;
  const angle=(1+pan)*Math.PI/4;
  const level=(1-.65*wall)/Math.max(1,distance);
  return {x,z,distance,pan,left:level*Math.cos(angle),right:level*Math.sin(angle),
    filter:1-.94*wall};
}
function mixTrack(scene,index,input,L,R){
  const t=scene.tracks[index],s=interval(scene,index,input);
  const gain=Math.pow(10,t.level/20);
  const a=input.getChannelData(0),b=input.numberOfChannels===1?a:input.getChannelData(1);
  // Linear ramps between short blocks avoid stepping as a sound moves.
  let filtered=0;
  for(let begin=0;begin<s.length;begin+=96){
    const end=Math.min(begin+96,s.length);
    const first=space(t,begin/s.length),last=t.move?space(t,end/s.length):first;
    for(let i=begin;i<end;i++){
      const offset=s.at+i,source=s.skip+i;
      const fade=Math.min(1,s.fadeIn?i/s.fadeIn:1,s.fadeOut?(s.length-1-i)/s.fadeOut:1);
      const v=fade*gain;
      if(!t.spatial){
        L[offset]+=v*a[source];R[offset]+=v*b[source];continue;
      }
      const p=(i-begin)/(end-begin);
      const c=first.filter+(last.filter-first.filter)*p;
      filtered+=((a[source]+b[source])*.5-filtered)*c;
      L[offset]+=v*filtered*(first.left+(last.left-first.left)*p);
      R[offset]+=v*filtered*(first.right+(last.right-first.right)*p);
    }
  }
}
export function bounce(scene,sources,{solo=-1,mono=false}={}){
  validate(scene);
  if(!integer(solo,-1,scene.tracks.length-1)||sources.length!==scene.tracks.length)throw new Error('Choose the tracks to hear.');
  const n=samples(scene.frames,scene.fps);
  const L=new Float32Array(n),R=new Float32Array(n);
  let mixed=0;
  for(let i=0;i<sources.length;i++){
    if(solo===-1?scene.tracks[i].mute:i!==solo)continue;
    const source=sources[i];
    if(!source||source.sampleRate!==hz||!integer(source.numberOfChannels,1,2))throw new Error('Load a mono or stereo source at 48 kHz.');
    mixTrack(scene,i,source,L,R);mixed++;
  }
  if(!mixed)throw new Error('Add or unmute a sound first.');
  let peak=0,loudest=0;
  for(let i=0;i<n;i++){
    if(mono)L[i]=R[i]=(L[i]+R[i])*.5;
    const v=Math.max(Math.abs(L[i]),Math.abs(R[i]));
    if(!Number.isFinite(v))throw new Error('Check the source audio samples.');
    if(v>peak){peak=v;loudest=i;}
  }
  // Preserve dynamics instead of clipping individual samples. Make this
  // single, mix-wide adjustment visible before auditioning or exporting.
  const scale=peak>.98 ? .98/peak : 1;
  if(scale<1)for(let i=0;i<n;i++){L[i]*=scale;R[i]*=scale;}
  return {L,R,peak,loudest,scale,mixed};
}
export function voiceWave(pcm){
  const mono=Float32Array.from(pcm,n=>n/32768);
  return wave({L:mono,R:mono});
}
export function wave({L,R}){
  if(!L.length||L.length!==R.length||L.length>hz*maxTime)throw new Error('Check the mix duration.');
  const size=L.length*4,bytes=new ArrayBuffer(44+size),view=new DataView(bytes);
  const tag=(p,str)=>{for(let i=0;i<str.length;i++)view.setUint8(p+i,str.charCodeAt(i));};
  const u32=(p,n)=>view.setUint32(p,n,true),u16=(p,n)=>view.setUint16(p,n,true);
  tag(0,'RIFF');u32(4,size+36);tag(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,2);
  u32(24,hz);u32(28,hz*4);u16(32,4);u16(34,16);tag(36,'data');u32(40,size);
  const pcm=v=>Math.round(limit(v,-1,1)*32767);
  for(let i=0;i<L.length;i++){
    view.setInt16(44+4*i,pcm(L[i]),true);view.setInt16(46+4*i,pcm(R[i]),true);
  }
  return bytes;
}

export function notes(scene,sources,solo=-1){
  return scene.tracks.flatMap((t,i)=>{
    const text=t.caption.trim();
    if(!text||(solo>=0?i!==solo:t.mute))return [];
    const {at,end}=interval(scene,i,sources[i]);
    const hold=Math.min(samples(scene.frames,scene.fps),Math.max(end,at+hz));
    return [{at,end:hold,text}];
  }).sort((a,b)=>a.at-b.at);
}
function stamp(n){
  const ms=Math.round(n*1000/hz);
  return '00:00:'+String(Math.floor(ms/1000)).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
export function captions(scene,sources){
  const lines=notes(scene,sources);
  if(!lines.length)throw new Error('Add a caption to an audible sound first.');
  return 'WEBVTT\n\n'+lines.map(({at,end,text})=>
    stamp(at)+' --> '+stamp(end)+'\n'+text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')+'\n'
  ).join('\n');
}
