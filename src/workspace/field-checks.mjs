import {sourceKey} from './handoff.mjs';
import {briefLimit} from './suggest.mjs';
import {checkBrief} from './check-brief.mjs';

export const fieldCheckSchema=`
  CREATE TABLE IF NOT EXISTS crew_observation (
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),
    lineup TEXT NOT NULL REFERENCES crew_lineup(id),previous TEXT REFERENCES crew_observation(id),
    source TEXT NOT NULL CHECK(json_valid(source)),notes TEXT NOT NULL CHECK(json_valid(notes)),
    created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS lineup_observations ON crew_observation(lineup);
  CREATE INDEX IF NOT EXISTS previous_observations ON crew_observation(previous);
  CREATE TABLE IF NOT EXISTS observation_followup (
    workflow TEXT PRIMARY KEY REFERENCES crew_workflow(id),observation TEXT NOT NULL REFERENCES crew_observation(id),
    picked TEXT NOT NULL CHECK(json_valid(picked))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS crew_followups ON observation_followup(observation);
  PRAGMA user_version=227;
`;

export const results={met:'As expected',missed:'Different from expected',unclear:'Still unclear'};
const conflict='That page was already used. Reopen the check before saving another entry.';

function shareOptions({source:{part},notes}){
  return [
    {key:'proposal',label:'Proposed line',text:'Proposal from '+part.author+' · '+part.label+' · '+part.value},
    {key:'setup',label:'Version or device',text:'I used '+notes.setup},
    {key:'action',label:'What I tried',text:'I tried · '+notes.action},
    {key:'observed',label:'What happened',text:'I observed · '+notes.observed},
    {key:'result',label:'My assessment',text:'My assessment · '+results[notes.result]}
  ];
}

export function crewChecks(db,{write,check,clean,fields,uuid,replies,lineups,definition,insert}){
  const get=db.prepare('SELECT * FROM crew_observation WHERE project_id=? AND lineup=? AND id=?');
  const unpack=row=>({id:row.id,previous:row.previous,source:JSON.parse(row.source),notes:JSON.parse(row.notes),created:row.created_at});
  function saved(p,id,key){
    check(uuid(key));
    const row=get.get(p,id,key);
    check(row,'Choose an observation in this lineup.',404);
    return unpack(row);
  }
  function proposal(p,id,ref){
    check(typeof ref==='string'&&ref.length>0&&ref.length<230);
    for(const {role,position,title,parts} of replies(p,id).groups){
      const choices=parts.filter(part=>!part.fixed&&!part.sheet);
      const part=choices.find(item=>sourceKey(item)===ref);
      if(part)return {source:{role,position,title,part},choices};
    }
    check(false,'The reply changed or is no longer in this lineup. Reopen Crew replies to choose a current proposal.',409);
  }
  function view(p,id,mode,value){
    const {title}=lineups.open(p,id);
    const head={id,title};
    if(mode==='ref')return {...head,...proposal(p,id,value)};
    if(mode==='result'||mode==='repeat'){
      const entry=saved(p,id,value);
      if(mode==='repeat')return {...head,source:entry.source,previous:entry};
      const next=db.prepare(`SELECT id,notes->>'$.setup' AS setup,created_at AS created FROM crew_observation
        WHERE project_id=? AND lineup=? AND previous=? ORDER BY rowid DESC LIMIT 21`).all(p,id,value);
      const replies=db.prepare(`SELECT w.id,w.version,w.definition->>'$.title' AS name,w.definition->>'$.brief' AS brief
        FROM observation_followup f JOIN crew_workflow w ON w.id=f.workflow WHERE w.project_id=? AND f.observation=?
        ORDER BY f.rowid DESC LIMIT 21`).all(p,value);
      return {...head,entry,parts:shareOptions(entry),limit:briefLimit,next,replies};
    }
    check(mode===null||mode==='before');
    if(mode)saved(p,id,value);
    const rows=db.prepare(`SELECT id,created_at AS created,source->>'$.part.author' AS author,source->>'$.part.label' AS label,
      notes->>'$.setup' AS setup,notes->>'$.result' AS result FROM crew_observation WHERE project_id=? AND lineup=?
      AND (? IS NULL OR rowid<(SELECT rowid FROM crew_observation WHERE id=?)) ORDER BY rowid DESC LIMIT 21`).all(p,id,value,value);
    return {...head,rows};
  }
  function record(p,body){
    return write(()=>{
      fields(body,'kind','lineup','request','ref','previous','notes');
      const {kind,lineup:id,request,ref,previous,notes}=body;
      check(kind==='check-record'&&uuid(request)&&uuid(id)&&(previous===null||uuid(previous)));
      fields(notes,'setup','action','observed','result');
      check(typeof notes.result==='string'&&Object.hasOwn(results,notes.result),'Choose how that compared with your expectation.');
      const data=JSON.stringify({setup:clean(notes.setup,'Version or device',120),action:clean(notes.action,'What you tried',300),
        observed:clean(notes.observed,'What happened',800),result:notes.result});
      const old=db.prepare('SELECT * FROM crew_observation WHERE id=?').get(request);
      if(old){
        check(old.project_id===p&&old.lineup===id&&old.previous===previous&&old.notes===data&&
          sourceKey(JSON.parse(old.source).part)===ref,conflict,409);
        return {id:request,request,lineup:id};
      }
      const source=previous?saved(p,id,previous).source:proposal(p,id,ref).source;
      check(sourceKey(source.part)===ref,'Repeat the check against the original proposal.',409);
      db.prepare('INSERT INTO crew_observation VALUES(?,?,?,?,?,?,?)')
        .run(request,p,id,previous,JSON.stringify(source),data,new Date().toISOString());
      return {id:request,request,lineup:id};
    });
  }
  function respond(p,body){
    return write(()=>{
      fields(body,'kind','lineup','request','observation','role','include','ask');
      const {kind,lineup:id,request,observation,role,include,ask}=body;
      check(kind==='check-respond'&&uuid(request)&&uuid(id)&&typeof role==='string');
      const entry=saved(p,id,observation);
      const options=shareOptions(entry);
      check(Array.isArray(include)&&include.length<=options.length&&new Set(include).size===include.length&&
        include.every(key=>options.some(part=>part.key===key)),'Choose the details to include.');
      const question=clean(ask,'Question',briefLimit);
      const brief=checkBrief(options,include,question);
      const plan=definition({key:'solo',role,brief});
      const picked=JSON.stringify({role,include,question});
      const old=db.prepare(`SELECT w.id,f.observation,f.picked FROM crew_workflow w
        LEFT JOIN observation_followup f ON f.workflow=w.id WHERE w.project_id=? AND w.request=?`).get(p,request);
      if(old){
        check(old.observation===observation&&old.picked===picked,conflict,409);
        return {id:old.id,request,lineup:id,observation};
      }
      const work=insert(p,request,null,plan,{plan});
      db.prepare('INSERT INTO observation_followup VALUES(?,?,?)').run(work.id,observation,picked);
      return {id:work.id,request,lineup:id,observation};
    });
  }
  function origin(p,workflow){
    return db.prepare(`SELECT o.lineup,o.id FROM observation_followup f JOIN crew_observation o ON o.id=f.observation
      WHERE f.workflow=? AND o.project_id=?`).get(workflow,p);
  }
  return {view,record,respond,origin};
}
