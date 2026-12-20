// The browser and the worker share this calculation. Cells count from one,
// left to right, top to bottom. Video intervals use zero-based frame boundaries.
import { rates } from '../edits/timeline.mjs';

export const modes={panels:'Separate video panels',sprites:'Animate a sprite sheet',flipbook:'Sample a video effect'};
export const keys={keep:'Preserve original',black:'Light on black',green:'Remove green',white:'Dark on white'};
export const decisions={keep:'Keep',redo:'Try again',drop:'Leave out'};
const id=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const expect=(ok,message)=>{if(!ok)throw new Error(message)};
function integer(value,min,max,label){
  expect(Number.isSafeInteger(value)&&value>=min&&value<=max,`${label} must be a whole number from ${min} to ${max}.`);
  return value;
}
function label(value,max,name){
  expect(typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\u0000-\u001f]/u.test(value),
    `Use 1–${max} characters for ${name}.`);
  return value.trim();
}
function stateName(value){
  expect(typeof value==='string'&&/^[a-z][a-z0-9_-]{0,23}$/u.test(value),
    'Name states with a lower-case letter first. Use letters, numbers, hyphens or underscores, up to 24 characters.');
  return value;
}
function cost(value){
  if(value===null||value===undefined)return null;
  expect(Number.isFinite(value)&&value>0&&value<=1000000,'Use positive costs in the same unit or leave them blank.');
  return value;
}
export function defaults(mode){
  const cells=mode==='panels'?2:4;
  return {mode,columns:cells,rows:cells,gapX:0,gapY:0,borderX:0,borderY:0,fps:24,first:0,stride:2,
    pivotX:50,pivotY:50,key:'keep',size:256,shots:null,states:null,expected:[],spent:null,separate:null};
}

export function dimensions(info){
  const kind=info?.kind;
  expect(kind==='image'||kind==='video','Choose a pinned still or video.');
  const width=integer(info.width,8,8192,'Source width'),height=integer(info.height,8,8192,'Source height');
  expect(width*height<=16777216,'Use a smaller source, up to 16 megapixels.');
  if(kind==='image')return {kind,width,height};
  const seconds=info.seconds;
  expect(Number.isFinite(seconds)&&seconds>0&&seconds<=3600,'Use a video of up to one hour.');
  return {kind,width,height,seconds};
}

