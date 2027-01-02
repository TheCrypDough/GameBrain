import { randomUUID } from 'node:crypto';
import { choice,required,StudioError } from '../studio-fields.mjs';
import { firstOutput,formats,keys,limits,maxOutputs,mediaFor,stages,suggestOutputs,verdicts,visionLimit } from './plan.mjs';
import { packet } from './review.mjs';
import {productionCasting} from './casting.mjs';
import {pieceWork} from './work.mjs';
import {audiences} from './audience-store.mjs';
import {checkRetest,retestAdvice} from './retest.mjs';
import {adviseFirstPass,leadReview} from './starter-lead.mjs';
import {starterDiscussion} from './starter-crew.mjs';
import {reviewChoice} from './choice-review.mjs';
import {observationReference,improveTest,feedbackFor} from './improve.mjs';

// A name chosen for the creator's own Studio never renames a listing,
// changes a release snapshot or becomes part of a team's instructions.
export const workingTitleSchema=`
  CREATE TABLE IF NOT EXISTS studio_working_title (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    prior TEXT REFERENCES studio_working_title(id), value TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS studio_names ON studio_working_title(project_id);
  PRAGMA user_version=244;
`;

export const productionSchema=`
  CREATE TABLE IF NOT EXISTS production_plan (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, parent TEXT REFERENCES production_plan(id),
    vision TEXT NOT NULL, created_at TEXT NOT NULL,
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS production_output (
    id TEXT PRIMARY KEY, plan_id TEXT NOT NULL REFERENCES production_plan(id),
    position INTEGER NOT NULL, lineage TEXT NOT NULL,
    spec TEXT NOT NULL, UNIQUE(plan_id,position), UNIQUE(plan_id,lineage)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS production_project (
    lineage TEXT PRIMARY KEY, output_id TEXT UNIQUE NOT NULL REFERENCES production_output(id),
    project_id TEXT UNIQUE NOT NULL REFERENCES project(id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS production_observation (
    id TEXT PRIMARY KEY, output_id TEXT NOT NULL REFERENCES production_output(id),
    note TEXT NOT NULL, evidence TEXT NOT NULL, created_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS production_tests ON production_observation(output_id,created_at);
  PRAGMA user_version = 118;
`;

function shape(data,allowed){
  if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).some(k=>!allowed.includes(k)))
    throw new StudioError('Check the production fields and try again.');
}
function id(value){
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value))
    throw new StudioError('Choose a saved item.');
  return value;
}
function field(value,key,max,optional=false){
  if(typeof value!=='string'||!value.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(value))
    throw new StudioError('Use plain text for '+key+'.');
  const clean=value.replace(/\r\n?/gu,'\n').trim();
  return optional&&!clean?'':required(clean,key,max);
}
function normalize(data){
  shape(data,['id','parent','vision','outputs']);
  if(!Array.isArray(data.outputs)||!data.outputs.length||data.outputs.length>maxOutputs)
    throw new StudioError('Keep 1 to '+maxOutputs+' pieces in this plan.');
  const used=new Set();
  const outputs=data.outputs.map(row=>{
    shape(row,['source','kind',...keys]);
    const source=row.source==null?null:id(row.source);
    if(source&&used.has(source))throw new StudioError('Give each piece its own starting point.');
    if(source)used.add(source);
    const kind=choice(row.kind,formats,'format');
    const result={...firstOutput(kind),source};
    for(const key of keys)result[key]=field(row[key],key,limits[key],key!=='name');
    return result;
  });
  return {id:id(data.id),parent:data.parent==null?null:id(data.parent),
    vision:field(data.vision,'Your idea',visionLimit),outputs};
}
const proofs={work:'Saved editor version',revision:'Studio revision',asset:'Library version',external:'Outside build or observation'};
function observation(data){
  const fields={where:180,label:180,observed:600,keep:300,next:300};
  shape(data,['id','stage','result','proof','retest','advice',...Object.keys(fields)]);
  const proof=choice(data.proof,proofs,'source');
  const note={stage:choice(data.stage,stages,'test'),result:choice(data.result,verdicts,'result'),proof};
  for(const [key,max] of Object.entries(fields))note[key]=field(data[key],key,max,key==='keep'||(key==='next'&&note.result==='pass'));
  if(proof!=='external')id(note.label);
  if(data.retest!==undefined||data.advice!==undefined)note.retest=id(data.retest);
  if(data.advice!==undefined)note.advice=id(data.advice);
  return {id:id(data.id),note:JSON.stringify(note)};
}
const missing=()=>{throw new StudioError('Choose a production in this project.',404)};
const outdated=()=>{throw new StudioError('This production has changed. Open the latest plan before saving.',409)};
const selectOutput=`SELECT o.*,p.project_id AS owner,p.version,p.vision,c.project_id AS project,
  (SELECT json_group_array(json_object('stage',stage,'result',result) ORDER BY written DESC,entry DESC) FROM (
    SELECT json_extract(note,'$.stage') AS stage,json_extract(note,'$.result') AS result,created_at AS written,rowid AS entry,
      row_number() OVER (PARTITION BY json_extract(note,'$.stage') ORDER BY created_at DESC,rowid DESC) AS sequence
    FROM production_observation WHERE output_id=o.id
  ) WHERE sequence=1) AS trials
  FROM production_output o JOIN production_plan p ON p.id=o.plan_id
  LEFT JOIN production_project c ON c.lineage=o.lineage`;
