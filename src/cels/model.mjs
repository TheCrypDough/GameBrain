// Coordinates use one ten-thousandth of the frame. Pen widths use a 720 px short edge.
export const formats=Object.freeze({
  wide:[1280,720],portrait:[720,1280],scope:[1920,816],square:[768,768],sprite:[256,256]
});
export const tools=['pen','eraser','line','box','oval','fillBox','fillOval'];
export const maxPoses=48;
export const maxFrames=1440;
export const maxHold=240;
export const maxPoints=40000;
// Two 12-pose performances can share a detailed backdrop. Keep the same
// serialized size, point and exposure limits for paint and export.
export const maxMarks=2400;
export const maxBytes=960000;
export const freshPose=(hold=2,note='')=>({hold,note,ink:[],paint:[]});
export const newClip=()=>({
  format:'gamebrain.cels.v1',name:'Untitled action',size:'wide',fps:24,
  paper:'#fff9eb',transparent:true,back:[],poses:[freshPose()]
});
function expect(ok,message='Check this Cel Studio drawing file.'){
  if(!ok)throw new Error(message);
}
function fields(value,keys){
  expect(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k)));
}
const fits=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const line=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\p{Cc}\p{Cs}]/u.test(s);
const hex=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/iu.test(c);

export function readClip(clip){
  fields(clip,['format','name','size','fps','paper','transparent','back','poses']);
  expect(clip.format==='gamebrain.cels.v1'&&line(clip.name,80)&&clip.name.trim(),'Give this action a name of up to 80 characters.');
  expect(typeof clip.size==='string'&&Object.hasOwn(formats,clip.size)&&hex(clip.paper)&&typeof clip.transparent==='boolean');
  expect(fits(clip.fps,1,60),'Use 1–60 frames per second.');
  expect(Array.isArray(clip.poses)&&fits(clip.poses.length,1,maxPoses),'Keep 1–48 drawings per action.');
  let points=0,marks=0,frames=0;
  const layer=strokes=>{
    expect(Array.isArray(strokes));
    marks+=strokes.length;
    expect(marks<=maxMarks,'This action is full. Save it and start another with the final pose.');
    for(const mark of strokes){
      fields(mark,['tool','color','width','xy']);
      const {tool,color,width,xy}=mark;
      expect(tools.includes(tool)&&hex(color)&&fits(width,1,128));
      expect(Array.isArray(xy)&&xy.length%2===0&&xy.length>0);
      expect(tool==='pen'||tool==='eraser'||xy.length===4);
      points+=xy.length/2;
      expect(points<=maxPoints,'This action has reached its point limit. Save it before adding detail to a new action.');
      expect(xy.every(n=>fits(n,-20000,30000)),'Keep the drawings closer to the frame.');
    }
  };
  layer(clip.back);
  for(const pose of clip.poses){
    fields(pose,['hold','note','ink','paint']);
    expect(fits(pose.hold,1,maxHold),'Hold a drawing for 1–240 frames.');
    expect(line(pose.note,200),'Keep each pose note on one line, up to 200 characters.');
    layer(pose.ink);layer(pose.paint);frames+=pose.hold;
  }
  expect(frames<=maxFrames,'Keep the action within 1,440 frames.');
  expect(new TextEncoder().encode(JSON.stringify(clip)).length<=maxBytes,'This drawing file is full.');
  return clip;
}

export function exposures(clip){
  let frames=0;
  const poses=clip.poses.map(({hold},index)=>{
    const start=frames;
    frames+=hold;
    return {index,start,hold,end:frames};
  });
  return {poses,frames};
}

export function moveMarks(marks,dx,dy){
  return marks.map(mark=>({...mark,xy:mark.xy.map((n,i)=>n+(i%2?dy:dx))}));
}

