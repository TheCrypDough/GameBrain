// One source clock. All intervals include their first frame and stop BEFORE
// their last boundary. The same edit list drives preview, captions and exports.
import {cleanLabels,labelWindows,labelState} from './labels.mjs';
export const rates=[24,25,30,48,50,60];
export const modes={cut:'Remove',screen:'Show screen',mute:'Mute speech',pip:'Screen + presenter'};
export const formats={landscape:'16:9',portrait:'9:16'};
const validId=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
function expect(ok,why){if(!ok)throw new Error(why)}
function number(n,min,max,label){
  expect(Number.isSafeInteger(n)&&n>=min&&n<=max,`${label} must be a whole number between ${min} and ${max}.`);
  return n;
}
function plain(t,max,what){
  expect(typeof t==='string'&&t.trim().length&&t.length<=max&&!/[\u0000-\u001f]/u.test(t),`Use 1–${max} characters on one line for ${what}.`);
  return t.trim();
}
function id(value,name){
  expect(typeof value==='string'&&validId.test(value),'Choose a project pin for '+name+'.');
  return value;
}
const frameTime=(f,rate)=>Math.round(1000*f/rate);

export function readTimedText(text,rate){
  if(!text.trim())return [];
  const rows=text.trim().replace(/^\uFEFF/u,'').replace(/\r/gu,'').split('\n');
  const time=t=>{
    const parts=t.replace(',','.').split(':').map(Number);
    expect(/^(?:\d+:){0,2}\d+(?:[.,]\d+)?$/u.test(t)&&parts.every(Number.isFinite)&&parts.slice(1).every(n=>n<60),'Check your caption times.');
    return Math.round(parts.reduce((sum,v)=>sum*60+v,0)*rate);
  };
  const units=[];
  for(let i=0;i<rows.length;i++){
    const line=rows[i].trim();
    if(!line||line==='WEBVTT'||/^\d+$/u.test(line)&&rows[i+1]?.includes('-->'))continue;
    const vtt=line.match(/^([\d:.,]+)\s+-->\s+([\d:.,]+)(?:\s+.*)?$/u);
    const pair=vtt??line.match(/^([\d:.,]+)\s+([\d:.,]+)\s+(.+)$/u);
    expect(pair,'Use two times and the words on each line, or paste SRT or WebVTT.');
    let body=pair[3];
    if(vtt){
      const lines=[];
      while(rows[i+1]?.trim())lines.push(rows[++i].trim());
      body=lines.join(' ');
    }
    units.push({from:time(pair[1]),to:time(pair[2]),text:body});
  }
  expect(units.length,'Add timed words or captions.');
  return validWords(units,rate);
}
// Speech recognition may assign the same exposure to adjacent syllables.
// Keep their text together instead of creating an impossible trim.
export function speechWords(data,fps,offset) {
  expect(rates.includes(fps)&&Number.isSafeInteger(offset)&&Math.abs(offset)<=fps*3600,'Check the recording clock.');
  const rows=[];
  const frame=ms=>Math.round(ms*fps/1000)-offset;
  for(const [start,end,word] of data.words){
    expect(Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>=start&&typeof word==='string','Check the recognized words.');
    const last=rows.at(-1);
    const from=Math.max(last?.to??0,frame(start)),to=Math.min(3600*fps,frame(end));
    if(!word.trim()||to<=0||from>=3600*fps)continue;
    if(to<=from&&last)last.text+=word;
    else rows.push({from,to:Math.max(from+1,to),text:word});
  }
  expect(rows.length,'No speech was detected in this recording.');
  return validWords(rows,fps);
}
function validWords(list,fps) {
  expect(Array.isArray(list)&&list.length<=20000,'Use up to 20,000 timed words or captions.');
  let last=0;
  return list.map((row,i)=>{
    const from=number(row?.from,last,fps*3600,'Start of phrase '+(i+1));
    const to=number(row.to,from+1,fps*3600,'End of phrase '+(i+1));
    last=to;
    const text=plain(row.text,800,'phrase '+(i+1));
    expect(!text.includes('-->'),'Use words in a caption, without another time range.');
    return {from,to,text};
  });
}
function clean(input){
  const title=plain(input?.title,100,'the title');
  const {fps,format,words=[],ranges=[],micGain=100,bedGain=18}=input;
  expect(rates.includes(fps)&&typeof format==='string'&&Object.hasOwn(formats,format),'Choose a supported frame rate and shape.');
  const limit=fps*3600;
  const from=number(input.from,0,limit-1,'First frame'),to=number(input.to,from+1,limit,'End frame');
  const main=id(input.main,'the primary recording');
  const screen=input.screen?id(input.screen,'screen footage'):null;
  const mic=input.mic?id(input.mic,'the voice stem'):null;
  const bed=input.bed?id(input.bed,'the sound bed'):null;
  const {micChannel='',labels:rawLabels=[]}=input;
  const labels=cleanLabels(rawLabels,limit);
  expect(['','left','right'].includes(micChannel),'Keep the original sound or choose the left or right channel.');
  expect(!(screen===main||mic&&mic===bed),'Use different recordings for the two tracks.');
  const screenOffset=screen?number(input.screenOffset??0,-limit,limit,'Screen offset'):0;
  const micOffset=mic?number(input.micOffset??0,-limit,limit,'Microphone offset'):0;
  const bedOffset=bed?number(input.bedOffset??0,-limit,limit,'Sound bed offset'):0;
  expect(Array.isArray(ranges)&&ranges.length<=1200,'Use up to 1,200 edit ranges.');
  const changes=ranges.map(r=>{
    expect(typeof r?.kind==='string'&&Object.hasOwn(modes,r.kind),'Choose a type of edit.');
    const a=number(r.from,0,limit-1,'Edit start'),b=number(r.to,a+1,limit,'Edit end');
    const why=plain(r.why,200,'the reason for a change');
    if(r.kind==='screen'||r.kind==='pip'){
      expect(screen,'Choose a screen recording before making this switch.');
      expect(a+screenOffset>=0,'The screen recording starts after the selected range. Adjust the offset.');
    }
    return {kind:r.kind,from:a,to:b,why};
  });
  return {title,main,screen,mic,bed,format,fps,from,to,screenOffset,micOffset,bedOffset,
    micGain:number(micGain,0,200,'Speech level'),bedGain:number(bedGain,0,100,'Sound bed level'),
    // Omit the default so previously saved plans keep their exact stamp.
    ...(micChannel&&{micChannel}),...(labels.length&&{labels}),words:validWords(words,fps),ranges:changes};
}
function activeAt(clips,target,onSource) {
  let lo=0,hi=clips.length;
  while(lo<hi){
    const mid=(lo+hi)>>1,clip=clips[mid];
    const a=onSource?clip.start:clip.dest;
    if(target<a)hi=mid;
    else if(target>=a+clip.end-clip.start)lo=mid+1;
    else return clip;
  }
}
export const clipAt=(edit,frame)=>activeAt(edit.clips,frame,true);
export function clockAt(edit,frame) {
  const clip=clipAt(edit,frame);
  return clip?frame-clip.start+clip.dest:null;
}
export function sourceAt(edit,frame){
  const clip=activeAt(edit.clips,frame,false);
  return clip?frame-clip.dest+clip.start:null;
}
function projectSpeech(edit){
  const {words,from,to}=edit.plan;
  const risks=[],kept=[];
  let seek=0;
  for(const w of words) {
    if(w.to<=from||w.from>=to)continue;
    while(seek<edit.clips.length&&edit.clips[seek].end<=w.from)seek++;
    let heard=0;
    for(let j=seek;j<edit.clips.length&&edit.clips[j].start<w.to;j++){
      const clip=edit.clips[j];
      if(!clip.muted)heard+=Math.min(clip.end,w.to)-Math.max(clip.start,w.from);
    }
    if(heard===w.to-w.from){
      const pos=clockAt(edit,w.from);
      kept.push({...w,dest:pos,end:pos+heard});
    }else if(heard)risks.push({...w,reason:'partial'});
    else if(/(?:\b(?:not|never|without|except|only|cannot|no|unless|neither|nor|before|after)\b|n['’]t\b|\d)/iu.test(w.text))risks.push({...w,reason:'meaning'});
  }
  return {risks,kept};
}
export function compileEdit(input){
  const plan=clean(input),{from,to,ranges,screenOffset,micOffset,micGain}=plan;
  const boundaries=[...new Set([from,to,...ranges.flatMap(r=>[r.from,r.to]).filter(t=>t>from&&t<to)])].sort((a,b)=>a-b);
  const clips=[];
  let length=0;
  for(let i=1;i<boundaries.length;i++) {
    const start=boundaries[i-1],end=boundaries[i];
    const active=new Set(ranges.filter(r=>r.from<=start&&r.to>start).map(r=>r.kind));
    if(active.has('cut'))continue;
    expect(!active.has('pip')||!active.has('screen'),'Use one screen layout at a time.');
    const source=active.has('pip')?'pip':active.has('screen')?'screen':'main';
    const muted=active.has('mute')||micGain===0;
    if(!muted)expect(start+micOffset>=0,'The microphone starts late. Adjust its offset or mute the gap.');
    const last=clips.at(-1);
    if(last&&last.end===start&&source===last.source&&muted===last.muted)last.end=end;
    else clips.push({source,start,end,dest:length,videoStart:start+(source==='main'?0:screenOffset),voiceStart:start+micOffset,muted});
    length+=end-start;
  }
  expect(length>0,'Keep at least one frame in the cut.');
  const edit={plan,clips,length,removed:to-from-length};
  return {...edit,...projectSpeech(edit)};
}
export function captionGroups(edit) {
  const {fps}=edit.plan;
  const groups=[];
  for(const word of edit.kept){
    const previous=groups.at(-1);
    if(previous&&word.dest-previous.end<fps*.45&&word.end-previous.start<=fps*4.5&&previous.text.length+word.text.length<68&&
       !/[.!?。！？]$/u.test(previous.text)){
      previous.end=word.end;
      previous.text+=(/^[,.!?;:。！？]/u.test(word.text)?'':' ')+word.text;
    }else groups.push({start:word.dest,end:word.end,text:word.text});
  }
  return groups;
}
export function captionRows(edit) {
  const {fps}=edit.plan;
  return captionGroups(edit).map(({start,end,text})=>({start:frameTime(start,fps),end:frameTime(end,fps),text}));
}
export function suggestWindows(edit){
  const {length,plan:{fps}}=edit;
  const duration=Math.min(fps*15,Math.max(1,Math.floor(length*.45)));
  const first=edit.kept[0]?.dest??0;
  const middle=edit.clips.find(c=>c.source!=='main')?.dest??Math.floor((length-duration)/2);
  const distance=length-duration;
  const starts=[Math.min(first,distance),Math.min(middle,distance),distance,Math.floor(distance/2),0,Math.floor(distance/3),1];
  return [...new Set(starts.filter(n=>n>=0&&n<=distance))].slice(0,3).sort((a,b)=>a-b)
    .map(start=>({from:sourceAt(edit,start),to:1+sourceAt(edit,start+duration-1),length:duration}));
}

// Compare actual decisions on the primary clock. A shorter opening changes the
// output clock of everything after it, but is still only one editorial change.
export function changedRanges(before,after){
  const a=before.plan,b=after.plan;
  expect(a.main===b.main&&a.fps===b.fps,'Compare versions of the same recording and frame rate.');
  const boundaries=new Set();
  const [left,right]=[before,after].map(edit=>{
    for(const c of edit.clips){boundaries.add(c.start);boundaries.add(c.end);}
    const runs=labelWindows(edit);
    for(const run of runs){
      boundaries.add(run.item.from);boundaries.add(run.item.to);
      for(let i=0;i<run.travel;i++)boundaries.add(sourceAt(edit,run.start+i)+1);
    }
    return runs;
  });
  const positions=[...boundaries].sort((x,y)=>x-y),ranges=[];
  const sound=(p,c)=>JSON.stringify([c.muted?null:[p.mic,p.micOffset,p.micGain,p.micChannel],p.bed&&p.bedGain?[p.bed,p.bedOffset,p.bedGain]:null]);
  for(let i=1;i<positions.length;i++){
    const from=positions[i-1],to=positions[i];
    const x=clipAt(before,from),y=clipAt(after,from);
    let kind='';
    if(!!x!==!!y)kind='Edit';
    else if(x&&y){
      const picture=a.format!==b.format||x.source!==y.source||
        labelState(left,clockAt(before,from))!==labelState(right,clockAt(after,from))||
        (x.source!=='main'&&(a.screen!==b.screen||a.screenOffset!==b.screenOffset));
      const mix=sound(a,x)!==sound(b,y);
      kind=picture&&mix?'Picture + sound':picture?'Picture':mix?'Sound':'';
    }
    if(!kind)continue;
    const last=ranges.at(-1);
    if(last?.kind===kind&&last.to===from)last.to=to;
    else ranges.push({from,to,kind});
  }
  return ranges;
}
