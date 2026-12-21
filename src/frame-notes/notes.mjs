// Vibe Note v1 is an interchange format. Studio saves a smaller, closed
// record with the reviewed media version and its clock kept separately.
export const categories={cut:'Cut',pacing:'Pacing',audio:'Sound',color:'Color',motion:'Motion',
  caption:'Captions',style:'Style',other:'Other'};
export const tools={circle:'Circle',arrow:'Arrow',box:'Box',point:'Point',freehand:'Pen'};
export const noteLimit=100,markLimit=16,pointLimit=1024;
export const rates=[24,25,30,48,50,60,24000/1001,30000/1001,60000/1001];
const validId=/^[\w.:-]{1,96}$/u;
const check=(ok,why)=>{if(!ok)throw new Error(why)};
const whole=(n,max)=>Number.isInteger(n)&&n>=1&&n<=max;
const between=(v,high)=>Number.isFinite(v)&&v>=0&&v<high;
export function reviewClock({fps,width,height,duration,frames}){
  check(rates.includes(fps)&&whole(width,16384)&&whole(height,16384)&&between(duration,86401)&&duration>0,
    'Choose a supported rate and a playable video up to 24 hours.');
  const count=Math.max(1,Math.ceil(duration*fps-1e-4));
  check(frames===undefined||frames===count,'This video has a different frame count.');
  return {fps,width,height,duration,frames:count};
}
export const frameAt=(clock,time)=>Math.min(clock.frames-1,Math.max(0,Math.floor(time*clock.fps+1e-8)));
// Seek just inside the frame. A rounded boundary such as 29/50 can fall on
// the previous frame when another editor uses floor(seconds * fps).
export function frameTime(clock,frame){
  const start=frame/clock.fps;
  return start+Math.min(.25/clock.fps,(clock.duration-start)/2);
}
const clamp=v=>Math.min(1,Math.max(0,v));
export function drawing(mark,incoming){
  const tool=mark?.kind??(incoming?mark?.tool:null),kind=incoming&&tool==='pin'?'point':tool;
  const points=mark?.points;
  if(typeof kind!=='string'||!Object.hasOwn(tools,kind)||!Array.isArray(points)||
    points.length>pointLimit||points.length<(kind==='point'?1:2))return null;
  const path=kind==='freehand'?points:points.slice(0,kind==='point'?1:2);
  if(!incoming&&points.length!==path.length)return null;
  if(!path.every(p=>Number.isFinite(p?.x)&&Number.isFinite(p.y)&&
    (incoming||clamp(p.x)===p.x&&clamp(p.y)===p.y)))return null;
  const shape={kind,points:path.map(p=>({x:clamp(p.x),y:clamp(p.y)}))};
  if(typeof mark.color==='string'&&/^#[0-9a-f]{6}$/iu.test(mark.color))shape.color=mark.color;
  return shape;
}
function cleanNote(clock,raw){
  const {id,frame,start,end,category,text,resolved,marks}=raw??{};
  check(typeof id==='string'&&validId.test(id)&&Number.isInteger(frame)&&between(frame,clock.frames)&&
    typeof category==='string'&&Object.hasOwn(categories,category)&&typeof resolved==='boolean',
    'Check the note category, identity and frame.');
  check(typeof text==='string'&&text.trim()&&text.length<=1000&&!/[\x00-\x08\x0b-\x1f\x7f]/u.test(text),
    'Describe the correction in up to 1,000 characters.');
  const item={id,frame,category,text:text.trim(),resolved,marks:[]};
  if(start!==undefined||end!==undefined){
    check(between(start,clock.duration)&&Number.isFinite(end)&&end>start&&end<=clock.duration&&
      frame>=frameAt(clock,start)&&frame<=frameAt(clock,end),'Check the marked range.');
    Object.assign(item,{start,end});
  }
  check(Array.isArray(marks)&&marks.length<=markLimit,'Keep up to 16 marks per note.');
  let total=0;
  for(const mark of marks){
    const shape=drawing(mark,false);
    check(shape&&(total+=shape.points.length)<=pointLimit,'Check the drawing and keep up to 1,024 points per note.');
    item.marks.push(shape);
  }
  return item;
}
export function cleanPass(clock,notes){
  check(Array.isArray(notes)&&whole(notes.length,noteLimit),'Save between 1 and 100 notes.');
  const list=notes.map(n=>cleanNote(clock,n));
  check(new Set(list.map(n=>n.id)).size===list.length,'Use distinct notes.');
  return list.sort((a,b)=>a.frame-b.frame);
}

export function sendExchange(movie,notes){
  const {clock,digest}=movie;
  const {fps,width,height,duration:durationSec}=clock;
  return {format:'vibe-note',version:1,source:{app:'GameBrain'},media:{kind:'video',
    name:'cut-'+digest.slice(0,12)+(movie.webm?'.webm':'.mp4'),fps,width,height,durationSec},
    gamebrain:{sha256:digest},notes:cleanPass(clock,notes).map(item=>{
      const {start,end,...n}=item;
      const time=frameTime(clock,n.frame);
      if(start===undefined)return {...n,atSec:time};
      const markedAtSec=Math.min(end,Math.max(start,time));
      return {...n,atSec:start,endSec:end,markedAtSec};
    }).sort((a,b)=>a.atSec-b.atSec)};
}

function incomingNote(raw,file,clock){
  if(raw?.unmapped||raw?.sourceCut!=null&&(typeof file.media.name!=='string'||!file.media.name||raw.sourceCut!==file.media.name||
    raw.sourceCut===file.compare?.name))return null;
  const start=raw?.atSec??raw?.timestampSec,end=raw?.endSec??raw?.endTimestampSec;
  const time=raw?.markedAtSec??start;
  if(!between(start,clock.duration)||!between(time,clock.duration)||time<start||
    end!==undefined&&time>end)return null;
  const category=typeof raw.category==='string'&&Object.hasOwn(categories,raw.category)?raw.category:'other';
  const marks=raw.marks??[];
  if(!Array.isArray(marks)||marks.length>markLimit)return null;
  return cleanNote(clock,{id:raw.id,frame:frameAt(clock,time),category,text:raw.text,resolved:raw.resolved??false,
    ...(end===undefined?{}:{start,end}),marks:marks.map(m=>drawing(m,true)).filter(Boolean)});
}

// Preview only. Do not follow embedded URLs, load frame images, apply style
// rules, carry author details or silently update an existing note.
export function readExchange(file,movie,current){
  check(file?.format==='vibe-note'&&file.version===1&&file.media?.kind==='video'&&
    Array.isArray(file.notes)&&file.notes.length<=1000,'Select Vibe Note v1 video JSON with up to 1,000 notes.');
  const stamp=file.gamebrain?.sha256;
  check(stamp===undefined||stamp===movie.digest,'These notes belong to another render. Open its original first.');
  const {clock}=movie,{name,fps,durationSec,width,height}=file.media;
  const warnings=[];
  const valid=v=>v==null||Number.isFinite(v)&&v>0;
  check(valid(fps)&&valid(durationSec)&&valid(width)&&valid(height),'Check the Vibe video timing and size.');
  if(!stamp)warnings.push('The file does not identify the exact video. Confirm the version and check the timing.');
  if(!stamp&&name&&name!==movie.name)warnings.push('Different filename.');
  if(fps&&Math.abs(fps-clock.fps)>.001||durationSec&&Math.abs(durationSec-clock.duration)>.5/clock.fps||
    width&&width!==clock.width||height&&height!==clock.height)warnings.push('Timing or picture size differs.');
  const seen=new Map(current.map(n=>[n.id,JSON.stringify(cleanNote(clock,n))]));
  const pending=new Map(),blocked=new Set();
  let skipped=0,duplicates=0,conflicts=0;
  for(const raw of file.notes){
    let item;
    try{item=incomingNote(raw,file,clock);}catch{item=null;}
    if(!item){skipped++;continue;}
    const value=JSON.stringify(item);
    if(blocked.has(item.id))conflicts++;
    else if(seen.has(item.id)){
      if(seen.get(item.id)===value)duplicates++;
      else{
        if(pending.delete(item.id))conflicts++;
        blocked.add(item.id);
        conflicts++;
      }
    }else{seen.set(item.id,value);pending.set(item.id,item);}
  }
  return {pending:[...pending.values()].sort((a,b)=>a.frame-b.frame),warnings,skipped,duplicates,conflicts};
}
