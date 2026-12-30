import {StudioError,choice} from '../studio-fields.mjs';
import {saveBeatDraft} from './outline-beat.mjs';
import {createBookEditions} from './book-editions.mjs';
import {createOutlines} from './outline-store.mjs';
import {createContinuity} from './continuity.mjs';
import {traceConsequences} from './consequences.mjs';
import {lookInStory} from './look.mjs';
import {connection} from './challenge.mjs';
import {passageProgress} from './progress.mjs';
import {searchStory} from './find.mjs';
import {editionMap} from './edition-map.mjs';
import {chapterMap,workFromApproval} from './chapter-map.mjs';
import {pitchOpenings} from '../production/plan.mjs';

export const chapterLimit=60000;
export const draftComparisonSchema=`
  CREATE TABLE IF NOT EXISTS chapter_comparison (
    revision TEXT PRIMARY KEY REFERENCES chapter_version(id),
    source_a TEXT NOT NULL REFERENCES chapter_version(id),
    source_b TEXT NOT NULL REFERENCES chapter_version(id),
    reason TEXT NOT NULL,
    CHECK(source_a<>source_b AND revision<>source_a AND revision<>source_b)
  ) STRICT;
  PRAGMA user_version=233;
`;
export const manuscriptSchema=`
  CREATE TABLE IF NOT EXISTS chapter_version (
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    chapter TEXT NOT NULL, version INTEGER NOT NULL, parent TEXT REFERENCES chapter_version(id),
    title TEXT NOT NULL, body TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(chapter,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS manuscript_chapters ON chapter_version(project_id,chapter,version);
  CREATE TABLE IF NOT EXISTS chapter_decision (
    id TEXT PRIMARY KEY, chapter TEXT NOT NULL, revision TEXT NOT NULL REFERENCES chapter_version(id),
    prior TEXT REFERENCES chapter_decision(id), action TEXT NOT NULL CHECK(action IN ('approve','withdraw')),
    created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS chapter_decisions ON chapter_decision(chapter);
  CREATE TABLE IF NOT EXISTS beat_passage (
    take TEXT PRIMARY KEY REFERENCES beat_take(id),
    decision TEXT NOT NULL REFERENCES chapter_decision(id),
    start INTEGER NOT NULL CHECK(start>=0), end INTEGER NOT NULL CHECK(end>start)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS passage_decisions ON beat_passage(decision);
  PRAGMA user_version=159;
`;
const now=()=>new Date().toISOString();
const stale=()=>{throw new StudioError('The chapter or its approval changed. Reopen it before continuing.',409)};
function requireUuid(value){
  if(typeof value!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(value))
    throw new StudioError('Choose a saved chapter or reopen the form.');
  return value;
}
function shape(input,fields){
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==fields.length||
    !fields.every(field=>Object.hasOwn(input,field)))throw new StudioError('Check the chapter fields.');
}
function clean(value,size,label){
  const s=typeof value==='string'?value.replace(/\r\n?/gu,'\n'):'';
  if(!s.trim()||s.length>size||!s.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(s))
    throw new StudioError(label+' needs 1–'+size+' characters of plain text.');
  return s;
}
export function manuscriptPitch({requestId,formats,brief}){
  if(!Object.hasOwn(pitchOpenings,formats))throw new StudioError('Choose an opening for the pitch.');
  const text=clean(brief,1550,'Pitch').trim();
  return {requestId:requireUuid(requestId),brief:[pitchOpenings[formats],text].filter(Boolean).join('\n\n')};
}
const chapterRevisionSql='SELECT * FROM chapter_version WHERE project_id=? AND id=?';
const chapterHistorySql=`SELECT v.id,v.title,v.version,v.created FROM chapter_version v WHERE v.project_id=? AND v.chapter=? ORDER BY v.version DESC`;
const latestChapterDecisionSql=`SELECT d.id,d.revision,d.action,v.version FROM chapter_decision d JOIN chapter_version v ON v.id=d.revision
  WHERE d.chapter=? ORDER BY d.rowid DESC LIMIT 1`;
