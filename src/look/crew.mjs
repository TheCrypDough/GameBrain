import {findSpecialist} from '../specialist-roster.mjs';
import {roleSkill} from '../role-skills.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {productions} from './passes.mjs';
import {stylePeople,lookPass,mixedTitle} from './ensemble.mjs';
import {visualPlan} from './profiles.mjs';

// Public craft instructions only. A local monitor image, notes, version title,
// project description or Library context never supplies a default question.
export function crewNotes(){
  const roles=new Set([...stylePeople,...Object.values(productions).flatMap(pass=>[pass.lead,...pass.jobs.map(([role])=>role)])]);
  return Object.fromEntries([...roles].map(id=>{
    const {name}=findSpecialist(id);
    const {check,title}=roleSkill(id);
    return [id,{name,check,title}];
  }));
}

function review(phase,entry){
  const {look,version,id}=entry;
  const {title,lead,goal,test,jobs}=lookPass(phase,look);
  const v=visualPlan(look),g=look.grade;
  const basic=[goal,v.heading,'Palette '+v.ramp+'.'];
  const values=`Saturation ${g.color}%, ink ${g.ink}%, cel shading ${g.bands}%, palette influence ${g.tint}%.`;
  const asks=Object.fromEntries(jobs.map(([id,job])=>[id,findSpecialist(id).name+' · '+job]));
  const standard=reviewQuestions([...basic,v.shape,v.surface,v.motion,v.context,v.accent,values,test].filter(Boolean),asks);
  const personal=[v.direction,v.avoid?'Avoid '+v.avoid:''].filter(Boolean);
  const withNotes=personal.length?reviewQuestions([...basic,...personal],asks):null;
  return {title,lead,version,assembly:[v.heading,values,findSpecialist(lead).name+' → '+
    standard.crew.map(id=>findSpecialist(id).name).join(' → '),test],...standard,
    ...(withNotes&&{direction:withNotes.question,selectedParts:withNotes.parts}),
    link:'/look/'+id+'#'+phase,reopen:'Open this look and crew',
    disclosure:'Review a plan from the saved settings. The crew gets text only. The look name, private notes and media stay out of the standard question. Ordered handoffs share the whole message.'};
}

export const lookReviews=Object.fromEntries(['blend',...Object.keys(productions)].map(phase=>['look'+phase,{
  label:phase==='blend'?mixedTitle:productions[phase].title,
  reference:'SELECT version FROM project_look WHERE project_id=? AND id=?',
  view:(store,p,id)=>review(phase,store.looks.open(p,id))
}]));