export function compileSheet(input,info){
  const media=dimensions(info);
  const mode=input?.mode;
  expect(typeof mode==='string'&&Object.hasOwn(modes,mode),'Choose panels, sprites or a sampled effect.');
  expect(typeof input.source==='string'&&id.test(input.source),'Choose a project file.');
  const film=mode==='panels',sample=mode==='flipbook';
  expect((mode==='sprites')===(media.kind==='image'),'Use a still for a sprite sheet or a video for panels and effects.');
  const p={...defaults(mode),...input};
  const title=label(p.title,84,'the sheet title');
  const columns=integer(p.columns,1,film?9:8,'Columns'),rows=integer(p.rows,1,film?9:8,'Rows');
  const count=rows*columns;
  expect(film?count>=2&&count<=9:count<=64,'Use 2–9 video panels or 1–64 sprite frames.');
  const gapX=sample?0:integer(p.gapX,0,8192,'Horizontal gap'),gapY=sample?0:integer(p.gapY,0,8192,'Vertical gap');
  const borderX=integer(p.borderX,0,4096,'Left and right margin'),borderY=integer(p.borderY,0,4096,'Top and bottom margin');
  const {width,height}=media;
  const cw=sample?width-2*borderX:Math.floor((width-2*borderX-(columns-1)*gapX)/columns);
  const ch=sample?height-2*borderY:Math.floor((height-2*borderY-(rows-1)*gapY)/rows);
  const w=film?cw-cw%2:cw,h=film?ch-ch%2:ch;
  expect(w>=8&&h>=8,'Reduce the margins, gaps or number of cells. Each needs at least 8 × 8 pixels.');
  const box=cell=>({x:borderX+(sample?0:(cell-1)%columns*(cw+gapX)),
    y:borderY+(sample?0:Math.floor((cell-1)/columns)*(ch+gapY)),w,h});
  const plan={title,source:p.source,mode,columns,rows,gapX,gapY,borderX,borderY};
  const all=Array.from({length:count},(_,i)=>i+1);
  if(media.kind==='video'){
    expect(rates.includes(p.fps),'Choose a supported source clock.');
    plan.fps=p.fps;
  }
  const available=media.kind==='video'?Math.floor(media.seconds*p.fps+.01):0;
  if(film){
    const shots=p.shots??all.map(cell=>({cell,label:'Shot '+cell,from:0,to:Math.min(available,p.fps*5)}));
    expect(Array.isArray(shots)&&shots.length>=1&&shots.length<=count,'Keep at least one panel.');
    const used=new Set();
    plan.shots=shots.map(shot=>{
      const cell=integer(shot?.cell,1,count,'Cell');
      expect(!used.has(cell),'Choose each panel once.');
      used.add(cell);
      const from=integer(shot.from,0,available-1,'First frame');
      const to=integer(shot.to,from+1,available,'End frame');
      expect(to-from<=p.fps*30,'Keep each panel under 30 seconds or exactly 30.');
      return {cell,label:label(shot.label,52,'the panel name'),from,to};
    });
    plan.spent=cost(p.spent);plan.separate=cost(p.separate);
    const parts=plan.shots.map(s=>({...s,rect:box(s.cell),frames:s.to-s.from,audio:false}));
    expect(parts.reduce((sum,f)=>sum+f.frames*w*h,0)<=5_400_000_000,'Shorten the selected panels or try fewer at a time.');
    return {plan,media,parts,available};
  }
  const pivotX=integer(p.pivotX,0,100,'Pivot X'),pivotY=integer(p.pivotY,0,100,'Pivot Y');
  const key=p.key;
  expect(typeof key==='string'&&Object.hasOwn(keys,key),'Choose how to handle the background.');
  Object.assign(plan,{pivotX,pivotY,key});
  let cellWidth=w,cellHeight=h;
  if(sample){
    const first=integer(p.first,0,available-1,'First frame'),stride=integer(p.stride,1,p.fps*5,'Frame step');
    expect(first+(count-1)*stride<available,'Too few frames. Reduce the frame step, start earlier or use fewer cells.');
    expect((count-1)*stride<=p.fps*30,'Sample up to 30 seconds at a time.');
    const size=p.size;
    expect([64,128,256,512].includes(size),'Choose a maximum sprite size.');
    const scale=Math.min(1,size/Math.max(w,h));
    cellWidth=Math.max(1,Math.round(w*scale));cellHeight=Math.max(1,Math.round(h*scale));
    Object.assign(plan,{first,stride,size});
  }
  const atlas={width:cellWidth*columns,height:cellHeight*rows,cellWidth,cellHeight};
  expect(atlas.width<=4096&&atlas.height<=4096,'Use a finished texture no larger than 4096 × 4096.');
  const speed=sample?Math.min(60,Math.max(1,Math.round(p.fps/p.stride))):8;
  const states=p.states??[{name:sample?'burst':'idle',first:1,last:count,speed,loop:!sample}];
  expect(Array.isArray(states)&&states.length>=1&&states.length<=32,'Choose 1–32 named animation states.');
  const names=new Set(),used=new Set();
  plan.states=states.map(state=>{
    const name=stateName(state?.name);
    expect(!names.has(name),'Give each state its own name.');
    names.add(name);
    const first=integer(state.first,1,count,'First cell'),last=integer(state.last,first,count,'Last cell');
    const speed=integer(state.speed,1,60,'Playback rate');
    expect(typeof state.loop==='boolean','Choose once or loop.');
    for(let i=first;i<=last;i++)used.add(i);
    return {name,first,last,speed,loop:state.loop};
  });
  expect(Array.isArray(p.expected)&&p.expected.length<=32,'Choose up to 32 expected states.');
  plan.expected=[...new Set(p.expected.map(stateName))];
  const parts=all.map(cell=>({cell,rect:box(cell),...(sample&&{frame:plan.first+(cell-1)*plan.stride}),
    packed:{x:(cell-1)%columns*cellWidth,y:Math.floor((cell-1)/columns)*cellHeight,w:cellWidth,h:cellHeight}}));
  return {plan,media,parts,available,atlas,unused:all.filter(n=>!used.has(n)),missing:plan.expected.filter(name=>!names.has(name))};
}

export function sourceSample(sheet,name,elapsed){
  const s=sheet.plan.states.find(s=>s.name===name);
  const n=Math.max(0,Math.floor(elapsed*s.speed)),length=s.last-s.first+1;
  return s.first+(s.loop?n%length:Math.min(length-1,n));
}
export function ledger(sheet,reviews){
  const kept=new Set(reviews.filter(r=>r.status==='keep').map(r=>r.cell));
  const frames=sheet.parts.reduce((sum,c)=>sum+c.frames,0);
  const accepted=sheet.parts.filter(c=>kept.has(c.cell)).reduce((sum,c)=>sum+c.frames,0);
  const seconds=accepted/sheet.plan.fps;
  return {frames,accepted,seconds,perSecond:seconds&&sheet.plan.spent?sheet.plan.spent/seconds:null};
}
