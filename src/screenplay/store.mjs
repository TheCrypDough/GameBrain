import {StudioError} from '../studio-fields.mjs';
import {passageNotes,discussionMarks} from './review.mjs';
import {breakdownReplies} from './breakdown-review.mjs';
import {boardDialogue,speechStages} from './dialogue.mjs';
import {stagePlays,playStages} from './stage-cut.mjs';
import {scriptPlays} from './play.mjs';
import {readScriptSelection,scriptBoards} from './shots.mjs';
import {sceneIssue,screenplayLimits as limits} from './format.mjs';

export const screenplaySchema=`
  CREATE TABLE IF NOT EXISTS screenplay_revision (
    id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES project(id),thread TEXT NOT NULL,
    version INTEGER NOT NULL CHECK(version>0),parent TEXT REFERENCES screenplay_revision(id),
    title TEXT NOT NULL,created TEXT NOT NULL,UNIQUE(thread,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS project_scripts ON screenplay_revision(project,thread,version);
  CREATE TABLE IF NOT EXISTS screenplay_scene (
    revision TEXT NOT NULL REFERENCES screenplay_revision(id),key TEXT NOT NULL,position INTEGER NOT NULL,
    heading TEXT NOT NULL,body TEXT NOT NULL,notes TEXT NOT NULL,
    decision TEXT REFERENCES chapter_decision(id),start INTEGER,end INTEGER,
    CHECK((decision IS NULL AND start IS NULL AND end IS NULL) OR
      (decision IS NOT NULL AND start IS NOT NULL AND end IS NOT NULL AND start>=0 AND end>start AND end-start<=1100)),
    PRIMARY KEY(revision,key),UNIQUE(revision,position)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS script_passage ON screenplay_scene(decision,start,end);
  CREATE TABLE IF NOT EXISTS screenplay_decision (
    id TEXT PRIMARY KEY,thread TEXT NOT NULL,revision TEXT NOT NULL REFERENCES screenplay_revision(id),
    prior TEXT UNIQUE REFERENCES screenplay_decision(id),action TEXT NOT NULL CHECK(action IN ('use','withdraw')),
    created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS script_decision ON screenplay_decision(thread);
  PRAGMA user_version=239;
`;

const uuid=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value);
const now=()=>new Date().toISOString();
function ensure(value,message='Check the screenplay fields.',code=400){
  if(!value)throw new StudioError(message,code);
}
function fields(data,list){
  ensure(data&&typeof data==='object'&&!Array.isArray(data)&&Object.keys(data).length===list.length&&list.every(k=>Object.hasOwn(data,k)));
}
function text(value,name,max,single=false){
  ensure(typeof value==='string'&&value.length<=max&&value.isWellFormed()&&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\ufffe\uffff]/u.test(value)&&(!single||!/[\r\n]/u.test(value)),
    'Use plain text up to '+max+' characters for '+name+'.');
  return single?value.trim():value.replace(/\r\n?/gu,'\n');
}
function source(pin){
  if(pin===null)return null;
  fields(pin,['decision','start','end']);
  const {decision,start,end}=pin;
  ensure(uuid(decision)&&Number.isSafeInteger(start)&&Number.isSafeInteger(end));
  return {decision,start,end};
}
function normalize(input){
  fields(input,['id','parent','fork','title','scenes']);
  const {id,parent,fork}=input;
  ensure(uuid(id)&&(parent===null||uuid(parent))&&typeof fork==='boolean'&&(!fork||parent));
  const title=text(input.title,'the script title',limits.title,true);
  ensure(title,'Give your screenplay a title.');
  ensure(Array.isArray(input.scenes)&&input.scenes.length>=1&&input.scenes.length<=limits.scenes,
    'Use between one and '+limits.scenes+' scenes in this script.');
  let total=0;
  const seen=new Set();
  const scenes=input.scenes.map(row=>{
    fields(row,['key','heading','body','notes','source']);
    ensure(uuid(row.key)&&!seen.has(row.key),'Use a different key for each scene.');
    seen.add(row.key);
    const heading=text(row.heading,'the scene heading',limits.heading,true);
    const body=text(row.body,'scene text',limits.body),notes=text(row.notes,'private notes',limits.notes);
    total+=heading.length+body.length+notes.length;
    ensure(total<=limits.total,'Keep a screenplay under '+limits.total+' characters or split it into parts.');
    return {key:row.key,heading,body,notes,source:source(row.source)};
  });
  return {id,parent,fork,title,scenes};
}
const selection=`(SELECT d.revision FROM screenplay_decision d WHERE d.thread=v.thread AND d.action='use'
  AND d.rowid=(SELECT max(rowid) FROM screenplay_decision WHERE thread=v.thread))`;
