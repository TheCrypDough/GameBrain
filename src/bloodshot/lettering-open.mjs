import {validZone} from './lettering-zone.mjs';
import {readParts,checkMovie} from './local-open.mjs';
import {hasMotion,timing} from './lettering-motion.mjs';
import {checkCards} from './lettering.mjs';

const KiB=1024,MiB=1024*KiB;
const limits=new Map(Object.entries({
  'clean.mp4':96*MiB,'captioned.mp4':96*MiB,'lettering.json':128*KiB,'Read me.txt':8*KiB,
  'layers.json':MiB,'cut.json':32*KiB,'captions.srt':128*KiB,'captions.vtt':128*KiB
}));
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&
  Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function check(ok){if(!ok)throw new TypeError('Invalid title project');}

export async function readMovie(file,signal){
  check(file.size>0&&file.size<=limits.get('clean.mp4'));
  // Strip the filename and type supplied by the device. The editable ZIP
  // retains the original bytes, including any embedded camera metadata.
  const clip=file.slice(0,file.size,'video/mp4');
  const {frames,fps}=await checkMovie(clip,null,signal);
  return {clip,start:0,end:frames,fps,cards:[],mark:0};
}

// Treat all supplied exports as inert. Only the clean preview, timing
// and validated plain text enter the next edit. Rebuild everything else.
export async function readTitles(file,signal){
  const parts=await readParts(file,signal,limits,194);
  const decode=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
  const info=JSON.parse(decode.decode(await parts.get('lettering.json').arrayBuffer()));
  check(exact(info,['format','width','height','fps','start','frames','printed','cards']));
  const {format,width,height,fps,start,frames,printed,cards}=info;
  const marked=format==='gamebrain-titles/3';
  const moving=marked||format==='gamebrain-titles/2';
  check((moving||format==='gamebrain-titles/1')&&[24,25,30,48,50,60].includes(fps)&&
    int(start,0,99999999)&&int(frames,1,fps*30)&&typeof printed==='boolean');
  check(int(width,64,4096)&&int(height,64,4096)&&!(width%2||height%2)&&width*height<=4096*2160);
  const expected=['clean.mp4','lettering.json','Read me.txt','captions.srt','captions.vtt','layers.json'];
  if(printed)expected.push('captioned.mp4','cut.json');
  check(parts.size===expected.length&&expected.every(k=>parts.has(k)));
  const keys=['first','until','text','style','place'];
  check(checkCards(cards,frames).length&&cards.every(c=>{
    const fields=moving&&hasMotion(c)?[...keys,'motion','pace']:keys;
    if(marked&&Object.hasOwn(c,'zone'))return validZone(c.zone,width,height)&&exact(c,[...fields,'zone']);
    return exact(c,fields);
  }));
  signal.throwIfAborted();
  const clip=parts.get('clean.mp4');
  await checkMovie(clip,info);
  signal.throwIfAborted();
  return {clip,start,end:start+frames,fps,cards,mark:cards[0].first+timing(cards[0],fps).enter};
}
