import {checkGrid} from './surface-data.mjs';
import {validForeground} from './foreground.mjs';

// Only open our flat, uncompressed export. Never follow a filename, run a
// project command or unpack a file to disk. Check the size and CRC of every
// stored part before handing anything to a decoder.
const MiB=1024*1024;
const limits=new Map(Object.entries({
  'gamebrain.json':32768,'Read me.txt':8192,'surface.json':MiB,'plate.mp4':24*MiB,
  'art.png':5*MiB,'ink.rgba':16*MiB,'printed.mp4':64*MiB,'answer.mp4':24*MiB,'pass.mp4':24*MiB,
  'layers.json':65536,'cut.json':8192,'answer.json':8192,'pass.json':8192
}));
function check(ok){if(!ok)throw new TypeError('Invalid print project');}
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const table=Uint32Array.from({length:256},(_,i)=>{
  for(let k=0;k<8;k++)i=i&1?0xedb88320^(i>>>1):i>>>1;
  return i;
});
const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
async function readParts(file,signal){
  check(file.size>22&&file.size<=161*MiB);
  const results=new Map();
  async function view(offset,n){
    check(offset>=0&&n>=0&&offset+n<=file.size);
    signal.throwIfAborted();
    const v=new DataView(await file.slice(offset,offset+n).arrayBuffer());
    check(v.byteLength===n);
    return v;
  }
  const end=await view(file.size-22,22);
  const count=end.getUint16(10,true),size=end.getUint32(12,true),base=end.getUint32(16,true);
  check(end.getUint32(0,true)===0x06054b50&&end.getUint32(4,true)===0&&end.getUint16(20,true)===0&&
    count===end.getUint16(8,true)&&count>=6&&count<=limits.size&&size<1024&&base+size===file.size-22);
  const index=await view(base,size);
  let offset=0,cursor=0;
  for(let i=0;i<count;i++){
    const n=index.getUint16(cursor+28,true),length=index.getUint32(cursor+24,true),crc=index.getUint32(cursor+16,true);
    check(index.getUint32(cursor,true)===0x02014b50&&index.getUint32(cursor+8,true)===8&&
      index.getUint32(cursor+20,true)===length&&index.getUint32(cursor+30,true)===0&&
      index.getUint16(cursor+34,true)===0&&index.getUint32(cursor+42,true)===offset);
    const name=decode.decode(new Uint8Array(index.buffer,cursor+46,n));
    check(limits.has(name)&&!results.has(name)&&int(length,1,limits.get(name)));
    const header=await view(offset,30+n);
    check(header.getUint32(0,true)===0x04034b50&&header.getUint32(6,true)===8&&
      header.getUint32(26,true)===n&&decode.decode(new Uint8Array(header.buffer,30,n))===name);
    const first=offset+30+n,until=first+length;
    const descriptor=await view(until,16);
    check(until+16<=base&&descriptor.getUint32(0,true)===0x08074b50&&descriptor.getUint32(4,true)===crc&&
      descriptor.getUint32(8,true)===length&&descriptor.getUint32(12,true)===length);
    let computed=0xffffffff;
    for(let at=first;at<until;at+=MiB){
      const bytes=new Uint8Array((await view(at,Math.min(MiB,until-at))).buffer);
      for(let j=0;j<bytes.length;j++)computed=(computed>>>8)^table[(computed^bytes[j])&255];
    }
    check((~computed>>>0)===crc);
    results.set(name,file.slice(first,until,name.endsWith('.mp4')?'video/mp4':'application/octet-stream'));
    offset=until+16;cursor+=46+n;
  }
  check(cursor===size&&offset===base);
  return results;
}