const latest=`(SELECT id FROM screenplay_revision WHERE thread=v.thread ORDER BY version DESC LIMIT 1)`;
const pinSql='WHERE v.project=? AND s.decision=? AND s.start=? AND s.end=?';

export function screenplaySources(db,p){
  return db.prepare(`SELECT * FROM (
    SELECT v.id,v.title,v.version,s.key,s.position,s.decision,s.start,s.end,
      d.chapter,d.revision,c.version AS sourceVersion,${latest} AS latest,${selection} AS chosen
    FROM screenplay_revision v JOIN screenplay_scene s ON v.id=s.revision
    JOIN chapter_decision d ON d.id=s.decision AND d.action='approve'
    JOIN chapter_version c ON c.id=d.revision AND c.project_id=v.project AND c.chapter=d.chapter
    WHERE v.project=?
  ) WHERE id=chosen OR id=latest ORDER BY chapter,sourceVersion DESC,start,end,version DESC,position`).all(p);
}

export function createScreenplays(db,write,book){
  const version=db.prepare('SELECT * FROM screenplay_revision WHERE project=? AND id=?');
  const list=db.prepare(`SELECT v.id,v.thread,v.version,v.title,v.parent,
      ${latest} AS latest,${selection} AS chosen,(SELECT count(*) FROM screenplay_scene WHERE revision=v.id) AS count
    FROM screenplay_revision v WHERE v.project=? ORDER BY v.rowid DESC`);
  const history=db.prepare(`SELECT d.id,d.revision,d.action,d.created,v.version
    FROM screenplay_decision d JOIN screenplay_revision v ON d.revision=v.id
    WHERE d.thread=? AND v.project=? ORDER BY d.rowid DESC`);
  const scenesOf=db.prepare('SELECT * FROM screenplay_scene WHERE revision=? ORDER BY position');
  const insert=db.prepare(`INSERT INTO screenplay_scene
    (revision,key,position,heading,body,notes,decision,start,end) VALUES (?,?,?,?,?,?,?,?,?)`);
  const current=db.prepare('SELECT id FROM screenplay_revision WHERE thread=? ORDER BY version DESC LIMIT 1');
  function read(p,id){
    const row=uuid(id)&&version.get(p,id);
    ensure(row,'Open a screenplay in this project.',404);
    const scenes=scenesOf.all(id).map(({key,heading,body,notes,decision,start,end})=>
      ({key,heading,body,notes,source:decision?{decision,start,end}:null}));
    return {...row,scenes,latest:current.get(row.thread).id};
  }
  function open(p,id){
    const row=read(p,id),decisions=history.all(row.thread,p);
    const decision=decisions[0];
    const links=row.scenes.map(x=>x.source?book.passage(p,x.source):null);
    const problems=row.scenes.flatMap((x,i)=>{
      const issue=sceneIssue(x);
      return [issue,links[i]?.changed?'The chapter approval changed. Choose a current passage or unlink this scene.':'']
        .filter(Boolean).map(reason=>({index:i,reason}));
    });
    return {...row,links,decisions,problems,boards:scriptBoards(db,p,row.id),plays:scriptPlays(db,p,row.id),prior:decision?.id??null,chosen:decision?.action==='use'?decision.revision:null};
  }
  function save(p,input,beforeInsert){
    const {id,parent,fork,title,scenes}=normalize(input);
    return write(()=>{
      const previous=parent&&read(p,parent);
      const thread=previous&&!fork?previous.thread:id;
      const number=previous&&!fork?previous.version+1:1;
      const retry=db.prepare('SELECT project FROM screenplay_revision WHERE id=?').get(id);
      if(retry){
        ensure(retry.project===p,'This save belongs to another project.',409);
        const saved=read(p,id);
        ensure(saved.thread===thread&&saved.version===number&&saved.parent===parent&&
          saved.title===title&&JSON.stringify(saved.scenes)===JSON.stringify(scenes),'Start a new save for these edits.',409);
        return id;
      }
      ensure(!previous||previous.latest===parent||fork,'A newer draft exists. Save this as an alternative to keep both.',409);
      beforeInsert?.();
      const inherited=new Map(previous?.scenes.map(x=>[x.key,x.source]));
      for(const item of scenes)if(item.source){
        const pin=book.passage(p,item.source);
        ensure(!pin.changed||JSON.stringify(inherited.get(item.key))===JSON.stringify(item.source),
          'The chapter approval changed. Select a current passage or unlink it before saving.',409);
      }
      db.prepare('INSERT INTO screenplay_revision(id,project,thread,version,parent,title,created) VALUES (?,?,?,?,?,?,?)')
        .run(id,p,thread,number,parent,title,now());
      for(const [i,s] of scenes.entries())insert.run(id,s.key,i,s.heading,s.body,s.notes,
        s.source?.decision??null,s.source?.start??null,s.source?.end??null);
      return id;
    });
  }
  function decide(p,input){
    fields(input,['id','revision','prior','action']);
    const {id,revision,prior,action}=input;
    ensure(uuid(id)&&uuid(revision)&&(prior===null||uuid(prior))&&['use','withdraw'].includes(action));
    return write(()=>{
      const row=open(p,revision);
      const already=db.prepare('SELECT * FROM screenplay_decision WHERE id=?').get(id);
      if(already){
        ensure(already.revision===revision&&already.prior===prior&&already.action===action,
          'Reopen the production decision.',409);
        return id;
      }
      ensure(row.prior===prior,'Another decision was made. Reopen this script.',409);
      if(action==='use'){
        ensure(row.chosen!==revision,'This script version is already selected.',409);
        ensure(!row.problems.length,'Check the scene issues and sources before choosing this version.',409);
      }else ensure(row.chosen===revision,'Withdraw the current production version.',409);
      db.prepare('INSERT INTO screenplay_decision(id,thread,revision,prior,action,created) VALUES(?,?,?,?,?,?)')
        .run(id,row.thread,revision,prior,action,now());
      return id;
    });
  }
  function uses(p,{decision,start,end}){
    return db.prepare(`SELECT v.id,v.title,v.version,s.heading,s.key,s.position,
      ${latest} AS latest,${selection} AS chosen
      FROM screenplay_revision v JOIN screenplay_scene s ON v.id=s.revision
      ${pinSql} ORDER BY v.rowid DESC,s.position`).all(p,decision,start,end);
  }
  return {dialogue:(p,board,reading)=>boardDialogue(db,p,board,reading),speechStages:(p,path)=>speechStages(db,p,path),
    notes:(p,script,subject,token)=>passageNotes(db,p,script,subject,token),
    marks:(p,script)=>discussionMarks(db,p,script),
    breakdownReplies:(p,script,notes)=>breakdownReplies(db,p,script,notes),
    open,save,decide,uses,stagePlays:(p,board,lab)=>stagePlays(db,p,board,lab),playStages:(p,id)=>playStages(db,p,id),
    film:(p,path,history)=>readScriptSelection(db,p,path,history),shelf:p=>list.all(p)};
}
