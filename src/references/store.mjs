import { createHash } from 'node:crypto';
import {readScriptSelection,shotPath,shotSource} from '../screenplay/shots.mjs';
import {assetCodes} from './codes.mjs';
import {registeredSlot} from '../register/store.mjs';
import { extname } from 'node:path';
import { choice, required, StudioError } from '../studio-fields.mjs';
import { rates } from '../moves/path.mjs';
import { methods, roles, shapes, maxRows, reviewPlan, compatible, canReplace } from './plan.mjs';

export const referenceSchema=`
  CREATE TABLE IF NOT EXISTS shot_reference (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    family TEXT NOT NULL REFERENCES shot_reference(id),
    parent TEXT REFERENCES shot_reference(id),
    version INTEGER NOT NULL CHECK(version>=1),
    board TEXT,
    board_version INTEGER,
    shot TEXT,
    move TEXT REFERENCES camera_move(id),
    direction TEXT NOT NULL CHECK(json_valid(direction)),
    stamp TEXT NOT NULL,
    saved TEXT NOT NULL,
    FOREIGN KEY(board,board_version) REFERENCES storyboard_version(storyboard_id,version),
    UNIQUE(family,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS shot_reference_project ON shot_reference(project_id,board,board_version,shot);
  CREATE TABLE IF NOT EXISTS reference_slot (
    set_id TEXT NOT NULL REFERENCES shot_reference(id),
    position INTEGER NOT NULL,
    version_id TEXT REFERENCES library_version(id),
    use_case TEXT NOT NULL CHECK(json_valid(use_case)),
    PRIMARY KEY(set_id,position)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS slot_source ON reference_slot(version_id,set_id);
  CREATE TABLE IF NOT EXISTS reference_discussion (
    brief_id TEXT UNIQUE REFERENCES project_brief(id),
    mission_id TEXT UNIQUE REFERENCES mission(id),
    set_id TEXT NOT NULL REFERENCES shot_reference(id),
    CHECK((brief_id IS NULL) <> (mission_id IS NULL))
  ) STRICT;
  CREATE TABLE IF NOT EXISTS reference_review (
    set_id TEXT NOT NULL REFERENCES shot_reference(id),
    generation INTEGER NOT NULL,
    fingerprint TEXT NOT NULL,
    performance INTEGER NOT NULL CHECK(performance IN(0,1)),
    approved TEXT NOT NULL,
    withdrawn TEXT,
    PRIMARY KEY(set_id,generation)
  ) STRICT;
  PRAGMA user_version=115;
`;

const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u;
const assert=(v,message,status=400)=>{if(!v)throw new StudioError(message,status)};
const key=id=>{assert(typeof id==='string'&&uuid.test(id),'Reopen the reference set.');return id};
const hash=obj=>createHash('sha256').update(JSON.stringify(obj)).digest('hex');
function text(value,label,length,optional=false) {
  if(optional&&(value==null||typeof value==='string'&&!value.trim()))return '';
  const t=required(value,label,length);
  assert(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]|@\s*(?:image|video|audio)\s*\d/iu.test(t),
    'Use plain directions. Studio adds the reference numbers for you.');
  return t;
}
function shotAnchor(anchor){
  if(anchor==null)return null;
  assert(Number.isSafeInteger(anchor.version)&&anchor.version>0,'Choose a saved storyboard version.');
  return {board:key(anchor.board),version:anchor.version,shot:key(anchor.shot)};
}

// No instruction is implicitly applied. Track an exact line the creator
// copied, never the explanation or the private note it came from.
const targets=new Set(['action','keep','avoid']);
function links(values){
  if(values===undefined)return {};
  assert(Array.isArray(values)&&values.length<=12,'Use at most 12 directing rules per shot.');
  const used=new Set();
  const rules=values.map(v=>{
    const id=key(v?.id);
    assert(!used.has(id)&&targets.has(v.field),'Choose one place for each directing rule.');
    used.add(id);
    return {id,field:v.field};
  });
  // Preserve hashes, approvals and package bytes for all earlier sets.
  return rules.length?{rules}:{};
}

const decisions=`SELECT d.id,d.title,d.direction,
  NOT EXISTS(SELECT 1 FROM project_decision n WHERE n.supersedes=d.id) AS current
  FROM project_decision d WHERE d.project_id=? AND d.outcome='accepted'`;