function item(row){
  const trials=JSON.parse(row.trials);
  return {id:row.id,plan:row.plan_id,version:row.version,project:row.project,
    trials,last:trials[0]??null,...JSON.parse(row.spec)};
}
const now=()=>new Date().toISOString();

export function productions(db,write,{project,studioIdea,insertProject,activeHold,actors}){
  function workingTitle(owner){
    project(owner);
    return db.prepare('SELECT id,value FROM studio_working_title WHERE project_id=? ORDER BY rowid DESC LIMIT 1')
      .get(owner)??{id:'',value:''};
  }
  function name(owner,fields){
    shape(fields,['request','prior','title']);
    const request=id(fields.request),prior=fields.prior===''?null:id(fields.prior);
    const title=field(fields.title,'working title',120,true);
    if(/[\p{Cc}\u2028\u2029]/u.test(title))throw new StudioError('Keep the working title on one line.');
    return write(()=>{
      const current=workingTitle(owner);
      const existing=db.prepare('SELECT * FROM studio_working_title WHERE id=?').get(request);
      if(existing){
        if(existing.project_id!==owner||existing.prior!==prior||existing.value!==title)
          throw new StudioError('Reopen the project before naming it again.',409);
        return current;
      }
      if((current.id||null)!==prior)throw new StudioError('The working title changed. Reopen this project before naming it again.',409);
      if(current.value===title)return current;
      db.prepare('INSERT INTO studio_working_title VALUES (?,?,?,?,?)').run(request,owner,prior,title,now());
      return {id:request,value:title};
    });
  }
  function start(owner){
    const p=project(owner),idea=studioIdea(owner);
    const vision=idea?.body||p.description;
    const suggested=suggestOutputs(vision,p.media);
    const outputs=idea?.direction==='interactive'?
      [suggested.find(row=>row.kind==='interactive')??firstOutput('interactive')]:suggested;
    return {vision,outputs};
  }
  function latestId(owner){
    return db.prepare('SELECT id FROM production_plan WHERE project_id=? ORDER BY version DESC LIMIT 1').get(owner)?.id??null;
  }
  function history(owner){
    project(owner);
    return db.prepare(`SELECT p.id,p.version,p.created_at,o.id AS output FROM production_plan p
      JOIN production_output o ON o.plan_id=p.id AND o.position=0 WHERE p.project_id=? ORDER BY p.version DESC`).all(owner);
  }
  function open(owner,plan){
    const head=db.prepare('SELECT id,version,parent,vision,created_at FROM production_plan WHERE project_id=? AND id=?').get(owner,id(plan));
    if(!head)missing();
    const outputs=db.prepare(selectOutput+' WHERE o.plan_id=? ORDER BY position').all(plan).map(item);
    return {...head,outputs};
  }
  function latest(owner){
    project(owner);
    const current=latestId(owner);
    return current?open(owner,current):null;
  }
  function row(owner,key){
    return db.prepare(selectOutput+' WHERE p.project_id=? AND o.id=?').get(owner,id(key))||missing();
  }
  function startingPiece(target,key){
    const record=db.prepare(selectOutput+' WHERE o.id=? AND coalesce(c.project_id,p.project_id)=?')
      .get(id(key),target);
    if(!record)missing();
    const selected=item(record);
    return {selected,saved:open(record.owner,selected.plan),
      link:'/studio/projects/'+record.owner+'/production/'+selected.plan+'/'+selected.id};
  }
  function output(owner,key){
    const notes=db.prepare('SELECT * FROM production_observation WHERE output_id=? ORDER BY created_at DESC,rowid DESC').all(id(key))
      .map(n=>({id:n.id,...JSON.parse(n.note),evidence:JSON.parse(n.evidence),created:n.created_at}));
    return {...item(row(owner,key)),notes};
  }
  function save(owner,data){
    return write(()=>insertPlan(owner,data));
  }
  function insertPlan(owner,data){
    const {id:plan,parent,vision,outputs}=normalize(data);
    project(owner);
    const prior=db.prepare('SELECT * FROM production_plan WHERE id=?').get(plan);
    if(prior){
      const rows=db.prepare('SELECT spec FROM production_output WHERE plan_id=? ORDER BY position').all(plan);
      if(prior.project_id!==owner||prior.parent!==parent||prior.vision!==vision||rows.length!==outputs.length||
         rows.some((r,i)=>r.spec!==JSON.stringify(outputs[i])))outdated();
      return open(owner,plan);
    }
    if(latestId(owner)!==parent)outdated();
    const version=parent?db.prepare('SELECT version FROM production_plan WHERE id=?').get(parent).version+1:1;
    db.prepare('INSERT INTO production_plan VALUES (?,?,?,?,?,?)').run(plan,owner,version,parent,vision,now());
    outputs.forEach((spec,i)=>{
      const previous=spec.source&&db.prepare(selectOutput+' WHERE o.plan_id=? AND o.id=?').get(parent,spec.source);
      if(spec.source&&!previous)outdated();
      if(previous?.project&&mediaFor(spec.kind)!==project(previous.project).media)
        throw new StudioError('Add a new piece to change the type of a linked project.',409);
      const key=randomUUID();
      db.prepare('INSERT INTO production_output VALUES (?,?,?,?,?)').run(key,plan,i,previous?.lineage||key,JSON.stringify(spec));
    });
    return open(owner,plan);
  }
  function origin(child){
    return db.prepare(`SELECT p.project_id AS owner,c.output_id AS output,p.id AS plan,p.version
      FROM production_project c JOIN production_output o ON o.id=c.output_id
      JOIN production_plan p ON p.id=o.plan_id WHERE c.project_id=?`).get(child);
  }
  function separate(owner,key){
    return write(()=>{
      const selected=row(owner,key);
      if(selected.project)return selected.project;
      if(selected.plan_id!==latestId(owner))outdated();
      // Public-facing project fields must never be seeded with private text.
      const child=insertProject({title:'Untitled project · '+key.slice(0,8),creator:project(owner).creator,
        media:mediaFor(item(selected).kind),description:'A project in development.'});
      db.prepare('INSERT INTO production_project VALUES (?,?,?)').run(selected.lineage,key,child);
      return child;
    });
  }
  const revisionSql=`SELECT v.id,v.project_id AS project,v.label,v.created_at,
    EXISTS(SELECT 1 FROM listing l JOIN release r ON r.id=l.release_id
      WHERE r.revision_id=v.id AND r.withdrawn_at IS NULL AND ${activeHold('v.id')} IS NULL) AS listed
    FROM revision v WHERE v.project_id IN (?,?)`;
  const assetSql=`SELECT v.id,p.project_id AS project,a.title||' · '||v.label AS label,v.sha256,v.created_at
    FROM project_library_version p JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
    WHERE p.project_id IN (?,?)`;
  const work=pieceWork(db,write,{row,id,startingPiece,actors,latestId});
  function sources(owner,key){
    const related=row(owner,key).project;
    return {revision:db.prepare(revisionSql+' ORDER BY v.created_at DESC').all(owner,related),
      asset:db.prepare(assetSql+' ORDER BY v.created_at DESC').all(owner,related)};
  }
  function record(owner,key,data){
    const clean=observation(data);
    return write(()=>{
      const selected=row(owner,key);
      const old=db.prepare('SELECT output_id,note FROM production_observation WHERE id=?').get(clean.id);
      if(old){
        if(old.output_id!==key||old.note!==clean.note)outdated();
        return;
      }
      if(selected.plan_id!==latestId(owner))outdated();
      const note=JSON.parse(clean.note),{proof,label}=note;
      checkRetest(db,owner,selected,note);
      const evidence=proof==='external'?{label}:proof==='work'?work.evidence(owner,selected,label):
        db.prepare((proof==='revision'?revisionSql:assetSql)+' AND v.id=?')
        .get(owner,selected.project,label);
      if(!evidence)throw new StudioError('Choose a revision or asset in this production.',404);
      db.prepare('INSERT INTO production_observation VALUES (?,?,?,?,?)').run(clean.id,key,clean.note,JSON.stringify(evidence),now());
    });
  }
  return {start,latest,open,history,output,startingPiece,save,separate,origin,record,sources,workingTitle,name,
    work,cast:productionCasting(db,write,{project,latest,actors,id,work,origin}),
    audience:audiences(db,write,{row,latestId,id,shape,field,start,insertPlan}),
    starterDiscussion:(owner,subject,reply,judge)=>{
      const source=starterDiscussion(db,owner,subject,reply);
      return {...source,supervision:adviseFirstPass(db,owner,source,judge)};
    },
    leadDraft:(owner,subject)=>leadReview.reference(db,owner,subject),
    choiceReview:(owner,subject)=>reviewChoice(db,owner,subject),
    improvement(owner,test){
      const ref=db.prepare(observationReference).get(owner,id(test));
      if(!ref)missing();
      const entry=output(owner,ref.output);
      return improveTest(entry,entry.notes.find(n=>n.id===test));
    },
    retests(owner,entry){return retestAdvice(db,owner,entry);},
    feedback(owner,entry,token=null){
      return feedbackFor(db,owner,entry,token);
    },
    export(owner,key,includeCreative=false){
      const selected=row(owner,key);
      return packet(item(selected),includeCreative===true?selected.vision:undefined);
    }};
}
