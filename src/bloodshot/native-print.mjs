import {printedUpload} from './print-host.mjs';
import {localArchive} from './local-archive.mjs';

export class NativeIssue extends Error {}

async function read(url,signal,body){
  const res=await fetch(url,{signal,headers:{Accept:'application/json'},redirect:'error',...body&&{method:'POST',body}});
  if(!res.ok){
    const data=await res.json();
    throw new NativeIssue(data.error||'The Studio host could not convert this shot.');
  }
  if(!body)return res.json();
  const movie=await res.blob();
  if(!movie.size||movie.size>48*1024*1024||!['video/ogg','video/webm'].includes(movie.type))throw Error();
  return movie;
}

// A negative rectangle keeps an invisible frame unambiguous across
// reflected data types, including ones that coerce null to a zero object.
function decision({width,height,fps,hits,copy}){
  const entries=hits.map(hit=>hit??{x:-1,y:-1,w:0,h:0,bits:''});
  if(entries.reduce((n,h)=>n+h.bits.length,0)>16*1024*1024)
    throw new NativeIssue('Shorten the shot or track a smaller patch to export this much ink.');
  return {width,height,fps,copy,ink:entries};
}

export async function nativePrint(engine,data,file,endings,signal,step){
  const root=location.pathname.match(/^\/studio\/projects\/[a-f0-9-]{36}\//u)?.[0];
  if(!root||!crypto.subtle)throw new NativeIssue('Open the project locally or over HTTPS to export a game.');
  const url=root+'content/prints/'+engine,choice=decision(data);
  step('Preparing the player…');
  const {documents,prefix,extension}=await read(url,signal);
  const key=prefix+'events.json',book=JSON.parse(documents[key]);
  documents[key]=new Blob([JSON.stringify({...book,choice})]);
  let card;
  const shots=[{blob:file,info:{fps:data.fps,frames:data.hits.length}},endings.found,endings.missed];
  for(const [index,shot] of shots.entries()){
    signal.throwIfAborted();
    const name=prefix+'clip-'+(index+1)+extension;
    if(!shot){
      if(!card){
        step('Preparing a silent background for text…');
        card=await read(url,signal,new URLSearchParams({card:'silent'}));
      }
      documents[name]=card;
    }else{
      step(['Converting the opening…','Converting the answer…','Converting the pass…'][index]);
      const body=await printedUpload(shot.blob,[shot.info.fps,shot.info.frames,0]);
      signal.throwIfAborted();
      documents[name]=await read(url,signal,body);
    }
  }
  return localArchive(documents,signal,n=>step('Packing the game · '+n+'%'));
}
