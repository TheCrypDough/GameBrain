import {randomUUID} from 'node:crypto';
import {matchBrief} from '../crew-vocabulary.mjs';
import {StudioError,required} from '../studio-fields.mjs';
import {fingerprint} from '../subscriptions/host.mjs';
import {inLineup} from './lineup-transaction.mjs';
import {readTransfer,selectTeam,exportable,fits} from './transfers.mjs';
import {standard} from './store.mjs';
import {stepLimit} from './paths.mjs';
import {briefLimit} from './suggest.mjs';
import {stepBrief} from './step-brief.mjs';

export const workPatternSchema=`
  CREATE TABLE IF NOT EXISTS crew_pattern (
    id TEXT PRIMARY KEY,project_id TEXT NOT NULL REFERENCES project(id),request TEXT NOT NULL,
    source TEXT NOT NULL REFERENCES crew_lineup(id),signature TEXT NOT NULL,
    name TEXT NOT NULL,kind TEXT NOT NULL,steps TEXT NOT NULL CHECK(json_valid(steps)),
    created_at TEXT NOT NULL,UNIQUE(project_id,request)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS project_patterns ON crew_pattern(project_id);
  CREATE TABLE IF NOT EXISTS pattern_run (
    lineup TEXT PRIMARY KEY REFERENCES crew_lineup(id),pattern TEXT NOT NULL REFERENCES crew_pattern(id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS pattern_lineups ON pattern_run(pattern);
  PRAGMA user_version=228;
`;

const different='This assignment changed. Open the Producer room to review the team and handoffs.';
const edited='Choose regular lineup steps. Save custom instructions, comparisons or decisions separately in their original workflows.';
const conflict='This page was already used. Reopen the saved workflow before making another copy.';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function valid(ok,message='Check the selected steps and handoffs.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function exact(value,...keys){
  valid(value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)));
}
function clean(value,name,size){
  const text=required(value,name,size);
  valid(text.isWellFormed()&&!/[\p{Cc}]/u.test(text.replace(/[\r\n\t]/gu,'')),'Use plain text.');
  return text.replace(/\r\n?/gu,'\n');
}
function selections(teams){
  valid(Array.isArray(teams)&&teams.length>0&&teams.length<=stepLimit);
  const chosen=new Set();
  let last=0;
  return teams.map(item=>{
    const linked=Object.hasOwn(item??{},'after');
    exact(item,'stamp','position','method',...(linked?['after']:[]),...(item?.review===true?['review']:[]));
    valid(!item.review||linked,'Choose earlier answers for the handoff review.');
    const {position,stamp,method}=item;
    valid(Number.isInteger(position)&&position>last&&position<=stepLimit&&
      typeof stamp==='string'&&/^[a-f0-9]{64}$/u.test(stamp)&&['separate','ordered','connected'].includes(method));
    const after=linked?readTransfer(item.after,position,chosen):null;
    chosen.add(position);
    last=position;
    return {position,method,stamp,after,...(item.review&&{review:true})};
  });
}

function renumber(after,map){
  if(!after)return null;
  if(after.sources)return {sources:after.sources.map(({position,role,field})=>({position:map.get(position),role,field}))};
  return {position:map.get(after.position),fields:after.fields};
}

// Derive every name, label and assignment locally. Keep no prompts, model
// choices, project notes, actual answers or dispatch stamps in the pattern.
function describe(desk,seats,media){
  const map=new Map(),steps=[];
  const {omitted}=matchBrief(desk.lineup.brief);
  for(const {position,method,stamp,after,review} of seats){
    const row=desk.rows[position-1];
    valid(row?.stamp&&row.position===position,different,409);
    const connected=method==='connected';
    valid(!connected||row.connected,different,409);
    if(stamp)valid(stamp===(connected?row.connected.stamp:row.stamp),different,409);
    const stock=standard(row.key,stepBrief(desk.lineup.brief,row.direction),media,row.response);
    valid(!omitted.includes(stock.lead)&&!stock.jobs.some(([role])=>omitted.includes(role)),
      'This brief excludes someone in step '+position+'. Revise the request or choose another workflow.',409);
    valid(!row.work?.decision&&fingerprint(stock)===fingerprint(row.plan),edited,409);
    valid(method==='separate'||stock.lead,different,409);
    const {plan}=selectTeam(row,connected?row.connected.stamp:row.stamp);
    const inputs=after?(after.sources??after.fields.map(field=>({position:after.position,...field}))):[];
    const evidence=inputs.map(({position:earlier,role,field})=>{
      const option=desk.rows[earlier-1].options.find(o=>o.role===role&&o.field===field);
      valid(option,'Choose an answer from an earlier selected assignment.');
      return option;
    });
    valid(!after||row.receive&&fits(plan,evidence),'Shorten the new request or choose fewer handoff fields. Step '+position+' needs room for every answer.',409);
    const routing=renumber(after,map);
    const roles=stock.jobs.map(([role])=>role);
    const edition=fingerprint([row.key,stock.lead,stock.jobs,stock.goal,stock.test,exportable(stock),plan.sequence]);
    steps.push({key:row.key,roles,lead:stock.lead,method,edition,after:routing,...(row.response&&{response:row.response}),...(review&&{review:true}),
      sources:evidence.map(({author,label},index)=>({position:map.get(inputs[index].position),author,label}))});
    map.set(position,steps.length);
  }
  return steps;
}

