import {StudioError} from '../studio-fields.mjs';
import {media} from './continuity.mjs';
import {checkKnowledge,knowledgeStore} from './knowledge-store.mjs';
import {maxChapters} from './reading-copy.mjs';

// An outline is a private arrangement. Its rows refer to immutable chapter
// versions. It cannot grant adaptation rights or replace a chapter decision.
export const outlineSchema=`
  CREATE TABLE IF NOT EXISTS story_outline (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    thread TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
    parent TEXT REFERENCES story_outline(id), title TEXT NOT NULL,
    medium TEXT NOT NULL, note TEXT NOT NULL, steps TEXT NOT NULL,
    created TEXT NOT NULL, UNIQUE(thread,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS outline_versions ON story_outline(project,thread,version);
  PRAGMA user_version=236;
`;

// A link records the chosen order only. The author can revise every word.
export const outlineReadingSchema=`
  CREATE TABLE IF NOT EXISTS story_outline_reading (
    outline TEXT PRIMARY KEY REFERENCES story_outline(id),
    mission TEXT NOT NULL REFERENCES mission(id),
    task TEXT NOT NULL REFERENCES mission_task(id),
    seat INTEGER NOT NULL CHECK(seat BETWEEN 0 AND 4)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS outline_source_task ON story_outline_reading(task);
  PRAGMA user_version=254;
`;

function ensure(ok,message='Check the outline fields.',status=400){
  if(!ok)throw new StudioError(message,status);
}
function fields(value,keys){
  ensure(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&
    keys.every(k=>Object.hasOwn(value,k)));
}
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
function clean(value,limit,oneLine=false){
  ensure(typeof value==='string'&&value.isWellFormed()&&value.length<=limit&&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(value)&&(!oneLine||value.trim()&&!/[\r\n]/u.test(value)),
    oneLine?'Use a title on one line, up to '+limit+' characters.':'Use plain text, up to '+limit+' characters.');
  return value.trim().replace(/\r\n?/gu,'\n');
}

export function createOutlines(db,write){
  const knowledge=knowledgeStore(db);
  const one=db.prepare('SELECT * FROM story_outline WHERE project=? AND id=?');
  const latest=db.prepare('SELECT id FROM story_outline WHERE project=? AND thread=? ORDER BY version DESC LIMIT 1');
  const entry=db.prepare('SELECT chapter FROM chapter_version WHERE project_id=? AND id=?');
  const shelf=db.prepare(`SELECT id,thread,title,version,medium,parent,created,json_array_length(steps) AS count
    FROM story_outline WHERE project=? ORDER BY rowid DESC`);
  function open(p,id){
    const row=uuid(id)&&one.get(p,id);
    ensure(row,'Open an outline in this project.',404);
    return {...row,steps:JSON.parse(row.steps),knowledge:JSON.parse(knowledge.text(id)),latest:latest.get(p,row.thread).id};
  }
  const origin=db.prepare(`SELECT r.mission,r.seat,r.task,t.specialist AS reader,
      (t.input ->> '$.writerRoom.start')+1 AS first,
      coalesce((t.input ->> '$.writerRoom.positions[#-1]')-(t.input ->> '$.writerRoom.start')+1,
               t.input ->> '$.writerRoom.count') AS count
    FROM story_outline_reading r JOIN story_outline s ON s.id=r.outline
    JOIN mission m ON m.id=r.mission AND m.project_id=s.project
    JOIN mission_task t ON t.id=r.task JOIN mission a ON a.id=t.mission_id AND a.project_id=s.project
    WHERE s.project=? AND s.id=? AND t.input ->> '$.writerRoom.first'=s.parent`);
  function save(p,input,verify){
    const linked=input&&Object.hasOwn(input,'reading');
    fields(input,['id','parent','fork','title','medium','note','steps',...(input&&Object.hasOwn(input,'knowledge')?['knowledge']:[]),...(linked?['reading']:[])]);
    if(linked){
      fields(input.reading,['mission','seat']);
      const {seat,mission}=input.reading;
      ensure(typeof verify==='function'&&input.parent&&uuid(mission)&&Number.isSafeInteger(seat)&&seat>=0&&seat<=4,
        'Choose a reply from this original outline.');
    }
    const {id,parent,fork,medium,steps}=input;
    ensure(uuid(id)&&(parent===null||uuid(parent))&&typeof fork==='boolean'&&(!fork||parent!==null));
    ensure(typeof medium==='string'&&Object.hasOwn(media,medium));
    ensure(Array.isArray(steps)&&steps.length>0&&steps.length<=maxChapters,
      'Keep between 1 and '+maxChapters+' beats in an outline.');
    const title=clean(input.title,100,true),note=clean(input.note,1800);
    const seen=new Set();
    const prepared=steps.map(step=>{
      fields(step,['key','title','detail','revision','needs']);
      const {key,revision,needs}=step;
      ensure(uuid(key)&&!seen.has(key)&&(revision===null||uuid(revision))&&(needs===null||uuid(needs)));
      seen.add(key);
      return {key,title:clean(step.title,100,true),detail:clean(step.detail,500),revision,needs};
    });
    for(const step of prepared)if(step.needs)
      ensure(seen.has(step.needs)&&step.needs!==step.key,'Choose another beat as the setup.');
    const transact=operation=>db.isTransaction?operation():write(operation);
    return transact(()=>{
      const before=parent&&open(p,parent);
      const facts=checkKnowledge(Object.hasOwn(input,'knowledge')?input.knowledge:before?.knowledge??[],seen);
      const credit=linked?verify(p,before,input.reading,prepared,medium):null;
      const thread=!before||fork?id:before.thread;
      const version=!before||fork?1:before.version+1;
      const row={id,parent,thread,version,title,medium,note,steps:JSON.stringify(prepared)};
      const prior=db.prepare('SELECT * FROM story_outline WHERE id=?').get(id);
      if(prior){
        const receipt=origin.get(p,id);
        const same=credit?receipt?.mission===credit.mission&&receipt.task===credit.task&&receipt.seat===credit.seat:!receipt;
        ensure(same&&prior.project===p&&JSON.stringify(facts)===knowledge.text(id)&&Object.entries(row).every(([key,value])=>prior[key]===value),
          'This save was already used. Reload the outline.',409);
        return id;
      }
      ensure(!before||fork||before.latest===parent,'A newer version exists. Keep your edits as an alternative.',409);
      const chapters=new Set();
      for(const {revision} of prepared)if(revision){
        const chapter=entry.get(p,revision)?.chapter;
        ensure(chapter&&!chapters.has(chapter),'Use one saved version per chapter from this project.');
        chapters.add(chapter);
      }
      db.prepare('INSERT INTO story_outline(id,project,thread,version,parent,title,medium,note,steps,created) VALUES (?,?,?,?,?,?,?,?,?,?)')
        .run(id,p,thread,version,parent,title,medium,note,row.steps,new Date().toISOString());
      knowledge.keep(p,id,medium,facts,before);
      if(credit)db.prepare('INSERT INTO story_outline_reading(outline,mission,task,seat) VALUES (?,?,?,?)')
        .run(id,credit.mission,credit.task,credit.seat);
      return id;
    });
  }
  return {open,save,reading:(p,id)=>origin.get(p,id),shelf:p=>shelf.all(p)};
}
