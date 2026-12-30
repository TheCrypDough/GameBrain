import {StudioError} from '../studio-fields.mjs';
import {specialistTeams,findSpecialist} from '../specialist-roster.mjs';
import {departmentJobs,chair,director,producer,main,meeting,meetingJobs,studioTable} from './meeting-roles.mjs';
import {briefLimit,suggest} from './suggest.mjs';
import {workflows} from './workflows.mjs';
import {seats,sequencePlan,incoming} from './sequence.mjs';

const heads=Object.keys(departmentJobs);
const fixed=[chair,director,producer,main];
const departmentFor=new Map(specialistTeams.flatMap(team=>[team.lead,...team.specialists].map(person=>[person.id,team.lead.id])));
const person=id=>findSpecialist(id).name;

function check(value,message){
  if(!value)throw new StudioError(message);
}


// Every lead has a path to the final recommendation. Only the named
// field travels. No department receives a transcript or an entire reply.
function allHands(brief,work){
  const plan={key:'meeting',title:'Meet the whole studio',brief,lead:chair,
    goal:'First step to consider · '+work.title+'.',test:'What should the audience notice?',
    jobs:studioTable.map(([role,job])=>[role,job]),meeting:{target:work.key,all:true}};
  const field=new Map(seats(plan).map(s=>[s.id,s.fields[0][0]]));
  const passes=studioTable.slice(1).flatMap(([to,,sources=[director]])=>
    sources.map(from=>[from,field.get(from),to]));
  return sequencePlan(plan,passes);
}

const tableHeads=studioTable.map(([role])=>role).filter(id=>heads.includes(id));

function pick(data,media,focus){
  const {brief,target,departments}=data;
  check(typeof brief==='string'&&brief.length<=briefLimit&&brief.isWellFormed()&&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/u.test(brief),'Use plain text up to 420 characters.');
  check(target===null||workflows.has(target)&&target!=='meeting','Choose a production workflow.');
  const advice=suggest(brief,media,null);
  const blocked=fixed.find(id=>advice.omitted.includes(id));
  check(!blocked,blocked&&person(blocked)+' has a standing role at this meeting. Choose an individual workflow for a different team.');
  const fallback=media==='film'?'board':media==='game'?'design':'launch';
  const goal=target??(advice.fallback||advice.key==='meeting'?fallback:advice.key);
  const work=workflows.get(goal);
  const jobs=suggest(brief,media,work.key).jobs;
  check(jobs.length,'No maker remains for '+work.title+'. Choose another workflow or change the roles you excluded.');
  const eligible=heads.filter(id=>!advice.omitted.includes(id));
  const team=[work.lead,...work.jobs.map(([id])=>id)];
  const requested=advice.requested.map(id=>departmentFor.get(id));
  const first=advice.omitted.includes(focus)?null:departmentFor.get(focus);
  const ranked=[...new Set([first,...requested,...team.map(id=>departmentFor.get(id))])].filter(id=>eligible.includes(id));
  if(departments==='all'){
    const omitted=heads.find(id=>!eligible.includes(id));
    check(!omitted,omitted&&person(omitted)+' is excluded in your question. Choose a smaller meeting or remove the exclusion.');
    return {work,selected:tableHeads,reasons:{},all:true,jobs};
  }
  const selected=departments??(ranked.length?ranked.slice(0,3):eligible.slice(0,2));
  check(Array.isArray(selected)&&selected.length>=1&&selected.length<=3&&new Set(selected).size===selected.length&&
    Array.from(selected).every(id=>eligible.includes(id)),'Choose one to three different available departments.');
  const reasons=Object.fromEntries(eligible.map(id=>[id,id===first?'From your Guide selection':requested.includes(id)?'Named in your request':
    team.some(who=>departmentFor.get(who)===id)?'Works on this step':'Optional perspective']));
  return {work,selected,reasons,jobs};
}

function assemble(brief,work,selected){
  const jobs=[director,...selected,producer,main].map(id=>[id,meetingJobs[id]]);
  const plan={key:'meeting',title:meeting.title,brief,jobs,lead:chair,
    goal:meeting.goal+' Possible next step · '+work.title+'.',test:meeting.test,meeting:{target:work.key}};
  const key=id=>seats(plan).find(seat=>seat.id===id).fields[0][0];
  // Everyone hears the director’s proposed treatment. Production reads
  // one field per department. Main closes the loop with a recommendation.
  return sequencePlan(plan,[...selected.map(id=>[director,'north',id]),
    ...selected.map(id=>[id,key(id),producer]),
    [director,'north',main],[selected[0],key(selected[0]),main],[producer,'scope',main]]);
}

// Carry the question only. A chosen specialist is a hint for the opening
// lineup, never an extra attendee or a constraint on later edits.
export function guideMeeting({brief,job,solo},media){
  const target=job==='meeting'?null:job;
  const guide={brief,target};
  try{
    const view=meetingPreview({key:'department-call',brief,target,departments:null},media,solo);
    return {...guide,opening:{view}};
  }catch(error){
    if(!(error instanceof StudioError))throw error;
    return {...guide,opening:{error:error.message}};
  }
}

export function inviteDepartments(data,media){
  const {work,selected,all,jobs}=pick(data,media);
  check(data.target!==null&&data.departments!==null&&data.brief.trim(),'Review the lineup and write one question first.');
  const brief=data.brief.trim().replace(/\r\n?/gu,'\n');
  const plan=all?allHands(brief,work):assemble(brief,work,selected);
  plan.meeting.jobs=jobs;
  return plan;
}

export function meetingPreview(data,media,focus){
  check(data&&Object.keys(data).sort().join(',')==='brief,departments,key,target','Review the participants.');
  const {work,selected,reasons,all,jobs}=pick(data,media,focus);
  const plan=all?allHands(data.brief,work):assemble(data.brief,work,selected);
  return {target:work.key,targetName:work.title,makers:jobs.map(([role])=>person(role)),selected,reasons,...(all&&{all}),
    turns:plan.sequence.map((seat,index)=>({id:seat.id,author:person(seat.id),job:plan.jobs[index][1],
      receives:seat.read.length?incoming(seat):null}))};
}
