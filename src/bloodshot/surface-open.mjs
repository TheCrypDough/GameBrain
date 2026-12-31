import {checkGrid} from './surface-data.mjs';
import {validForeground} from './foreground.mjs';

import {readParts,checkMovie} from './local-open.mjs';
const MiB=1024*1024;
const limits=new Map(Object.entries({
  'gamebrain.json':32768,'Read me.txt':8192,'surface.json':MiB,'plate.mp4':24*MiB,
  'art.png':5*MiB,'ink.rgba':16*MiB,'printed.mp4':64*MiB,'answer.mp4':24*MiB,'pass.mp4':24*MiB,
  'layers.json':65536,'cut.json':8192,'answer.json':8192,'pass.json':8192
}));
function check(ok){if(!ok)throw new TypeError('Invalid print project');}
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});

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

function encode(blob){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result.split(',')[1]);
    reader.onerror=()=>reject(Error());
    reader.readAsDataURL(blob);
  });
}

export async function openPrint(file,signal){
  const parts=await readParts(file,signal,limits);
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