// Interpolate only matching marks. Never silently pair silhouettes with different strokes.
export function between(a,b,count,ease){
  expect(fits(count,1,12),'Insert 1–12 drawings.');
  expect(a&&b&&a.ink.length+a.paint.length>0,'Choose a drawn pose with another pose to its right.');
  for(const layer of ['paint','ink']){
    expect(a[layer].length===b[layer].length&&a[layer].every((mark,i)=>
      mark.tool===b[layer][i].tool&&mark.xy.length===b[layer][i].xy.length),
    'Use Duplicate, move the copy, then return to the first pose. The two drawings need matching strokes.');
  }
  return Array.from({length:count},(_,i)=>{
    const t=(i+1)/(count+1);
    const w=ease==='smooth'?t*t*(3-2*t):ease==='in'?t*t:ease==='out'?t*(2-t):t;
    const mix=(u,v)=>Math.round(u+(v-u)*w);
    const result=freshPose(1);
    for(const layer of ['paint','ink']){
      result[layer]=a[layer].map(({tool,color,width,xy},j)=>{
        const other=b[layer][j];
        const channel=k=>mix(parseInt(color.slice(k,k+2),16),parseInt(other.color.slice(k,k+2),16)).toString(16).padStart(2,'0');
        return {tool,color:'#'+[1,3,5].map(channel).join(''),width:mix(width,other.width),
          xy:xy.map((n,k)=>mix(n,other.xy[k]))};
      });
    }
    return result;
  });
}

export function reframe(clip,size){
  expect(Object.hasOwn(formats,size));
  const [ow,oh]=formats[clip.size],[nw,nh]=formats[size],fit=Math.min(nw/ow,nh/oh);
  const scale=[ow*fit/nw,oh*fit/nh];
  const layer=marks=>marks.map(m=>({...m,
    xy:m.xy.map((n,i)=>Math.round(5000+(n-5000)*scale[i%2])),
    width:Math.max(1,Math.round(m.width*fit*Math.min(ow,oh)/Math.min(nw,nh)))}));
  return {...clip,size,back:layer(clip.back),poses:clip.poses.map(p=>({...p,ink:layer(p.ink),paint:layer(p.paint)}))};
}

export function timingPlan(text){
  const [rate,...lines]=text.split(/[|\n]/u).map(x=>x.trim()).filter(Boolean);
  const fps=Number(/^(\d{1,2})\s*fps$/iu.exec(rate)?.[1]);
  expect(fits(fps,1,60)&&fits(lines.length,1,maxPoses),'Start with a frame rate like 24 fps. Add a line per pose or use | between poses.');
  const ranges=lines.some(row=>/^\d+\s*[-–]\s*\d+\s*:/u.test(row));
  let next=1;
  const poses=lines.map(row=>{
    const pair=/^(\d{1,4})(?:\s*[-–]\s*(\d{1,4}))?\s*:\s*(.+)$/u.exec(row);
    expect(pair&&line(pair[3],200),'For each pose enter its hold and a short label, like 4: Lift.');
    const start=Number(pair[1]),end=Number(pair[2]??pair[1]);
    if(ranges)expect(start===next,'Use consecutive frame ranges starting at 1, without gaps or overlaps. Or give just the hold for each pose.');
    const hold=ranges?end-start+1:start;
    expect(fits(hold,1,maxHold),'Hold a drawing for 1–240 frames.');
    next+=hold;
    return freshPose(hold,pair[3]);
  });
  expect(next-1<=maxFrames,'Keep this sheet within 1,440 frames.');
  return {fps,poses,ranges};
}
export function addTiming(clip,text){
  const {fps,poses}=timingPlan(text);
  const [first]=clip.poses;
  const blank=clip.poses.length===1&&!first.note&&!first.ink.length&&!first.paint.length&&first.hold===2;
  expect(blank||fps===clip.fps,'Match the current frame rate or start a separate action.');
  return readClip({...clip,fps,poses:blank?poses:[...clip.poses,...poses]});
}
