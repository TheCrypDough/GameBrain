import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canContinueStory } from './story-edits.mjs';
import { gameSource, verifyGameSource } from './story-passages.mjs';
import { choice, required, StudioError } from './studio-fields.mjs';
import { findSpecialist, specialistConsultant } from './specialist-roster.mjs';
import { continuityCrew, continuityDirection, continuityGoal, storyLead, storyReviewer } from './story-direction.mjs';

const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const changed=()=>new StudioError('The selected facts or the shot changed. Reopen the story bible and check the scene again.',409);
const invalid=()=>new StudioError('Check the original scene, team and handoffs before continuing.',409);
const named=key=>key==='scene' || key==='branch';
export const storyTarget=place=>named(place.key)?'named/'+digest([place.key,place.label]):place.key;
const targetName=place=>(place.key==='branch'?'Branch · ':place.key==='scene'?'Scene · ':'')+place.label;
function moment(value) {
  const text=required(typeof value==='string'?value.replace(/\r\n?/gu,'\n'):value,'Scene',800);
  const lines=text.split('\n');
  if (lines.length>8 || lines.some(line=>/[\p{Cc}]/u.test(line))) {
    throw new StudioError('Use up to eight lines of plain text. Put each action or choice on its own line.');
  }
  return text;
}

function lineToEdit(scene,line='') {
  if (line!=='' && (!/^L[1-8]$/u.test(line) || !scene.split('\n')[Number(line.slice(1))-1]?.trim())) {
    throw new StudioError('Choose a line with an action in the scene.');
  }
  return line;
}

