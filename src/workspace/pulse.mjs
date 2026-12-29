import {editionFor} from './workbench.mjs';
import {pendingTransfers} from './transfers.mjs';
import {fingerprint} from '../subscriptions/host.mjs';

// Only link editors that can actually read this workflow. A systems
// simulation, for example, needs the saved workflow ID to show proposals.
export function workDestination(project,key,id){
  const edition=editionFor(project,{plan:{key}});
  if(edition)return {label:edition.title+' editor',path:'/workspace/'+id+'/make'};
  if(['animate','model','portrait','wardrobe','drape','@animator','@character-modeler','@rigging-specialist',
    '@fashion-and-costume-designer'].includes(key))return {label:'Performance Studio',path:'/actors?from='+id};
  if(['coverage','staging','dubbing','soundscape','scouting'].includes(key))return {label:'Review on Film stage',path:'/film-stage?crew='+id};
  if(key==='companion')return {label:'Review NPC choices',path:'/workspace/'+id+'#npc-team'};
  if(key==='quest')return {label:'Play the quest',path:'/levels?from='+id};
  if(key==='online')return {label:'Set up party play',path:'/parties/work/'+id};
  if(key==='designsheet')return {label:'Open Design sheets',path:'/look/sheets?from='+id};
  if(key==='lookdev')return {label:'Try the art direction',path:'/look?from='+id};
  if(key==='flyover')return {label:'Try the camera plan',path:'/landscape?from='+id};
  if(key==='habitat')return {label:'Try the landscape',path:'/landscape?from='+id};
  if(key==='voxel')return {label:'Open voxel island',path:'/levels?from='+id};
  if(key==='life')return {label:'Direct a household',path:'/levels?from='+id};
  if(key==='shooter')return {label:'First-person level',path:'/levels?from='+id};
  if(key==='stealth')return {label:'Stealth level',path:'/levels?from='+id};
  if(key==='sprites')return {label:'Direct a player',path:'/levels?from='+id};
  if(key==='scroll')return {label:'Level Studio',path:'/levels?from='+id};
  if(key==='systems')return {label:'Systems lab',path:'/systems?from='+id};
  if(key==='miniature')return {label:'Light table',path:'/content/frames/animate?from='+id};
  if(key==='combat')return {label:'Encounter Studio',path:'/encounters?from='+id};
  if(key==='finishcel')return {label:'Cel Studio',path:'/cels?notes='+id};
  if(key==='multiplane'||key==='framecamera')return {label:'Multiplane Studio',path:'/multiplane?notes='+id};
  if(key==='cel'||key==='duet'||key==='@cel-animator')return {label:'Cel Studio',path:'/cels?from='+id};
  return {label:'Production sheet',path:'/workspace/'+id+'/sheet'};
}

export function producerUpdates(db,project,workflows,missions){
  const header=db.prepare('SELECT state,scope_id FROM mission WHERE id=? AND project_id=?');
  const people=db.prepare(`SELECT t.id,t.specialist AS name,r.state FROM mission_task t
    LEFT JOIN mission_run r ON t.id=r.task_id WHERE t.mission_id=? ORDER BY t.position`);
  const received=db.prepare(`SELECT t.upstream,t.outputs,source.mission,t.call_id AS batch FROM lineup_mission target
    JOIN lineup_transfer t ON target.call_id=t.call_id AND target.position=t.position
    JOIN lineup_mission source ON source.call_id=t.call_id AND source.position=t.upstream
    JOIN lineup_call c ON c.id=t.call_id
    WHERE c.project_id=? AND t.lineup=? AND t.state='prepared' AND target.workflow=? AND target.mission=?`);
  const choices=outputs=>outputs.map(({author,label})=>({author,label}));
  const locate=db.prepare(`SELECT src.mission FROM lineup_mission src JOIN lineup_call c ON c.id=src.call_id
    WHERE c.project_id=? AND src.call_id=? AND src.position=?`);
  function origins(p,batch,outputs){
    if(!outputs?.[0]?.step)return {};
    return {sources:Array.from(Map.groupBy(outputs,r=>r.step),([position,group])=>({
      position,mission:locate.get(p,batch,position)?.mission??null,fields:choices(group)
    }))};
  }
  function receipts(p,work,origin,incoming){
    const inputs=workflows.open(p,work.id).plan.inputs;
    if(!inputs?.some(part=>part.replaces)){
      return {position:origin.upstream,mission:origin.mission,fields:choices(incoming),...origins(p,origin.batch,incoming)};
    }
    // Keep a revised reply linked to its own mission, even if its
    // author also contributed a different field in the original step.
    const sources=inputs.map((part,i)=>({
      position:incoming[i].step??origin.upstream,mission:part.mission,fields:choices([part]),
      ...(part.replaces&&{revision:part.replaces.version})
    }));
    return {sources};
  }
  return function updates(p,id){
    const source=project(p),scope=missions.scope(p);
    const {rows}=workflows.lineups.open(p,id);
    const {batches,waiting}=pendingTransfers(db,p,id);
    const idle=[],steps=[];
    for(const {position,key,work} of rows){
      const transfer=waiting.get(position);
      if(transfer){
        const {state,upstream,mission,outputs,reason}=transfer;
        const fields=choices(outputs);
        steps.push({position,transfer:{state,upstream,mission,fields,reason,...(transfer.review&&{review:transfer.review}),...origins(p,transfer.batch,outputs)}});
        continue;
      }
      const mission=work?.mission;
      if(!mission){
        idle.push([position,work?.id,work?.decision]);
        continue;
      }
      const {state,scope_id}=header.get(mission,p);
      const retired=state!=='draft'&&scope_id!==scope?.id;
      const tasks=people.all(mission);
      const origin=received.get(p,id,work.id,mission);
      const incoming=origin&&JSON.parse(origin.outputs);
      const from=origin&&rows.find(row=>row.position===origin.upstream);
      const receipt=origin&&receipts(p,work,origin,incoming);
      const play=!receipt?.sources&&!incoming?.[0]?.step&&key==='scroll'&&work.decision!=='changes'&&from?.key==='sprites'&&
        from.work?.mission===origin.mission&&from.work.decision!=='changes'&&
        ['stride','takeoff'].every(field=>incoming.some(v=>v.role==='sidescroller-specialist'&&v.field===field));
      steps.push({position,mission,workflow:work.id,state,retired,tasks,
        ...(origin&&{incoming:receipt}),
        ...(play&&{rehearsal:'/levels?tryTeams='+id+'.'+position+'.brief'}),
        editor:workDestination(source,key,work.id)});
    }
    // A new unsubmitted step or a new version needs a fresh review. Do
    // not send the brief, prompts, replies, model choices or decision text.
    return {id,idle:fingerprint([scope?.id,idle]),batches,steps};
  };
}