function validateCopy(desk,pattern,media){
  const seats=pattern.steps.map(({method,after,review},index)=>({position:index+1,method,after,...(review&&{review:true})}));
  valid(seats.length===desk.rows.length,different,409);
  const copy=describe(desk,seats,media);
  valid(fingerprint(copy)===fingerprint(pattern.steps),
    'A role, connection or instruction differs. Check your request for excluded specialists or save a new workflow.',409);
  return seats;
}

export function workPatterns(db,{project,write,workflows,room}){
  const one=db.prepare('SELECT * FROM crew_pattern WHERE project_id=? AND id=?');
  function get(p,id){
    valid(uuid(id));
    const row=one.get(p,id);
    valid(row,'Choose a saved workflow from this project.',404);
    return {id,name:row.name,kind:row.kind,steps:JSON.parse(row.steps),source:row.source,created:row.created_at};
  }
  function keep(p,body,runner){
    exact(body,'kind','lineup','request','name','teams');
    const {lineup,request}=body;
    valid(body.kind==='pattern-save'&&uuid(lineup)&&uuid(request));
    const name=clean(body.name,'Workflow name',80);
    const seats=selections(body.teams);
    const signature=fingerprint([lineup,name,seats]);
    return write(()=>{
      const prior=db.prepare('SELECT id,signature FROM crew_pattern WHERE project_id=? AND request=?').get(p,request);
      if(prior){
        valid(prior.signature===signature,conflict,409);
        return {id:prior.id,lineup,request};
      }
      const desk=room(p,lineup,runner);
      const steps=describe(desk,seats,project(p).media);
      const id=randomUUID();
      db.prepare('INSERT INTO crew_pattern VALUES(?,?,?,?,?,?,?,?,?)')
        .run(id,p,request,lineup,signature,name,desk.lineup.kind,JSON.stringify(steps),new Date().toISOString());
      return {id,lineup,request};
    });
  }

  function start(p,body,runner){
    const directed=Object.hasOwn(body??{},'directions');
    exact(body,'kind','pattern','request','title','brief',...(directed?['directions']:[]));
    const {request,pattern}=body;
    valid(body.kind==='pattern-start'&&uuid(request));
    const title=clean(body.title,'Lineup title',100),brief=clean(body.brief,'New request',briefLimit);
    return inLineup(db,write,token=>{
      const saved=get(p,pattern);
      const old=db.prepare('SELECT id FROM crew_lineup WHERE project_id=? AND request=?').get(p,request);
      const id=workflows.lineups.save(p,{request,piece:null,kind:saved.kind,title,brief,
        ...(saved.steps.some(step=>step.response)&&{responses:saved.steps.map(step=>step.response??'')}),
        steps:saved.steps.map(step=>step.key),...(directed&&{directions:body.directions})},token);
      if(old){
        valid(db.prepare('SELECT pattern FROM pattern_run WHERE lineup=?').get(id)?.pattern===pattern,conflict,409);
      }else{
        validateCopy(room(p,id,runner),saved,project(p).media);
        db.prepare('INSERT INTO pattern_run VALUES(?,?)').run(id,pattern);
      }
      return {id,pattern,request};
    });
  }

  function attached(p,desk){
    const found=db.prepare('SELECT pattern FROM pattern_run WHERE lineup=?').get(desk.lineup.id);
    if(!found)return;
    const saved=get(p,found.pattern);
    const link={name:saved.name,id:saved.id};
    if(desk.rows.some(row=>row.work||row.transfer))return link;
    try{
      const seats=validateCopy(desk,saved,project(p).media);
      return {...link,seats};
    }catch(error){
      if(!(error instanceof StudioError))throw error;
      return {...link,issue:error.message};
    }
  }
  function view(p,pattern,before=null){
    if(pattern){
      const saved=get(p,pattern);
      const latest=db.prepare(`SELECT l.id,l.version,l.title FROM pattern_run r JOIN crew_lineup l ON l.id=r.lineup
        WHERE l.project_id=? AND r.pattern=? ORDER BY r.rowid DESC LIMIT 10`).all(p,pattern);
      return {saved,latest};
    }
    if(before!==null)get(p,before);
    const items=db.prepare(`SELECT id,name,created_at AS created,json_array_length(steps) AS count FROM crew_pattern
      WHERE project_id=? AND (? IS NULL OR rowid < (SELECT rowid FROM crew_pattern WHERE id=?))
      ORDER BY rowid DESC LIMIT 21`).all(p,before,before);
    return {items};
  }
  return {view,keep,start,attached};
}
