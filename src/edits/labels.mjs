// On-screen labels are timed to the original recording. The monitor,
// revision comparison and local encoder use the same retained frames.
export const screens={landscape:[1280,720],portrait:[720,1280]};
export function presenterBox(format){
  const [w,h]=screens[format];
  const width=2*Math.floor(w/6),height=2*Math.floor(h/6);
  return {x:w-width-24,y:h-height-24,width,height};
}
export const corners={'lower-left':'Lower left','middle-left':'Middle left','upper-left':'Upper left','upper-right':'Upper right','middle-right':'Middle right','lower-right':'Lower right'};
export const looks={editorial:'Editorial',signal:'Signal'};
export const entries={still:'Still',slide:'Slide in'};
export const maxLabels=12;

export function cleanLabels(rows,limit){
  if(!Array.isArray(rows)||rows.length>maxLabels)throw Error('Use up to '+maxLabels+' on-screen labels per edit.');
  function line(text,max){
    if(typeof text!=='string'||text.length>max||/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(text))
      throw Error('Use one line of up to '+max+' characters for this label.');
    return text.trim();
  }
  function choice(key,options){
    if(typeof key!=='string'||!Object.hasOwn(options,key))throw Error('Check the look, position and entrance.');
    return key;
  }
  const labels=rows.map(value=>{
    const {from,to,name,detail='',look,corner,entry}=value??{};
    if(!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||from>=to||to>limit)
      throw Error('Choose a label range on the source clock. End is the first frame after it.');
    const title=line(name,42);
    if(!title)throw Error('Give the label a name.');
    return {name:title,detail:line(detail,52),from,to,corner:choice(corner,corners),look:choice(look,looks),entry:choice(entry,entries)};
  }).sort((a,b)=>a.from-b.from);
  if(labels.some((row,i)=>i&&row.from<labels[i-1].to))
    throw Error('Two labels overlap. Shorten one or move its start.');
  return labels;
}

export function labelWindows({plan,clips}){
  return (plan.labels??[]).map(item=>{
    let start=0,end=0,first=null;
    for(const clip of clips){
      const from=Math.max(clip.start,item.from),to=Math.min(clip.end,item.to);
      if(from>=to)continue;
      if(first===null){first=from;start=clip.dest+from-clip.start;}
      end=clip.dest+to-clip.start;
    }
    const travel=item.entry==='slide'?Math.min(Math.floor((end-start)/2),Math.round(plan.fps/3)):0;
    return {item,first,start,end,travel};
  });
}

export const activeLabel=(runs,frame)=>runs.find(run=>frame>=run.start&&frame<run.end);
// Match an even chroma sample boundary in the 4:2:0 render. Measure
// the entrance in kept frames, so a camera change never restarts it.
function offset(run,frame){
  const left=run.travel-(frame-run.start);
  return left>0?2*Math.ceil(16*(left/run.travel)**2):0;
}
export function position(run,frame,format,{width,height}){
  if(frame<run.start||frame>=run.end)return null;
  const [w,h]=screens[format],{corner}=run.item;
  const margin=(format==='portrait'?44:64)-offset(run,frame);
  const x=corner.endsWith('left')?margin:w-width-margin;
  const y=corner.startsWith('middle')?2*Math.round((h-height)/4):
    corner.startsWith('upper')?(format==='portrait'?126:56):h-height-(format==='portrait'?242:132);
  return {x,y};
}

export function labelState(runs,frame){
  const run=activeLabel(runs,frame);
  if(!run)return '';
  const {name,detail,look,corner}=run.item;
  return JSON.stringify([name,detail,look,corner,offset(run,frame)]);
}
