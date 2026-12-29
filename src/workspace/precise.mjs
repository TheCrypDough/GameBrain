// These instructions are part of saved assignments. A specialist may name a
// candidate or identify a missing fact. Only the creator closes the question.
const choiceJob='Recommend one direction on this open question. Take a position or identify the missing fact that stops you.';
const frameJob='Pick one zero-based frame for the requested action. ';
const checks=[
  ['check','How to test it',184,'Describe one quick comparison and the observable difference that would change your recommendation.'],
  ['handoff','Next step',175,'Ask a named role or the creator for one specific check or missing fact.']
];
export const answerKinds={
  choice:{
    label:'Recommend one choice',heading:'Open choice',
    goal:'Give one answer first. State any assumptions and the cost of that choice.',
    test:'I can try one direction and judge the result.',
    fields:[
      ['pick','Recommendation',194,'Pick one option and say what to do. If you cannot recommend one, name the single missing fact.'],
      ['basis','What supports it',187,'Use one detail from my request. Separate any assumption from it.'],
      ['cost','Trade-off',188,'Explain one concrete thing the choice gives up.'],
      ...checks]
  },
  frame:{
    label:'Pick an exact frame',heading:'Frame question',
    goal:'Propose one frame in the specified range. Say what changes at that moment.',
    test:'I can step through the cue and compare it with the adjacent frames.',
    fields:[
      ['frame','Proposed frame',68,'Return only the zero-based frame number as digits. Return Need input if the cue is missing or impossible.'],
      ['cue','What sets the timing',193,'Name the event and the evidence or assumption behind this timing. If blocked, say exactly what you need.'],
      ['action','What changes',193,'Give the exact change on the proposed frame. Explain any earlier input using the action name from the brief.'],
      ['check','How to test it',184,'Step from the frame before the cue to the proposed frame. What change should be visible? Keep the same action throughout.'],
      checks[1]]
  }
};

export function preciseJob(request){
  if(!request||typeof request!=='object'||Array.isArray(request))return;
  const {type,frames,fps}=request;
  if(type==='choice'&&Object.keys(request).length===1)return choiceJob;
  if(type==='frame'&&Object.keys(request).length===3&&Number.isInteger(frames)&&frames>=1&&frames<=1000000&&
    Number.isFinite(fps)&&fps>=1&&fps<=240&&Number(fps.toFixed(3))===fps)
    return frameJob+'Range 0 to '+(frames-1)+' at '+fps+' fps.';
}

function rate(last,fps){
  const request={type:'frame',frames:Number(last)+1,fps:Number(fps)};
  if(preciseJob(request))return request;
}
function clock(job){
  if(typeof job!=='string'||!job.startsWith(frameJob))return;
  const m=/^Range 0 to (\d{1,6}) at (\d{1,3}(?:\.\d{1,3})?) fps\.$/u.exec(job.slice(frameJob.length));
  if(m&&job===preciseJob(rate(m[1],m[2])))return rate(m[1],m[2]);
}
export function preciseShape(job){
  if(job===choiceJob)return 'choiceRequest';
  if(clock(job))return 'frameRequest';
}
export const answerType=shape=>shape==='choiceRequest'?'choice':shape==='frameRequest'?'frame':null;

function stamp(value,request){
  if(!request||typeof value!=='string'||value!=='Need input'&&
    (!/^(?:0|[1-9]\d{0,5})$/u.test(value)||Number(value)>=request.frames))throw Error('Choose one frame inside the supplied range.');
  return (value==='Need input'?value:'Frame '+value)+' · '+request.fps+' fps · 0–'+(request.frames-1);
}
export function readFrame(value){
  const m=/^(?:Frame (\d{1,6})|(Need input)) · (\d{1,3}(?:\.\d{1,3})?) fps · 0–(\d{1,6})$/u.exec(value);
  const request=m&&rate(m[4],m[3]);
  if(!request||stamp(m[1]??m[2],request)!==value)throw Error('Missing frame reference.');
  return request;
}

// Keep the clock attached when the creator shares only this one field.
// A revision inherits that exact clock from the original contribution.
export function frameAnswer(approved,name){
  const prefix=name+' · ';
  const request=approved.revision?readFrame(approved.revision.old.frame):
    approved.ask.startsWith(prefix)&&clock(approved.ask.slice(prefix.length));
  if(!request)throw Error('Missing frame range.');
  return {
    range:preciseJob(request),
    read(raw){
      if(Object.hasOwn(raw,'frame'))raw.frame=stamp(raw.frame,request);
    },
    constrain(format,local){
      const field=format.properties.frame;
      if(!field)return;
      field.maxLength=10;
      if(local)field.pattern='^(0|[1-9][0-9]{0,5}|Need input)$';
    }
  };
}
