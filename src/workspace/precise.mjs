// These instructions are part of saved assignments. A specialist may name a
// candidate or identify a missing fact. Only the creator closes the question.
const compareJob='Choose between the two supplied alternatives. Explain the cost and a practical comparison. Ask for a missing fact when it could reverse the decision.';
export const optionLimit=144;
const validOption=v=>typeof v==='string'&&!!v&&v.length<=optionLimit&&v.isWellFormed()&&
  v===v.trim().replace(/\s+/gu,' ')&&!/[\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(v)&&
  !/^(?:\x60\x60\x60|\{\s*"|Need input$)/iu.test(v);
const distinct=(a,b)=>validOption(a)&&validOption(b)&&a.normalize('NFKC').toLowerCase()!==b.normalize('NFKC').toLowerCase();
export const optionCodes=['A','B','Need input'];

// Preserve the actual proposal when only the recommendation travels to
// another department. An ordinal alone would lose its meaning on handoff.
export function namedOption(fixed,code){
  if(!distinct(fixed?.optionA,fixed?.optionB)||!optionCodes.includes(code))throw new Error('Choose A, B or request input.');
  return code==='Need input'?code:code+' · '+fixed['option'+code];
}
export function selectedOption(fixed,value){
  return optionCodes.find(code=>namedOption(fixed,code)===value);
}
// Only this closed vocabulary can select an editor action. A reply
// carries its exact label when handed to another specialist.
const editJob='Choose one listed edit for this goal. Keep the original when it works best. Ask for input if the choice needs more evidence.';
export const requiredEdit=fixed=>fixed.start.startsWith('Require ');
export function editChoices(fixed){
  const choices=typeof fixed?.menu==='string'&&fixed.menu.split(' | ');
  if(!choices||!choices.length||choices.length>7||fixed.menu.length>380||!validOption(fixed.start)||
    !choices.every((choice,i)=>choice.startsWith(String(i+1)+'. ')&&validOption(choice.slice(3))&&choice.slice(3)!=='Keep current settings'&&choice.length<=93)||
    new Set(choices.map(line=>line.slice(3))).size!==choices.length)throw Error('Invalid edit options.');
  return Object.fromEntries([...choices.map(line=>[line[0],line.slice(3)]),...(requiredEdit(fixed)?[]:[['Keep','Keep current settings']]),['Need input','Need input']]);
}
export function editCode(fixed,value){
  return Object.entries(editChoices(fixed)).find(([,text])=>text===value)?.[0];
}

const makeJob='Write the requested material itself. Keep any directions for using it and any new assumptions separate.';
const choiceJob='Recommend one direction on this open question. Take a position or identify the missing fact that stops you.';
const reviewJob='Review my fixed case. Point out a risk and tell me what to observe without changing any of my facts.';
const frameJob='Pick one zero-based frame for the requested action. ';
const checks=[
  ['check','How to test it',184,'Describe one quick comparison and the observable difference that would change your recommendation.'],
  ['handoff','Next step',175,'Ask a named role or the creator for one specific check or missing fact.']
];
export const answerKinds={
  edit:{
    label:'Suggest an edit',heading:'Editor proposal',editorOnly:true,
    goal:'Recommend one practical edit and explain its effect from your own specialty.',
    test:'I can compare the edit with my original without replacing anything.',
    fields:[
      ['start','Current setup',optionLimit,'Keep this starting point.'],
      ['menu','Permitted edits',380,'Keep the proposed controls exactly as listed.'],
      ['pick','Proposed edit',96,'Select one exact entry from edits.'],
      ['basis','Reason',186,'Use one concrete fact to explain the choice.'],
      ['cost','Trade-off',180,'Describe what this edit might sacrifice.'],
      ...checks]
  },
  review:{
    label:'Review a fixed case',heading:'Case review',
    goal:'Keep the case exactly as given. Base your advice on your own specialty.',
    test:'Use only numbers from my case. Leave unknown values, versions and measurements open.',
    fields:[
      ['reference','Fixed case',380,'The facts or rule to preserve verbatim throughout this review.'],
      ['risk','Risk to watch',210,'Name one specific failure or conflict in the fixed case. Say what it affects.'],
      ['evidence','Evidence to collect',194,'Describe something the creator can observe or record to distinguish the failure from a good result.'],
      ['check','How to check',190,'Propose a practical comparison. Preserve the entire case. Keep unprovided information unknown.'],
      ['handoff','Who to involve',166,'Ask one role a question about a missing fact. Avoid restating the case.']
    ]
  },
  make:{
    label:'Write a usable draft',heading:'Draft for review',
    goal:'Give me a short piece of original work I can use directly. Respect my constraints and the requested voice.',
    test:'I can lift the draft out of the answer and try it without taking the notes along.',
    fields:[
      ['material','Draft text',380,'Write only the requested material in its final wording. No title, introduction, explanation or directions to the creator unless requested.'],
      ['placement','Where it fits',177,'Identify the moment, state or surface where this would be used. Keep these instructions out of the text itself.'],
      ['assumption','Choice to confirm',170,'Identify one new assumption or creative choice that the creator could change. Leave supplied facts alone.'],
      ['check','How to try it',184,'Describe one concrete way to try the draft in its intended setting and what to look or listen for.'],
      checks[1]]
  },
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
  compare:{
    label:'Compare two options',heading:'A/B comparison',
    goal:'Give one recommendation, with a reason and a trade-off. Both alternatives remain open.',
    test:'I can compare the result directly or supply the missing information.',
    fields:[
      ['optionA','Option A',optionLimit,'Keep the first alternative exactly.'],
      ['optionB','Option B',optionLimit,'Keep the second alternative exactly.'],
      ['pick','Recommendation',optionLimit+4,'Return A or B. Use Need input if a missing fact could change the choice.'],
      ['basis','Reason',186,'Name one concrete reason from the brief. If blocked, ask one specific question.'],
      ['cost','Trade-off',180,'Name what the recommended option gives up. If blocked, distinguish the two risks.'],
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
  if(type==='edit'&&Object.keys(request).length===3){
    try{editChoices(request);return editJob;}catch{return;}
  }
  if(type==='review'&&Object.keys(request).length===2&&typeof request.reference==='string'&&
    request.reference.length>0&&request.reference.length<=380&&request.reference.isWellFormed()&&
    request.reference===request.reference.trim().replace(/\s+/gu,' ')&&!/\p{Cc}/u.test(request.reference)&&
    !/^(?:\x60\x60\x60|\{\s*")/u.test(request.reference))return reviewJob;
  if(type==='compare'&&Object.keys(request).length===3&&distinct(request.optionA,request.optionB))return compareJob;
  if(type==='make'&&Object.keys(request).length===1)return makeJob;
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
  if(job===compareJob)return 'compareRequest';
  if(job===editJob)return 'editRequest';
  if(job===reviewJob)return 'caseReview';
  if(job===makeJob)return 'draftRequest';
  if(job===choiceJob)return 'choiceRequest';
  if(clock(job))return 'frameRequest';
}
export const answerType=shape=>shape==='editRequest'?'edit':shape==='compareRequest'?'compare':shape==='draftRequest'?'make':shape==='choiceRequest'?'choice':shape==='frameRequest'?'frame':shape==='caseReview'?'review':null;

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
