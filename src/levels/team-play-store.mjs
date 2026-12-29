import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';
import {draftStamp} from '../workspace/critique-store.mjs';
import {choiceFields} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
import {positivePitch} from '../workspace/screen.mjs';
import {proposals,verifyChoices} from '../figure/proposals.mjs';
import {playerForms,playerShapes,playerSetting,startingStyle} from './player-roles.mjs';
import {playerHints} from './player-store.mjs';
import {levelKind} from './kinds.mjs';
import {initial,layout,problem} from './track.mjs';

function check(ok,message,status=409){
  if(!ok)throw new StudioError(message,status);
}
function stableId(type,source){
  const hash=fingerprint([type,source]);
  return [hash.slice(0,8),hash.slice(8,12),hash.slice(12,16),hash.slice(16,20),hash.slice(20,32)].join('-');
}

const artContract={forms:playerForms,shapes:playerShapes,setting:playerSetting};

export function sceneHints(plan){
  const fields=choiceFields(plan).filter(v=>v.key==='theme'&&v.role==='level-designer');
  if(!fields.length)return [];
  const locked=plan.locks?.find(row=>row.key==='theme'&&row.role==='level-designer');
  if(locked)return [{key:'theme',value:locked.value,fixed:true}];
  const brief=positivePitch(plan.brief);
  return menuHints(brief,fields).map(h=>({key:h.key,value:h.value}));
}

function take(thread,contract,defaults,wanted,mode){
  const runs=proposals([thread],contract);
  const people=runs[0]?.people??[];
  const all=people.flatMap(r=>r.settings);
  const data=structuredClone(defaults),changes=[],tokens=[];
  for(const option of all){
    const mention=wanted.find(field=>field.key===option.control&&field.value!==option.value);
    const use=mention&&!option.held&&(mention.fixed||mode==='brief'||mode.split('-').slice(1).includes(option.control));
    data[option.control]=use?mention.value:option.value;
    if(!use)tokens.push(option.token);
    if(mention&&!mention.fixed&&!option.held)changes.push({key:option.control,label:option.label,team:option.text,brief:mention.value,selected:data[option.control]});
  }
  const sources=verifyChoices(runs,[],tokens,data);
  const checks=people.map(person=>({person:person.name,test:person.check,mission:thread.mission,task:person.task,
    landing:person.notes.find(note=>note.label==='Landing test')?.text,
    settings:person.settings.map(o=>({label:o.label,value:data[o.control],adopted:tokens.includes(o.token),held:o.held}))}));
  return {data,changes,sources,checks,all};
}

export function runRehearsals(db,write,{workflows,levels,players}){
  function ready(p,row,key){
    check(row?.key===key&&row.work?.mission&&row.work.decision!=='changes','Finish both player and platformer steps in Producer room first.');
    const {entry,threads}=workflows.details(p,row.work.id),thread=threads[0];
    check(entry.plan.key===key&&thread?.mission===row.work.mission&&thread.state==='ready'&&thread.tasks.length&&
      thread.tasks.every(t=>t.state==='completed'),'Use the latest finished replies from both teams.');
    return {entry,thread};
  }
  function prepare(p,source){
    const match=typeof source==='string'&&/^([a-f0-9-]{36})\.([1-9]\d?)\.(brief|team|mix-[a-z]{1,12}(?:-[a-z]{1,12}){0,7})$/u.exec(source);
    check(match,'Choose a level step in Producer room.',400);
    const [,id,index,mode]=match;
    const rows=workflows.lineups.open(p,id).rows;
    const level=ready(p,rows[Number(index)-1],'scroll');
    const prior=rows.find(row=>row.position<Number(index)&&row.key==='sprites'&&row.work?.id===level.entry.parent);
    const player=ready(p,prior,'sprites');
    // Require the very two answers that connected these missions. A later
    // revision, a matching title or a reply in another lineup is insufficient.
    const owner=player.thread.tasks.find(t=>t.role==='sidescroller-specialist');
    check(owner?.contribution&&['stride','takeoff'].every(field=>
      level.entry.plan.inputs?.some(v=>v.mission===player.thread.mission&&v.task===owner.id&&v.field===field&&
        v.stamp===draftStamp(owner)&&v.value===owner.contribution.fields[field])),
    'Pass Run rhythm and Takeoff from the same character team to the level team before playing them together.');
    const actor=take(player.thread,artContract,startingStyle,playerHints(player.entry.plan),mode);
    const course=take(level.thread,levelKind('scroll').contract,initial,sceneHints(level.entry.plan),mode);
    check(new Set(actor.all.map(o=>o.control)).size===7&&new Set(course.all.map(o=>o.control)).size===9,
      'Complete all seven drawing choices and nine level settings. Review edited assignments in the team workspace.');
    const issue=problem(layout(course.data));
    check(!issue,issue);
    const changes=[...actor.changes,...course.changes],checks=[...actor.checks,...course.checks];
    if(mode.startsWith('mix-')){
      const selected=changes.filter(c=>c.selected===c.brief).map(c=>c.key).sort();
      check(selected.length&&selected.length<changes.length&&mode==='mix-'+selected.join('-'),
        'These options changed. Reopen the rehearsal in Producer room.');
    }
    const name=actor.data.character+' · step '+prior.position;
    const draw={workflow:player.entry.id,sources:actor.sources.map(c=>c.token),data:actor.data,name,parent:null};
    const make={workflow:level.entry.id,sources:course.sources.map(c=>c.token),
      data:{...course.data,title:actor.data.character+' · '+course.data.route},previous:null,copied:null};
    const playerId=stableId('lineup-player',[p,draw]);
    const levelId=stableId('lineup-level',[p,playerId,make]);
    const stamp=fingerprint([source,playerId,levelId,changes,checks]);
    return {source,stamp,id,index:Number(index),position:prior.position,mode,checks,changes,
      player:{...draw,id:playerId},level:{...make,id:levelId}};
  }
  function save(p,input){
    check(input&&typeof input==='object'&&Object.keys(input).length===2&&typeof input.stamp==='string',
      'Preview this level before saving.',400);
    return inLineup(db,write,token=>{
      const proposal=prepare(p,input.source);
      check(proposal.stamp===input.stamp,'The replies changed. Review the new version before saving.');
      const set=players.save(p,proposal.player,token);
      const level=levels.save(p,{...proposal.level,actor:set.actor},token);
      return {id:level.id,player:set.id};
    });
  }
  return {prepare,save};
}
