export const maxScenes=12;
export const exits=['left','right'];
export const visits=['met','promise','returned'];
export const visitWords=['No conversation','Met the other actor','Made a promise','Returned after the promise'];
export function visitLevel(state){
  return state?.returned?3:state?.promise?2:state?.met?1:0;
}
export function memoryLabel(settings,side){
  const level=visits.indexOf(side)+1;
  return level?visitWords[level]:settings[side].label;
}
const check=(condition,why)=>{if(!condition)throw Error(why);};
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
export function revisionId(value){return typeof value==='string'&&uuid.test(value);}

// The list order belongs to the creator. Position zero opens the film.
// Validate every destination, then count endings by route, including
// reconverging branches. The audience only receives numeric destinations.
export function connectScenes(input){
  check(Array.isArray(input)&&input.length>=2&&input.length<=maxScenes,'Connect 2 to '+maxScenes+' scenes to make a film.');
  const seen=new Set();
  const rows=input.map(row=>{
    check(row&&revisionId(row.id)&&Object.keys(row).length===3&&exits.every(side=>row[side]===null||revisionId(row[side])),
      'Choose a saved playable revision for each scene and each link.');
    check(!seen.has(row.id),'Use each playable revision once. Multiple paths can lead to that same scene.');
    seen.add(row.id);
    return {id:row.id,left:row.left,right:row.right};
  });
  const targets=rows.map((row,i)=>exits.map(side=>{
    if(!row[side])return -1;
    const n=rows.findIndex(r=>r.id===row[side]);
    check(n>=0,'Choose a destination on this film for scene '+(i+1)+'.');
    return n;
  }));
  const visiting=new Set(),totals=new Map();
  function follow(i){
    if(i===-1)return 1;
    check(!visiting.has(i),'A path loops back to scene '+(i+1)+'. Connect it to an ending instead.');
    if(totals.has(i))return totals.get(i);
    visiting.add(i);
    const count=follow(targets[i][0])+follow(targets[i][1]);
    totals.set(i,count);visiting.delete(i);
    return count;
  }
  const count=follow(0);
  if(totals.size!==rows.length){
    const n=rows.findIndex((_,i)=>!totals.has(i));
    throw Error('Scene '+(n+1)+' cannot be reached. Connect a choice to it or remove it.');
  }
  return {rows,targets,count};
}

// At least one route to the later scene must take the selected choice,
// and at least one must arrive without it. This admits reunions after
// a detour and excludes choices that happen only after the scene.
export function alternatives(graph,target,settingsFor){
  const {targets}=graph;
  if(target<=0||target>=targets.length)return [];
  const options=[];
  for(const [from,pair] of targets.entries()){
    if(from===target)continue;
    for(const [side,next] of pair.entries()){
      if(next<0)continue;
      const seen=new Set();
      let yes=false,no=false;
      function visit(i,took){
        if(i<0||seen.has(i*2+Number(took)))return;
        seen.add(i*2+Number(took));
        if(i===target){
          if(took)yes=true;else no=true;
          return;
        }
        targets[i].forEach((n,k)=>visit(n,took||i===from&&k===side));
      }
      visit(0,false);
      if(yes&&no)options.push({from,side:exits[side]});
    }
  }
  if(settingsFor){
    // Visiting is optional even along one route. An exit that requires the
    // return visit is also proof of the first meeting and the promise.
    const reaches=(i,blocked,gate)=>{
      const seen=new Set();
      function next(index){
        if(index<0||seen.has(index))return false;
        if(index===target)return true;
        seen.add(index);
        return targets[index].some((to,k)=>(index!==blocked||exits[k]!==gate)&&next(to));
      }
      return next(i);
    };
    for(let from=0;from<targets.length;from++){
      if(from===target||!reaches(from))continue;
      const talk=settingsFor(from)?.talk;
      if(!talk||!reaches(0,from,talk.gate))continue;
      for(const side of visits)options.push({from,side});
    }
  }
  return options;
}
export function changesResult(settings,rule){
  return exits.some(side=>rule?.[side]&&rule[side]!==settings[side].reply);
}
const rewrites=[['question',100],['left',200],['right',200]];
export function sceneMemory(graph,drafts,allowPending=false,settingsFor){
  const {rows}=graph;
  check(Array.isArray(drafts)&&drafts.length<rows.length,'Choose one earlier action per later scene.');
  const compiled=rows.map(()=>null);
  const memories=[];
  for(const draft of drafts){
    check(draft&&typeof draft==='object'&&Object.keys(draft).length===6,'Check which lines to change.');
    const {target,from,side}=draft;
    const i=rows.findIndex(r=>r.id===target);
    const j=rows.findIndex(r=>r.id===from);
    check(i>=1&&j>=0&&!compiled[i]&&alternatives(graph,i,visits.includes(side)?settingsFor:null).some(r=>r.from===j&&r.side===side),
      'This choice needs a later scene that you can reach with and without it. Restore its links or remove the condition.');
    const text={};
    for(const [key,limit] of rewrites){
      const line=draft[key];
      check(typeof line==='string'&&line.length<=limit&&line.isWellFormed()&&!/\p{Cc}/u.test(line),
        'Write a single line for each change in scene '+(i+1)+'.');
      text[key]=line.trim();
    }
    check(allowPending||Object.values(text).some(Boolean),'Write a new question or result for scene '+(i+1)+'.');
    memories.push({target,from,side,...text});
    compiled[i]={from:j,side,...text};
  }
  return {compiled,memories};
}

export function recall(original,rule,trail){
  if(!rule)return original;
  const level=visits.indexOf(rule.side)+1;
  if(!trail.some(step=>step.scene===rule.from&&(level?step.visit>=level:step.choice===rule.side)))return original;
  const result={...original};
  if(rule.question)result.question=rule.question;
  for(const side of exits)if(rule[side])result[side]={...original[side],reply:rule[side]};
  return result;
}