function findRules(db,p,search){
  const term=typeof search==='string'?search.trim():null;
  assert(term!==null&&term.length<=240,'Search by part of a title or direction.');
  return db.prepare(decisions+` AND current=1 AND
    (instr(lower(d.title),lower(?)) OR instr(lower(d.direction),lower(?)))
    ORDER BY d.rowid DESC LIMIT 41`).all(p,term,term);
}
function attached(db,p,plan,fresh=false){
  if(!plan.rules)return [];
  const lookup=db.prepare(decisions+' AND d.id=?');
  return plan.rules.map(({id,field})=>{
    const rule=lookup.get(p,id);
    assert(rule&&('\n'+plan[field]+'\n').includes('\n'+rule.direction+'\n'),
      'Check each linked rule. The wording must match a decision accepted in this project.',409);
    if(fresh)assert(rule.current,'A rule changed. Open Directing rules and unlink the old wording or replace it before saving.',409);
    return {...rule,field};
  });
}

function clean(data,motion) {
  const title=text(data.title,'Shot title',80),method=choice(data.method,methods,'production approach');
  const frames=motion?.frames??data.frames??144,fps=motion?.fps??data.fps??24;
  const shape=choice(motion?.shape??data.shape??'wide',shapes,'frame shape');
  assert(rates.includes(fps)&&Number.isSafeInteger(frames)&&frames>=1&&frames<=fps*600,'Use 1 frame to 10 minutes at a supported frame rate.');
  const action=text(data.action,'Action',1000);
  const keep=text(data.keep,'Continuity',600,true),avoid=text(data.avoid,'Exclusions',480,true);
  assert(Array.isArray(data.rows)&&data.rows.length<=maxRows,'Keep up to '+maxRows+' references in a set.');
  const rows=data.rows.map(item=>{
    assert(item&&typeof item==='object','Check each reference.');
    const role=choice(item.role,roles,'reference role');
    const version=item.version===''?'':key(item.version);
    const cue=text(item.cue,'Reference direction',320,true);
    const {start=null,end=null,proxy=false}=item;
    assert(start===null&&end===null||Number.isInteger(start)&&Number.isInteger(end)&&start>=0&&end>=start&&end<frames,
      'Choose a first and last frame within the shot for each timed reference.');
    assert(typeof proxy==='boolean'&&(!proxy||canReplace(role)),
      'A stand-in can represent a character, prop, model or outfit.');
    const credit=text(item.credit,'Credit',200,true),rights=text(item.rights,'Usage rights',400,true);
    assert(version||!(credit||rights),'Choose a file before recording usage rights.');
    let asset;
    if(item.entry!==undefined){
      assert(typeof item.code==='string'&&/^[A-Z]{2}\d+(?:-\d+)?$/u.test(item.code)&&Number.isSafeInteger(item.revision)&&item.revision>0,
        'Choose the reference from the register again.');
      asset={entry:key(item.entry),code:item.code,revision:item.revision};
    }
    return {role,version,cue,start,end,proxy,...(credit&&{credit}),...(rights&&{rights}),...asset};
  });
  return {title,method,action,keep,avoid,shape,fps,frames,rows,...links(data.rules)};
}

const assetFields=`SELECT a.id AS asset,a.title,a.kind,v.id,v.preview,v.filename,v.label,v.sha256,v.size,
   v.credit,v.rights,v.tool,m.id AS camera,o.kind AS output,p.version_id IS NOT NULL AS pinned
   FROM library_version v JOIN library_asset a ON a.id=v.asset_id
   LEFT JOIN camera_output o ON o.version_id=v.id
   LEFT JOIN project_library_version p ON p.version_id=v.id AND p.project_id=?
   LEFT JOIN camera_move m ON m.id=o.move AND m.project_id=p.project_id`;
function file({filename,...row}) {
  const ext=extname(filename).slice(1).toLowerCase();
  return {...row,extension:/^[a-z0-9]{1,12}$/u.test(ext)?ext:'bin'};
}
const summary=`r.id,r.family,r.parent,r.version,r.saved,r.move,json_extract(r.direction,'$.title') AS title`;
const conflict='A newer version exists. Open it or save a separate set.';

