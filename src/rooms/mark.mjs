// Integers keep annotation shapes identical across phone and desktop.
export const edge=10000,pointLimit=1024,strokeLimit=24;
export const subjects={
  framing:'Framing',clearance:'Player clearance',light:'Light and readability',
  detail:'Detail and frame time',scale:'Scale and placement'
};

export function locationOf(mark){
  const points=mark.strokes.flat(),index=i=>{
    const values=points.map(p=>p[i]);
    return Math.min(2,Math.floor((Math.min(...values)+Math.max(...values))*1.5/edge));
  };
  return [['upper left','top centre','upper right'],['middle left','centre','middle right'],
    ['lower left','bottom centre','lower right']][index(1)][index(0)];
}

export function region(mark){
  const place=locationOf(mark);
  if(mark.mode!=='plan'&&mark.mode!=='split')return place;
  const split=mark.split*edge/100,points=mark.strokes.flat().map(p=>p[0]);
  const label=Math.max(...points)<split?'before side':Math.min(...points)>split?'after side':'across the divider';
  return place+' · '+label;
}

export function describeView({mode,split,angle,frame,tint}){
  const name=mode==='plan'?'Plan':mode==='split'?'Split':mode==='before'?'Before':'After';
  const splitLabel=mode==='split'||mode==='plan'?' '+split+'%':'';
  const view=mode==='plan'?'':angle==='start'?' · walk start':angle==='submitted'?' · saved angle':
    ' · frame '+(frame+1)+' (USD '+frame+')';
  return name+splitLabel+view+(tint?' · highlighted':'');
}

export function validateMark(raw,frameCount){
  const invalid=()=>{throw new Error('Check the marked view, strokes, focus and frame.');};
  if(!raw||typeof raw!=='object'||Array.isArray(raw))invalid();
  const {mode,split,angle,frame,tint,topic,note,strokes}=raw;
  const shape={mode,split,angle,frame,tint,topic,note,strokes};
  if(Object.keys(raw).some(k=>!Object.hasOwn(shape,k)))invalid();
  const integer=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
  if(!['before','after','split','plan'].includes(mode)||!integer(split,0,100)||
      !['submitted','start','film'].includes(angle)||typeof tint!=='boolean'||
      (mode==='plan'&&(angle!=='submitted'||tint))||
      ((mode==='before'||mode==='after')&&split!==50)||
      (angle==='film'?!integer(frame,0,frameCount-1):frame!==null))invalid();
  if(typeof topic!=='string'||!Object.hasOwn(subjects,topic)||typeof note!=='string'||note.length>400||
    /[\x00-\x08\x0b-\x1f\x7f]/u.test(note))invalid();
  if(!Array.isArray(strokes)||!integer(strokes.length,1,strokeLimit))invalid();
  let count=0;
  for(const line of strokes){
    if(!Array.isArray(line)||!line.length||(count+=line.length)>pointLimit)invalid();
    for(const p of line)if(!Array.isArray(p)||p.length!==2||!integer(p[0],0,edge)||!integer(p[1],0,edge))invalid();
  }
  return {...shape,note:note.trim().replaceAll('\r\n','\n')};
}
