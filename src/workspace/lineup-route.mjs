import {StudioError} from '../studio-fields.mjs';
import {guideFor} from '../production/plan.mjs';
import {labels,startingFormat} from './paths.mjs';
import {briefLimit} from './suggest.mjs';
import {openingCrew} from './opening-crew.mjs';
import {formatHints,positivePitch} from './screen.mjs';
import {workflows} from './workflows.mjs';
import {startingTeams} from './starting-teams.mjs';
import {rolePaths} from './role-paths.mjs';
import {crewProgress} from './crew-progress.mjs';
import {findSpecialist} from '../specialist-roster.mjs';
import {stepBrief} from './step-brief.mjs';

function valid(ok){
  if(!ok)throw new StudioError('Choose a team lineup in this project.');
}

export function lineupView(store,project,query,runner){
  const {lineups,staff}=store.workflows,p=project.id;
  if(query.has('handoff')){
    valid(query.size===1);
    return {handoff:store.producer.reviews.view(p,query.get('handoff'),runner)};
  }
  if(query.has('patterns')){
    valid(query.get('patterns')==='1'&&query.size===(query.has('before')?2:1));
    return {patterns:store.producer.patterns.view(p,null,query.get('before'))};
  }
  if(query.has('pattern')){
    valid(query.size===1&&query.get('pattern'));
    return {patterns:store.producer.patterns.view(p,query.get('pattern'))};
  }
  if(query.has('checks')){
    const modes=[...query.keys()].filter(key=>key!=='checks');
    const mode=modes[0]??null;
    valid(query.size===1+modes.length&&modes.length<=1&&[null,'ref','before','result','repeat'].includes(mode));
    return {checks:store.workflows.fieldChecks.view(p,query.get('checks'),mode,mode?query.get(mode):null)};
  }
  if(query.has('crews')){
    valid(query.size===1&&query.get('crews')==='1');
    return {archive:staff.browse(p,{kind:'crew-history',query:'',before:null})};
  }
  if(query.has('leads')){
    valid(query.size===1);
    return {reviews:store.workflows.desk.heads.board(p,query.get('leads'))};
  }
  if(query.has('desk')){
    valid(query.size===1);
    const id=query.get('desk');
    const briefing=store.workflows.desk.open(p,id);
    const study=store.workflows.comparisons.link(p,id);
    if(study){
      try{
        const {proof}=store.workflows.comparisons.open(p,study.source,study.editor,id);
        briefing.study={...study,proof};
      }catch(error){
        if(!(error instanceof StudioError))throw error;
        briefing.unavailable=true;
      }
    }
    return {briefing};
  }
  if(query.has('connect')){
    valid(query.size===1);
    return {connect:staff.open(p,query.get('connect'))};
  }
  if(query.has('panel')){
    valid(query.size===1);
    const {plan}=store.workflows.open(p,query.get('panel'));
    valid(plan.key==='solo'&&plan.need?.type==='compare');
    return {assemble:{solo:true,copy:{parts:[{steps:['@'+plan.jobs[0][0]]}],reviews:[],
      title:'Second opinions',brief:plan.brief,options:plan.need}}};
  }
  if(query.has('crew')||query.has('staff')){
    valid(query.size===1);
    if(query.has('crew')){
      const crew=staff.open(p,query.get('crew'));
      crew.study=store.workflows.comparisons.link(p,crew.id);
      return {crew,progress:crewProgress(store,p,crew),links:store.workflows.collaborations.list(p,crew.id)};
    }
    const version=query.get('staff');
    return {assemble:{copy:version==='1'?null:staff.open(p,version)}};
  }
  if(query.has('pair')){
    const pair=query.get('pair');
    valid(query.size===1&&findSpecialist(pair));
    return {kind:project.media==='content'?'short':project.media,pair,follow:pair};
  }
  if(query.has('make')){
    const team=startingTeams(workflows.values()).find(choice=>choice.key===query.get('make'));
    const follow=query.get('follow');
    valid(team&&query.size===1+Number(follow!==null)&&
      (follow===null||rolePaths(follow,project.media).some(item=>item.key===team.key)));
    return {kind:team.kind,team,follow};
  }
  if(query.has('idea')){
    valid(query.size===1&&query.get('idea')==='1');
    const idea=store.studioIdea(p)?.body;
    const crew=openingCrew(idea,project.media);
    valid(crew);
    const formats=formatHints(positivePitch(idea));
    const fallback=crew.level||['combat','voxel','quest','systems'].includes(crew.key)?'game':
      crew.key==='fiction'?'book':crew.stage?'film':project.media==='content'?'other':project.media;
    const animation=crew.key==='cel'||crew.key==='duet'?'animation':crew.key==='staging'?'feature':fallback;
    const kind=startingFormat(formats,animation);
    return {kind,idea,excerpt:idea.length>briefLimit};
  }
  const id=query.get('open'),copy=query.get('copy'),kind=query.get('kind');
  const before=query.get('before'),piece=query.get('piece');
  valid(query.size===[id,copy,kind,before,piece].filter(k=>k!==null).length);
  if(id!==null||copy!==null){
    valid(query.size===1);
    const entry=lineups.open(p,id??copy);
    if(id!==null)return {entry:{...entry,options:staff.options(p,id)},crewParent:staff.parent(p,id)};
    return {copy:entry,kind:entry.kind,title:entry.title,piece:entry.piece};
  }
  if(kind!==null)valid(Object.hasOwn(labels,kind)&&query.size===1);
  if(before!==null)valid(/^[1-9]\d{0,15}$/u.test(before));
  const selected=piece!==null?store.production.output(p,piece):null;
  const targets=selected?guideFor(selected).roles.filter(role=>workflows.has(role)):[];
  return {kind:kind??selected?.kind??(project.media==='content'?'short':project.media),piece,selected,targets,before,
    crews:query.size===0?staff.latest(p):null,
    history:lineups.history(p,before===null?null:Number(before),piece)};
}

export function draftStep(book,p,query){
  const token=query.get('stage');
  valid(query.size===1+Number(query.has('from'))&&query.getAll('stage').length===1);
  const [id,index,...extra]=token.split('.');
  valid(!extra.length&&/^[1-9]\d?$/u.test(index));
  const lineup=book.lineups.open(p,id),position=Number(index),row=lineup.rows[position-1];
  valid(row);
  const {key,work}=row,previous=query.get('from');
  if(previous!==null)valid(lineup.rows.some(other=>other.position<position&&other.work?.id===previous));
  return {lineup,position,stepBrief:stepBrief(lineup.brief,row.direction),assignedOptions:book.staff.options(p,id),
    stepResponse:row.response,stage:{id,position,base:work?.id??null},
    ...(key.startsWith('@')?{solo:key.slice(1)}:{key})};
}
