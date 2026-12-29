import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {findSpecialist,studioLeadership,specialistTeams} from '../specialist-roster.mjs';
import {inLineup} from './lineup-transaction.mjs';

const leads=new Set([...studioLeadership.map(r=>r.id),...specialistTeams.map(t=>t.lead.id)]);
const uuid=value=>typeof value==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(value);
function check(ok){
  if(!ok)throw new StudioError('Choose individual assignments on this crew.');
}
function current(ok){
  if(!ok)throw new StudioError('An assignment, model or permission changed. Reopen Studio call and review the selection.',409);
}

// Only fresh, independent jobs are available here. Respect work reserved by
// a Producer, a previous mission, or an edit to the original assignment.
function job(row,index){
  const role=row.key.slice(1),name=findSpecialist(role).name;
  const item={index,role,name,lead:leads.has(role),position:row.position};
  if(row.progress)return {...item,progress:row.progress};
  if(row.transfer)return {...item,issue:'Waiting for a handoff'};
  if(row.work)return {...item,workflow:row.work.id,issue:row.finished?'Finished':'Open the edited assignment'};
  if(row.issue)return {...item,issue:row.issue};
  if(row.lead||row.plan?.key!=='solo'||row.crew?.length!==1||row.crew[0].role!==role)
    return {...item,issue:'Review this team in the Producer room'};
  const [person]=row.crew;
  return {...item,person,duty:row.plan.jobs[0][1],question:row.message.question,
    ...(person.missing?{issue:'Choose an available model'}:{stamp:row.stamp})};
}

export function studioCall(db,write,staff,room,dispatch){
  // Reuse real Producer receipts. The first department claims the caller's
  // project-scoped UUID. The rest have internal IDs outside the UUID namespace.
  // All rows share one signature including the exact request and selection.
  const existing=db.prepare('SELECT signature FROM lineup_call WHERE project_id=? AND request=?');
  const insert=db.prepare('INSERT INTO lineup_call VALUES (?,?,?,?,?,?,?)');
  const receipts=db.prepare(`SELECT c.mode,d.lineup,m.position,m.workflow,m.mission FROM lineup_call c
    JOIN crew_call_department d ON d.lineup=c.lineup
    JOIN lineup_mission m ON m.call_id=c.id
    WHERE c.project_id=? AND d.call=? AND c.signature=? ORDER BY d.position,m.position`);

  function read(p,id,runner){
    const crew=staff.open(p,id);
    const rooms=crew.parts.map(part=>room(p,part.id,runner));
    const {configured,allowed,mode}=rooms[0];
    let index=0;
    const groups=crew.parts.map(({id,department},i)=>({id,department,
      jobs:rooms[i].rows.map(row=>job(row,++index))}));
    return {rooms,desk:{crew,configured,allowed,mode,groups}};
  }
  function receipt(p,crew,signature,request,count){
    const rows=receipts.all(p,crew,signature);
    current(rows.length===count);
    return {request,crew,mode:rows[0].mode,created:rows.map(({mode,...entry})=>entry)};
  }
  function send(p,body,runner){
    check(body?.kind==='studio-call'&&Object.keys(body).sort().join(' ')==='crew kind online pick request');
    const {crew,request,pick,online}=body;
    check(uuid(crew)&&uuid(request)&&typeof online==='boolean'&&Array.isArray(pick)&&pick.length);
    // The page submits only one-based positions and the Producer stamps.
    // Reject duplicate, reordered, or invented slots before opening a call.
    let last=0;
    for(const entry of pick){
      check(Array.isArray(entry)&&entry.length===2&&Number.isSafeInteger(entry[0])&&entry[0]>last&&
        typeof entry[1]==='string'&&/^[a-f0-9]{64}$/u.test(entry[1]));
      last=entry[0];
    }
    const signature=fingerprint(['studio-call',p,crew,request,pick,online]);
    return inLineup(db,write,token=>{
      const old=existing.get(p,request);
      if(old){
        current(old.signature===signature);
        return receipt(p,crew,signature,request,pick.length);
      }
      const {rooms,desk}=read(p,crew,runner);
      current(desk.allowed&&desk.configured);
      const seats=desk.groups.flatMap((g,i)=>g.jobs.map(job=>({job,group:rooms[i]})));
      const chosen=pick.map(([index,stamp])=>{
        const seat=seats[index-1];
        current(seat?.job.stamp===stamp);
        return seat;
      });
      current(online===chosen.some(({job})=>job.person.online));
      const calls=new Map(),time=new Date().toISOString();
      for(const {group,job} of chosen){
        const lineup=group.lineup.id;
        if(!calls.has(lineup)){
          const key=calls.size?'studio:'+request+':'+lineup:request;
          const call=randomUUID();
          insert.run(call,p,lineup,key,signature,group.mode,time);
          calls.set(lineup,call);
        }
        dispatch(p,calls.get(lineup),job.position,'separate',runner,group.rows[job.position-1],group,token);
      }
      return receipt(p,crew,signature,request,pick.length);
    });
  }
  return {open:(p,id,runner)=>read(p,id,runner).desk,send};
}