export function createManuscript(db,write,project,insertProject){
  function list(p){
    project(p);
    return db.prepare(`SELECT v.id,v.version,v.title,v.created FROM chapter_version first
      JOIN chapter_version v ON first.chapter=v.chapter AND v.version=(
        SELECT max(version) FROM chapter_version WHERE chapter=first.chapter)
      WHERE first.project_id=? AND first.version=1 ORDER BY first.rowid`).all(p);
  }
  // The reading desk needs each version's label, never every draft's text.
  function catalog(p){
    project(p);
    const rows=db.prepare(`SELECT v.id,v.chapter,v.version,v.title,length(v.body) AS characters
      FROM chapter_version first JOIN chapter_version v ON v.chapter=first.chapter AND v.project_id=first.project_id
      WHERE first.project_id=? AND first.version=1 ORDER BY first.rowid,v.version DESC`).all(p);
    return [...Map.groupBy(rows,v=>v.chapter).values()];
  }
  function open(p,id){
    const row=db.prepare(chapterRevisionSql).get(p,requireUuid(id));
    if(!row)throw new StudioError('Choose a chapter from this project.',404);
    const history=db.prepare(chapterHistorySql).all(p,row.chapter);
    const decision=db.prepare(latestChapterDecisionSql).get(row.chapter);
    const accepted=decision?.action==='approve'?{id:decision.id,revision:decision.revision,version:decision.version}:null;
    return {...row,history,latest:history[0].id,lastDecision:decision?.id??null,accepted};
  }
  // Both entry points hold the same Studio transaction. A failed first
  // chapter must never leave a hollow project behind on the home screen.
  function writeDraft(p,input){
    shape(input,['id','title','parent','body']);
    const id=requireUuid(input.id),parent=input.parent===null?null:requireUuid(input.parent);
    const title=clean(input.title,100,'Chapter title').trim();
    if(title.includes('\n'))throw new StudioError('Keep the chapter title on one line.');
    const body=clean(input.body,chapterLimit,'Chapter');
    project(p);
    const old=db.prepare('SELECT * FROM chapter_version WHERE id=?').get(id);
    if(old){
      if(old.project_id!==p||old.parent!==parent||old.title!==title||old.body!==body)stale();
      return open(p,id);
    }
    const previous=parent?open(p,parent):null;
    if(previous&&previous.latest!==parent)stale();
    db.prepare('INSERT INTO chapter_version VALUES(?,?,?,?,?,?,?,?)').run(
      id,p,previous?.chapter??id,(previous?.version??0)+1,parent,title,body,now());
    return open(p,id);
  }
  function save(p,input){
    return db.isTransaction?writeDraft(p,input):write(()=>writeDraft(p,input));
  }
  // Read these notes only on the author's desk. A normal open is also used
  // to assemble adaptations, reading copies and selected crew context.
  function comparison(p,revision){
    return db.prepare(`SELECT a.id AS first,a.title AS titleA,a.version AS versionA,
        b.id AS second,b.title AS titleB,b.version AS versionB,c.reason
      FROM chapter_comparison c JOIN chapter_version v ON v.id=c.revision
      JOIN chapter_version a ON c.source_a=a.id AND a.project_id=v.project_id
      JOIN chapter_version b ON c.source_b=b.id AND b.project_id=v.project_id
      WHERE v.project_id=? AND v.id=?`).get(p,requireUuid(revision));
  }
  function combine(p,input){
    shape(input,['id','parent','title','body','first','second','reason']);
    return write(()=>{
      const {id,parent,title,body,first,second}=input;
      const a=open(p,first),b=open(p,second);
      if(first===second)throw new StudioError('Choose two different drafts.');
      if(parent!==null&&parent!==first&&!(parent===second&&a.chapter===b.chapter))
        throw new StudioError('Continue the first chapter or start a separate chapter.');
      const reason=typeof input.reason==='string'&&!input.reason.trim()?'':clean(input.reason,1200,'Writing note').trim();
      const prior=db.prepare('SELECT 1 FROM chapter_version WHERE id=?').get(requireUuid(id));
      if(prior){
        const receipt=comparison(p,id);
        if(receipt?.first!==first||receipt.second!==second||receipt.reason!==reason)stale();
      }
      const result=writeDraft(p,{id,parent,title,body});
      if(!prior)db.prepare('INSERT INTO chapter_comparison(revision,source_a,source_b,reason) VALUES(?,?,?,?)')
        .run(id,first,second,reason);
      return result;
    });
  }
  function start(input){
    shape(input,['id','work','title','body']);
    const {id,title,body}=input;
    const name=clean(input.work,120,'Project title').trim();
    if(name.includes('\n'))throw new StudioError('Keep the project title on one line.');
    return write(()=>{
      const prior=db.prepare('SELECT project_id FROM chapter_version WHERE id=?').get(requireUuid(id));
      if(prior&&project(prior.project_id).title!==name)stale();
      const p=prior?.project_id??insertProject({title:name,creator:'Studio',media:'content',description:'A project in development.'});
      writeDraft(p,{id,parent:null,title,body});
      return p;
    });
  }
  function decide(p,input){
    shape(input,['id','revision','action','prior']);
    const id=requireUuid(input.id),revision=requireUuid(input.revision),prior=input.prior===null?null:requireUuid(input.prior);
    const action=choice(input.action,{approve:true,withdraw:true},'chapter decision');
    return write(()=>{
      const chapter=open(p,revision);
      const old=db.prepare('SELECT * FROM chapter_decision WHERE id=?').get(id);
      if(old){
        if(old.revision!==revision||old.action!==action||old.prior!==prior)stale();
        return chapter;
      }
      if(chapter.lastDecision!==prior)stale();
      if(action==='approve'?(chapter.latest!==revision||chapter.accepted?.revision===revision):chapter.accepted?.revision!==revision)stale();
      db.prepare('INSERT INTO chapter_decision VALUES(?,?,?,?,?,?)').run(id,chapter.chapter,revision,prior,action,now());
      return open(p,revision);
    });
  }
  // Textarea offsets and String.slice both count UTF-16 code units in LF text.
  // A repeated sentence is a different source even if its wording is identical.
  function passage(p,pin){
    shape(pin,['decision','start','end']);
    const {decision,start,end}=pin;
    const row=db.prepare(`SELECT v.id,v.version,v.chapter,v.title,v.body FROM chapter_decision d
      JOIN chapter_version v ON v.id=d.revision WHERE d.id=? AND v.project_id=? AND d.action='approve'`).get(requireUuid(decision),p);
    if(!row)throw new StudioError('Choose a chapter approved for this project.',404);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end>row.body.length||end<=start||end-start>1100)
      throw new StudioError('Select 1–1100 characters from the approved version.');
    const text=clean(row.body.slice(start,end),1100,'Passage');
    const active=db.prepare(latestChapterDecisionSql).get(row.chapter);
    return {decision,start,end,text,title:row.title,revision:row.id,version:row.version,chapter:row.chapter,
      active:active?.action==='approve'?active.revision:null,changed:active?.id!==decision};
  }
  function takes(p,revision){
    open(p,revision);
    return db.prepare(`SELECT t.id,t.version,json_extract(t.content,'$.title') AS title,t.story,
      (SELECT max(version) FROM beat_take WHERE story=t.story) AS latest
      FROM chapter_decision d JOIN beat_passage b ON b.decision=d.id JOIN beat_take t ON t.id=b.take
      WHERE d.revision=? AND t.project_id=? AND t.version=(
        SELECT max(s.version) FROM beat_take s JOIN beat_passage a ON a.take=s.id JOIN chapter_decision c ON c.id=a.decision
        WHERE s.story=t.story AND c.revision=d.revision)
      ORDER BY t.rowid DESC`).all(revision,p);
  }
  // Compare each take against the occurrence it actually used, even if
  // another take of that story has since moved to a different paragraph.
  function adaptations(p,{decision,start,end}){
    const takes=db.prepare(`SELECT t.id,t.version,json_extract(t.content,'$.title') AS title
      FROM beat_passage a JOIN beat_take t ON t.id=a.take
      WHERE t.project_id=? AND a.decision=? AND a.start=? AND a.end=? ORDER BY t.rowid DESC`)
      .all(p,decision,start,end);
    const boards=db.prepare(`SELECT b.id,json_extract(v.content,'$.title') AS title
      FROM chapter_storyboard a JOIN storyboard b ON b.id=a.storyboard_id
      JOIN storyboard_version v ON v.storyboard_id=b.id AND v.version=a.version
      WHERE b.project_id=? AND a.decision=? AND a.start=? AND a.end=? ORDER BY a.rowid DESC`)
      .all(p,decision,start,end);
    return {takes,boards};
  }
  const book={outlines:createOutlines(db,write),continuity:createContinuity(db,write,open,connection),list,catalog,open,start,save,combine,comparison,decide,passage,takes,adaptations,
    saveBeat(p,id,other,input){return saveBeatDraft({book,write,p,id,other,input});},
    trace(p,id){project(p);return traceConsequences(db,p,book.continuity.desk(p,requireUuid(id)));},
    progress(p,revision,pin,store){project(p);return passageProgress(db,p,revision,pin,store);},
    connection(p,view,token=null,selected=null){project(p);return connection(db,p,view,token,selected);},
    look(p,fields){project(p);return lookInStory(db,p,book,fields);},
    find(p,fields){project(p);return searchStory(db,p,()=>book.continuity.forSearch(p),fields);},
    chapterMap(p,query){project(p);return query.has('edition')?editionMap(db,p,query):chapterMap(db,p,query)},
    workFromApproval(p,id){project(p);return workFromApproval(db,p,requireUuid(id))}
  };
  book.editions=createBookEditions(db,write,book);
  return book;
}