export function createStoryChecks({db,storyBible,mission,tasks,repairResult}) {
  function resolve(projectId,items,target) {
    if (typeof target!=='string' || named(target)) throw changed();
    const place=target.startsWith('named/')?items.find(f=>storyTarget(f.place)===target)?.place:
      storyBible.placement(projectId,target);
    if (!place) throw changed();
    return place;
  }
  const relevant=(items,medium)=>items.filter(f=>!f.replacedBy && (f.medium==='both'||f.medium===medium));
  const applicable=(items,target)=>items.filter(f=>f.place.key==='project'||storyTarget(f.place)===target);

  function offer(projectId,{medium,target='project'}={}) {
    const {project,version,destinations,facts}=storyBible.page(projectId);
    medium=choice(medium??(project.media==='game'?'play':'film'),{film:1,play:1},'format');
    const targets=new Map(destinations.filter(([key])=>!named(key)));
    for (const f of facts) if (!f.replacedBy) targets.set(storyTarget(f.place),targetName(f.place));
    const place=resolve(projectId,facts.filter(f=>!f.replacedBy),target);
    targets.set(target,targetName(place));
    const options=applicable(relevant(facts,medium),target);
    const token=digest([projectId,version,medium,place,options.map(f=>f.id)]);
    let picture='';
    if (place.kind==='board') {
      const [,id,v,shot]=target.split('/');
      const item=db.prepare(`SELECT content FROM storyboard_version WHERE storyboard_id=? AND version=?`).get(id,Number(v));
      picture=JSON.parse(item.content).shots.find(row=>row.id===shot).picture;
    }
    return {project,version,medium,target,place,picture,targets:[...targets],options,token};
  }

  function source(model,fields) {
    const {version,medium,place,options,token}=model;
    if (fields.token!==token) throw changed();
    const facts=options.filter(f=>Object.hasOwn(fields,'fact-'+f.id));
    if (Object.keys(fields).filter(k=>k.startsWith('fact-')).length!==facts.length ||
        facts.some(f=>fields['fact-'+f.id]!=='yes')) throw changed();
    if (facts.length<1 || facts.length>4) throw new StudioError('Choose one to four facts to send to the team.');
    const scene=moment(fields.scene);
    const continuity={version,medium,place,scene,line:lineToEdit(scene,fields.line),facts,...gameSource(model,scene,fields.includeAction)};
    return {
      source:{kind:'direct',requestId:fields.requestId,handoffLead:storyLead,continuity,question:continuityGoal(continuity)},
      fields:{scopeId:fields.scopeId,...Object.fromEntries(continuityCrew(continuity).map(role=>['role-'+role,'yes']))}
    };
  }

  // Unrelated entries may be added while the crew works. A re-scoped,
  // retired or superseded fact may never drive a new handoff.
  function verifyFacts(projectId,check,starting=false) {
    const {version,medium,place,scene,facts}=check;
    if (!['film','play'].includes(medium) || !Array.isArray(facts) || !facts.length || facts.length>4) throw changed();
    const stored=storyBible.read(projectId,version);
    if (starting && version!==stored.latest) throw changed();
    const current=version===stored.latest?stored:storyBible.read(projectId);
    const target=storyTarget(place);
    const original=applicable(relevant(stored.facts,medium),target);
    const selected=new Set(facts.map(f=>f.id));
    const saved=original.filter(f=>selected.has(f.id));
    if (!isDeepStrictEqual(check,{version,medium,place:resolve(projectId,current.facts.filter(f=>!f.replacedBy),target),
        scene:moment(scene),line:lineToEdit(scene,check.line),facts:saved,...verifyGameSource(db,projectId,check)}) ||
        saved.some(f=>!isDeepStrictEqual(f,current.facts.find(value=>value.id===f.id)) ||
          f.place.key!=='project' && !isDeepStrictEqual(f.place,place))) throw changed();
  }

  function verifyTeam(projectId,missionId,check) {
    const crew=continuityCrew(check);
    const team=[storyLead,...crew];
    const rows=tasks(missionId);
    if (mission(projectId,missionId).goal!==continuityGoal(check) || rows.length!==team.length) throw invalid();
    const lead=JSON.parse(rows[0].input);
    const scopeId=lead.canvasQuestion.scopeId;
    if (!isDeepStrictEqual(lead.specialistWork.crew,crew)) throw invalid();
    for (const [i,row] of rows.entries()) {
      const input=JSON.parse(row.input);
      const {specialistWork:work,canvasQuestion:question}=input;
      if (row.action!=='plan' || row.agent_id!==specialistConsultant.id || row.position!==i+1 ||
          row.specialist!==findSpecialist(team[i]).name || work.roleId!==team[i] ||
          !isDeepStrictEqual(work.continuity,check) || work.canvasSource.body!==check.scene ||
          work.creatorHandoff.next!==(team[i+1]??null) || input.projectDecisions || work.gameDesign || work.reference ||
          question.scopeId!==scopeId || question.leadTask!==(i?rows[0].id:undefined) ||
          question.previousTask!==(i>1?rows[i-1].id:undefined) || question.storySource!==digest([scopeId,check])) throw invalid();
    }
    return rows;
  }

  function previous(missionId,rows,count) {
    const notes=[];
    for (const [i,row] of rows.slice(0,count).entries()) {
      if (row.run_state!=='completed') throw invalid();
      const work=JSON.parse(row.input).specialistWork;
      const saved=repairResult(missionId,row.id,'ollama');
      const result=continuityDirection({...work,storyNotes:notes}).read(JSON.stringify(saved.storyTurn));
      if (!isDeepStrictEqual(result.data.storyTurn,saved.storyTurn) || result.answer!==row.answer ||
          (!i && !isDeepStrictEqual(result.data.delegation,saved.delegation))) throw invalid();
      if (i) notes.push(saved.storyTurn);
    }
    return notes;
  }

  function verify(projectId,missionId,check,position) {
    verifyFacts(projectId,check);
    const rows=verifyTeam(projectId,missionId,check);
    return position?previous(missionId,rows,position-1):[];
  }

  function summary(projectId,missionId,check) {
    try {
      const rows=verifyTeam(projectId,missionId,check);
      let stale=false;
      try { verifyFacts(projectId,check); } catch { stale=true; }
      if (!rows.every(r=>r.run_state==='completed')) return {check,stale};
      const notes=previous(missionId,rows,rows.length);
      const priority=repairResult(missionId,rows[0].id,'ollama').storyTurn[storyReviewer];
      const report={check,stale,priority,suggestions:notes.slice(0,-2),draft:notes.at(-2),review:notes.at(-1),
        writerTask:rows.at(-2).id,reviewTask:rows.at(-1).id};
      return {...report,destination:canContinueStory(db,projectId,missionId,report)};
    } catch {
      return {unavailable:true};
    }
  }

  return {offer,source,verifyFacts,verify,summary,signature:(scopeId,check)=>digest([scopeId,check])};
}