export function createReferences(db,write,project,storyboards,moves){
  function resolve(projectId,location){
    const anchor=shotAnchor(location);
    if(!anchor)return {};
    const {board,shot}=storyboards.shot(projectId,anchor.board,anchor.version,anchor.shot);
    return {board:{id:board.id,title:board.title,format:board.format,version:board.version},shot,
      placement:board.shots.findIndex(item=>item.id===shot.id)+1};
  }
  // A saved board remembers the production choice, not the latest draft.
  // Codes from a whole scene's private notes are a separate, explicit lookup.
  function linkedCodes(p,anchor,scope){
    assert(anchor&&['script','notes'].includes(scope),'Choose a saved shot and source.');
    resolve(p,anchor);
    const path=shotPath(db,p,anchor.board);
    assert(path,'Open a shot that came from a screenplay.',404);
    const selected=readScriptSelection(db,p,path);
    const {body,notes}=db.prepare('SELECT body,notes FROM screenplay_scene WHERE revision=? AND key=?')
      .get(selected.revision,selected.key);
    return scope==='notes'?assetCodes(notes):[...assetCodes(selected.heading),...assetCodes(body,selected)];
  }
  function checkSources(p,anchor,incoming,rows){
    const sources=new Map();
    for(const [i,item] of incoming.entries()){
      if(item.via===undefined)continue;
      if(!sources.has(item.via))sources.set(item.via,linkedCodes(p,anchor,item.via));
      const target=rows[i];
      const tags=sources.get(item.via).filter(t=>t.code===target.code);
      if(tags.some(t=>t.revision===target.revision))continue;
      const current=tags.some(t=>!t.revision)&&db.prepare(`SELECT 1 FROM asset_register r
        WHERE r.project_id=? AND r.id=? AND NOT EXISTS (SELECT 1 FROM asset_register later
          WHERE later.project_id=r.project_id AND later.role=r.role AND later.number=r.number
          AND later.variant=r.variant AND later.revision>r.revision)`).get(p,target.entry);
      assert(current,'A scene code or version changed. Check the register before saving.',409);
    }
  }
  function pins(projectId){
    project(projectId);
    return db.prepare(assetFields+' WHERE p.version_id IS NOT NULL ORDER BY a.title COLLATE NOCASE,v.rowid DESC').all(projectId).map(file);
  }
  function sources(projectId,rows) {
    const ids=[...new Set(rows.map(row=>row.version).filter(Boolean))];
    if(!ids.length)return new Map();
    return new Map(db.prepare(assetFields+' WHERE v.id IN ('+ids.map(()=>'?').join(',')+')')
      .all(projectId,...ids).map(row=>[row.id,file(row)]));
  }
  function list(projectId,location) {
    project(projectId);
    const anchor=shotAnchor(location);
    if(anchor)resolve(projectId,anchor);
    return db.prepare(`SELECT ${summary},
      EXISTS(SELECT 1 FROM reference_review c WHERE c.set_id=r.id AND c.withdrawn IS NULL) AS cleared
      FROM shot_reference r WHERE project_id=?
      ${anchor?'AND board=? AND board_version=? AND shot=?':''}
      AND NOT EXISTS(SELECT 1 FROM shot_reference t WHERE t.family=r.family AND t.version>r.version)
      ORDER BY r.rowid DESC`).all(projectId,...(anchor?[anchor.board,anchor.version,anchor.shot]:[]));
  }
  function open(projectId,id){
    const row=db.prepare(`SELECT * FROM shot_reference WHERE project_id=? AND id=?`).get(projectId,key(id));
    assert(row,'This reference set is unavailable.',404);
    const anchor=row.board?{board:row.board,version:row.board_version,shot:row.shot}:null;
    const move=row.move?moves.get(projectId,row.move):null;
    const parts=db.prepare('SELECT version_id,use_case FROM reference_slot WHERE set_id=? ORDER BY position').all(id);
    const rows=parts.map(p=>({...JSON.parse(p.use_case),version:p.version_id??''}));
    const data=clean({...JSON.parse(row.direction),rows},move?.spec);
    const files=sources(projectId,rows);
    const packet={...data,anchor,move:row.move};
    assert(hash(packet)===row.stamp,'This set failed its integrity check.',409);
    const review=reviewPlan(packet,files,move?.spec);
    const event=db.prepare('SELECT * FROM reference_review WHERE set_id=? ORDER BY generation DESC LIMIT 1').get(id);
    const generation=event?(event.generation+(event.withdrawn?1:0)):1;
    const check=hash([id,generation,row.stamp,move?.stamp,review.script,
      review.items.map(({file:f})=>f&&[f.id,f.sha256,f.credit,f.rights,f.size,f.kind,f.extension])]);
    const clearance=event&&!event.withdrawn?{at:event.approved,performance:!!event.performance}:null;
    if(clearance&&check!==event.fingerprint)review.issues.push('This review no longer matches. Save and check a new version.');
    return {id,family:row.family,parent:row.parent,version:row.version,saved:row.saved,check,clearance,generation,...packet,...resolve(projectId,anchor),
      ...review,motion:move&&{title:move.title,version:move.version,spec:move.spec,stamp:move.stamp}};
  }
  function save(projectId,input){
    return write(()=>{
      project(projectId);
      const id=key(input?.id),parent=input.parent?key(input.parent):null;
      const anchor=shotAnchor(input.anchor);
      resolve(projectId,anchor);
      const move=input.move?moves.get(projectId,key(input.move)):null;
      const data=clean(input,move?.spec);
      const stamp=hash({...data,anchor,move:move?.id??null});
      const existing=db.prepare('SELECT project_id,parent,stamp FROM shot_reference WHERE id=?').get(id);
      if(existing){
        assert(existing.project_id===projectId&&existing.parent===parent&&existing.stamp===stamp,conflict,409);
        return open(projectId,id);
      }
      checkSources(projectId,anchor,input.rows,data.rows);
      attached(db,projectId,data,true);
      const prior=parent&&open(projectId,parent);
      if(prior){
        assert(JSON.stringify(anchor)===JSON.stringify(prior.anchor),'Use a separate set for a different shot.',409);
        assert(!db.prepare('SELECT id FROM shot_reference WHERE parent=?').get(parent),conflict,409);
      }
      const {rows,...direction}=data;
      const files=sources(projectId,rows);
      for(const item of rows)if(item.entry)registeredSlot(db,projectId,item);
      for(const item of rows)if(item.version){
        const source=files.get(item.version);
        assert(source?.pinned,'Choose a file pinned to this project.',409);
        assert(compatible(item.role,source),'Choose a matching file type for '+roles[item.role][0]+'.');
        assert(!(item.credit&&source.credit||item.rights&&source.rights),
          'Keep the credit and usage rights recorded in the Library. Use a separate file version to change them.');
      }
      db.prepare('INSERT INTO shot_reference VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
        id,projectId,prior?.family??id,parent,(prior?.version??0)+1,anchor?.board??null,anchor?.version??null,anchor?.shot??null,
        move?.id??null,JSON.stringify(direction),stamp,new Date().toISOString());
      const insert=db.prepare('INSERT INTO reference_slot VALUES (?,?,?,?)');
      rows.forEach(({version,...use},i)=>insert.run(id,i+1,version||null,JSON.stringify(use)));
      return open(projectId,id);
    });
  }
  function history(projectId,id) {
    const {family}=open(projectId,id);
    return db.prepare(`SELECT ${summary} FROM shot_reference r WHERE r.project_id=? AND r.family=? ORDER BY r.version DESC`)
      .all(projectId,family);
  }
  function ready(projectId,id){
    const view=open(projectId,id);
    assert(!view.issues.length,view.issues[0],409);
    return view;
  }
  function review(projectId,id,fields) {
    return write(()=>{
      const saved=ready(projectId,id);
      assert(fields.check===saved.check,'Reopen this version before reviewing it.',409);
      assert(fields.rights==='yes'&&fields.reviewed==='yes','Check each reference and its usage rights.');
      assert(!saved.performance||fields.performance==='yes','Confirm permission for the likeness, performance and voice in this set.');
      if(!saved.clearance)db.prepare('INSERT INTO reference_review VALUES (?,?,?,?,?,NULL)').run(
        id,saved.generation,saved.check,Number(saved.performance),new Date().toISOString());
      return open(projectId,id);
    });
  }
  function withdraw(projectId,id,check) {
    return write(()=>{
      const saved=open(projectId,id);
      assert(saved.check===check&&saved.clearance,'Review the current decision first.',409);
      db.prepare('UPDATE reference_review SET withdrawn=? WHERE set_id=? AND generation=?')
        .run(new Date().toISOString(),id,saved.generation);
    });
  }
  function forExport(projectId,id) {
    const saved=ready(projectId,id);
    assert(saved.clearance,'Review this version for local use before downloading.',409);
    return saved;
  }
  function uses(projectId,version) {
    return db.prepare(`SELECT ${summary},s.version_id,min(s.position) AS position,
      EXISTS(SELECT 1 FROM reference_review c WHERE c.set_id=r.id AND c.withdrawn IS NULL) AS cleared
      FROM reference_slot s JOIN shot_reference r ON s.set_id=r.id WHERE r.project_id=? AND s.version_id IS NOT NULL
        ${version?'AND s.version_id=?':''}
      GROUP BY r.id,s.version_id ORDER BY r.rowid DESC`).all(projectId,...(version?[key(version)]:[]));
  }
  return {resolve,pins,list,open,save,history,ready,review,withdraw,forExport,uses,
    linkedCodes,origin:(p,anchor)=>anchor?shotSource(db,p,anchor.board).script:null,
    rules:(p,term)=>findRules(db,p,term),linked:(p,set)=>attached(db,p,set)};
}