function shot(v){
  return int(v.first,0,99999999)&&[24,30].includes(v.fps)&&int(v.frames,2,v.fps*6);
}
function validate(v){
  const keys=['format','first','fps','frames','mark','roi','width','height','settings','artwork','words','printed','endings'];
  const local=v?.artwork==='local';
  const timed=v?.format==='gamebrain-print/3';
  const covered=v?.format==='gamebrain-print/2'||timed&&Object.hasOwn(v,'foreground');
  if(timed)keys.push('span');
  if(covered)keys.push('foreground');
  if(local)keys.push('ink');
  check(exact(v,keys)&&(timed||covered||v.format==='gamebrain-print/1')&&typeof v.printed==='boolean'&&shot(v));
  check(int(v.mark,v.first,v.first+v.frames-1)&&int(v.width,129,4096)&&int(v.height,129,4096)&&
    !(v.width%2||v.height%2)&&v.width*v.height<=4096*2160);
  if(timed)check(Array.isArray(v.span)&&v.span.length===2&&int(v.span[0],0,v.frames-1)&&int(v.span[1],v.span[0],v.frames-1));
  if(covered)check(validForeground(v.foreground,v));
  check(Array.isArray(v.roi)&&v.roi.length===4);
  const [x,y,w,h]=v.roi;
  check(int(w,128,v.width-1)&&w===h&&int(x,0,v.width-w-1)&&int(y,0,v.height-h-1));
  check(['star','swift','tide','local'].includes(v.artwork));
  if(local)check(Array.isArray(v.ink)&&v.ink.length===2&&v.ink.every(x=>int(x,1,2048)));
  const controls=['scale','across','down','opacity','shade'];
  check(exact(v.settings,controls)&&controls.every(k=>int(v.settings[k],k==='scale'?10:0,100)));
  const length={prompt:150,action:44,found:320,missed:320};
  check(exact(v.words,Object.keys(length))&&Object.entries(v.words).every(([k,text])=>
    typeof text==='string'&&text.length<=length[k]&&!text.includes('\0')));
  const ends=Object.keys(v.endings);
  check(exact(v.endings,ends)&&ends.every(k=>{
    const s=v.endings[k];
    return ['found','missed'].includes(k)&&exact(s,['first','frames','fps','sound'])&&
      shot(s)&&s.fps===v.fps&&typeof s.sound==='boolean';
  }));
}

async function checkMovie(blob,info){
  const {Input,MP4,BlobSource}=await import('../look/mediabunny.min.mjs');
  const input=new Input({source:new BlobSource(blob),formats:[MP4]});
  try{
    const tracks=await input.getTracks();
    const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();
    check(video&&tracks.length===(audio?2:1)&&await video.getCodec()==='avc'&&(!audio||await audio.getCodec()==='aac'));
    if(info.sound!==undefined)check(!!audio===info.sound);
    const width=await video.getDisplayWidth(),height=await video.getDisplayHeight();
    check(info.width?width===info.width&&height===info.height:int(width,2,1280)&&int(height,2,1280));
    check(Math.abs(await video.getFirstTimestamp())<.002&&Math.abs(await video.computeDuration()-info.frames/info.fps)<.002&&
      (await video.computePacketStats()).packetCount===info.frames);
  }finally{input.dispose();}
}
function encode(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(Error());
    reader.readAsDataURL(blob);
  });
}

export async function openPrint(file,signal){
  const parts=await readParts(file,signal);
  const json=async name=>JSON.parse(decode.decode(await parts.get(name).arrayBuffer()));
  const state=await json('gamebrain.json');
  validate(state);
  const expect=['gamebrain.json','Read me.txt','surface.json','plate.mp4','layers.json','art.png'];
  if(state.printed)expect.push('printed.mp4','cut.json');
  if(state.ink)expect.push('ink.rgba');
  for(const key of Object.keys(state.endings)){
    const name=key==='found'?'answer':'pass';
    expect.push(name+'.mp4');
    if(state.printed)expect.push(name+'.json');
  }
  check(expect.length===parts.size&&expect.every(k=>parts.has(k)));
  const {fps,frames,first,mark,roi,width,height,artwork,settings,words}=state;
  const mesh=checkGrid(await json('surface.json'),state,[width,height]);
  const clip=parts.get('plate.mp4');
  await checkMovie(clip,state);
  const shots={};
  for(const [key,info] of Object.entries(state.endings)){
    signal.throwIfAborted();
    const blob=parts.get(key==='found'?'answer.mp4':'pass.mp4');
    await checkMovie(blob,info);
    shots[key]={info,blob,movie:await encode(blob)};
  }
  let local;
  if(state.ink){
    const [w,h]=state.ink;
    const pixels=parts.get('ink.rgba');
    check(pixels.size===4*w*h);
    local=new ImageData(new Uint8ClampedArray(await pixels.arrayBuffer()),w,h);
  }
  signal.throwIfAborted();
  return {data:{method:'surface',fps,frames,first,mark,roi,mesh},clip,artwork,local,settings,words,shots,span:state.span,foreground:state.foreground};
}
