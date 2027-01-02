import {StudioError,choice,required} from '../studio-fields.mjs';
import {continuityAnswers} from './continuity-review.mjs';
import {readView} from './look.mjs';
import {kinds} from './store.mjs';
import {shootIndex,shootProgress} from './shoot-index.mjs';

export const matchSchema=`
  CREATE TABLE IF NOT EXISTS shot_match_note (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    board TEXT NOT NULL,
    version INTEGER NOT NULL,
    earlier TEXT NOT NULL REFERENCES shot_reference(id),
    later TEXT NOT NULL REFERENCES shot_reference(id),
    asset TEXT NOT NULL,
    picks TEXT NOT NULL CHECK(json_valid(picks)),
    prior TEXT UNIQUE REFERENCES shot_match_note(id),
    revision INTEGER NOT NULL CHECK(revision>0),
    intent TEXT NOT NULL CHECK(intent IN ('change','fix','check')),
    reason TEXT NOT NULL,
    saved TEXT NOT NULL,
    UNIQUE(project_id,board,version,earlier,later,asset,revision),
    FOREIGN KEY(board,version) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS reference_for_shot ON shot_reference(project_id,board,shot,board_version);
  CREATE INDEX IF NOT EXISTS use_on_board ON shot_take_use(board,placed);
  PRAGMA user_version=268;
`;
// Keep the shape of old notes stable for directing rules that already
// identify them by digest. No bookmark is inferred from free text.
export const viewSchema=`
  CREATE TABLE IF NOT EXISTS shot_match_view(
    note TEXT PRIMARY KEY REFERENCES shot_match_note(id),
    watch TEXT NOT NULL CHECK(length(watch) BETWEEN 1 AND 64)
  ) STRICT;
  PRAGMA user_version=278;
`;
function validateView(watch,{from,to}){
  const v=readView(watch);
  const inside=(s,n)=>s.shot.video&&n<s.shot.video.end-s.shot.video.start;
  check(v&&v.a===String(from.number)&&v.b===String(to.number)&&inside(from,v.t)&&inside(to,v.u),
    'Attach a view inside the two trims for this change.');
  check(!from.missingPin&&!to.missingPin,'Re-pin both clips before attaching the view.',409);
}
export const intents={check:'Still checking',change:'Intentional change',fix:'Needs repair'};
const valid=id=>typeof id==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(id);
const conflict=()=>new StudioError('This comparison changed. Reopen the matching shots before saving.',409);
const check=(ok,message,status=400)=>{if(!ok)throw new StudioError(message,status)};
const same=(row,video)=>video&&row.file===video.id&&row.start_ms===video.start&&row.end_ms===video.end;
const family=entry=>kinds[entry.role][0]+String(entry.number).padStart(2,'0');
const key=(a,b,code)=>a+'/'+b+'/'+code;
function difference(a,b){
  const names=side=>side.map(s=>s.item.code).sort().join(',');
  if(names(a)!==names(b))return 'Variant changed';
  const files=side=>side.map(s=>s.item.entry).sort().join(',');
  if(files(a)!==files(b))return 'Register version changed';
  const cues=side=>JSON.stringify(side.map(s=>[s.item.entry,s.item.cue]).sort((a,b)=>a[0].localeCompare(b[0])));
  return cues(a)!==cues(b)?'Direction changed':null;
}

// Compare consecutive appearances of a registered asset, even if an insert
// or a reverse angle in between never uses that asset.
function differences(shots,notes){
  const prior=new Map(),changes=[];
  for(const shot of shots){
    for(const [code,group] of shot.groups){
      const before=prior.get(code);
      prior.set(code,shot);
      if(!before)continue;
      const previous=before.groups.get(code);
      const reason=difference(previous,group);
      if(!reason)continue;
      const id=key(before.set.id,shot.set.id,code);
      const repair=previous.length===1&&group.length===1&&!!previous[0].item.file?.pinned&&
        !shot.set.rows.some(r=>r!==group[0].row&&r.version===previous[0].item.version);
      changes.push({code,reason,from:before,to:shot,previous,group,repair,history:notes.get(id)||[]});
    }
  }
  return changes;
}

export function matchStore(db,write,{storyboards,register,refs}){
  function takeFor(project,board,shot){
    if(!shot.video)return null;
    // Matching file names, or even identical trims, do not prove which
    // reference set was chosen. Require uninterrupted explicit placement.
    const row=db.prepare(`SELECT t.id,t.code,t.ordinal,t.file,t.reference_id,t.start_ms,t.end_ms,u.placed,r.id AS decision,
      r.revision,l.id AS recent,l.revision AS latest,l.decision AS status
      FROM shot_take_use u JOIN shot_take_review r ON r.id=u.review_id JOIN shot_take t ON t.id=r.take_id
      JOIN shot_take_review l ON l.take_id=t.id AND l.revision=(
        SELECT max(revision) FROM shot_take_review WHERE take_id=t.id)
      WHERE t.project_id=? AND u.board=? AND u.placed<=? AND t.shot=? ORDER BY u.placed DESC,u.rowid DESC LIMIT 1`)
      .get(project,board.id,board.version,shot.id);
    if(!row||!same(row,shot.video))return null;
    const versions=db.prepare(`SELECT content FROM storyboard_version WHERE storyboard_id=? AND version>? AND version<?`);
    for(const {content} of versions.iterate(board.id,row.placed,board.version))
      if(!same(row,JSON.parse(content).shots.find(s=>s.id===shot.id)?.video))return null;
    return {...row,slate:row.code+'-T'+String(row.ordinal).padStart(2,'0')};
  }
  function open(p,id,version,picks,use){
    const board=storyboards.get(p,id,version),latest=storyboards.get(p,id).version;
    if(picks!==undefined)
      check(Array.isArray(picks)&&picks.length===board.shots.length&&picks.every(s=>s===''||valid(s)),'Check the reference set for each shot.');
    const focus=use?refs.open(p,use).anchor:null;
    if(use)check(focus?.board===id&&focus.version===version&&board.shots.some(s=>s.id===focus.shot),
      'Open the saved set on its original board.',409);
    const pinned=db.prepare('SELECT 1 FROM project_library_version WHERE project_id=? AND version_id=?');
    const select=db.prepare(`SELECT r.id,r.family,r.version,r.board_version,json_extract(r.direction,'$.title') AS title,
      NOT EXISTS(SELECT 1 FROM shot_reference b WHERE b.parent=r.id) AS current
      FROM shot_reference r WHERE r.project_id=? AND r.board=? AND r.shot=? AND r.board_version<=?
      ORDER BY r.board_version DESC,r.rowid DESC`);
    const progress=shootProgress(db,p,[board],latest===board.version).get(board.id).shots;
    const shots=board.shots.map((shot,i)=>{
      const take=takeFor(p,board,shot),available=select.all(p,id,shot.id,version);
      const direct=available.filter(r=>r.board_version===version&&r.current);
      const choice=focus?.shot===shot.id?use:picks?.[i]??(take?.reference_id||(direct.length===1?direct[0].id:''));
      if(choice)check(available.some(s=>s.id===choice),'Choose a set created for this shot by this board version.',409);
      const set=choice?refs.open(p,choice):null;
      const groups=new Map(),checks=[];
      if(set){
        for(const [index,item] of set.items.entries()){
          if(!item.entry)continue;
          const entry=register.get(p,item.entry),code=family(entry);
          if(!groups.has(code))groups.set(code,[]);
          groups.get(code).push({entry,item,row:set.rows[index]});
        }
        if(take&&take.reference_id!==set.id)checks.push('The chosen plan differs from the placed take record.');
        if(set.shot.picture!==shot.picture||set.shot.title!==shot.title||set.shot.notes!==shot.notes||set.board.format!==board.format)
          checks.push('Shot direction or format changed since this set was made.');
        if(!groups.size)checks.push('No registered references to compare.');
        checks.push(...set.issues);
      }
      const missingPin=Boolean(shot.video&&!pinned.get(p,shot.video.id));
      if(missingPin)checks.push('The original shot footage is no longer pinned.');
      if(shot.video&&!take)checks.push('No uninterrupted take placement. Check which plan was used.');
      if(take&&take.revision!==take.latest)checks.push('There is a newer decision on the placed take.');
      return {shot,number:i+1,available,set,groups,checks,take,missingPin,...progress.get(shot.id)};
    });
    const notes=new Map();
    const history=db.prepare(`SELECT n.*,v.watch FROM shot_match_note n LEFT JOIN shot_match_view v ON v.note=n.id
      WHERE n.project_id=? AND n.board=? AND n.version=? ORDER BY n.rowid DESC`).all(p,id,version);
    for(const note of history){
      const k=key(note.earlier,note.later,note.asset);
      if(!notes.has(k))notes.set(k,[]);
      notes.get(k).push(note);
    }
    return {board,latest,shots,picks:shots.map(s=>s.set?.id||''),history,changes:differences(shots,notes)};
  }
  function save(p,id,version,fields){
    const {request,prior,earlier,later,asset}=fields;
    check(valid(request)&&(!prior||valid(prior))&&valid(earlier)&&valid(later)&&/^[A-Z]{2}\d+$/u.test(asset),
      'Choose an asset comparison.');
    const intent=choice(fields.intent,intents,'continuity decision');
    const reason=required(fields.reason,'Reason for this decision',400);
    check(reason.isWellFormed()&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(reason),'Use plain text for the reason.');
    check(typeof fields.picks==='string','Choose the reference sets for this sequence.');
    const picks=fields.picks.split(',');
    return write(()=>{
      const current=open(p,id,version,picks);
      const change=current.changes.find(c=>c.from.set.id===earlier&&c.to.set.id===later&&c.code===asset);
      check(change,'Choose two consecutive appearances of this asset.',409);
      const watch=fields.watch===undefined||fields.watch===''?null:fields.watch;
      const existing=db.prepare('SELECT n.*,v.watch FROM shot_match_note n LEFT JOIN shot_match_view v ON v.note=n.id WHERE n.id=?').get(request);
      if(existing){
        if(existing.project_id!==p||existing.board!==id||existing.version!==version||existing.earlier!==earlier||
          existing.later!==later||existing.asset!==asset||existing.intent!==intent||existing.reason!==reason||
          existing.prior!==(prior||null)||existing.watch!==watch||existing.picks!==JSON.stringify(picks))throw conflict();
        return existing.id;
      }
      if(watch!==null)validateView(watch,change);
      const recent=change.history[0];
      if((recent?.id||'')!==prior)throw conflict();
      db.prepare('INSERT INTO shot_match_note VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(request,p,id,version,earlier,later,asset,JSON.stringify(picks),prior||null,(recent?.revision??0)+1,
          intent,reason,new Date().toISOString());
      if(watch!==null)db.prepare('INSERT INTO shot_match_view VALUES (?,?)').run(request,watch);
      return request;
    });
  }
  // Make a private, unsaved copy. Keep the shot's timing, exclusions,
  // proxy and camera. Credits and permissions belong to a file version.
  function repair(p,anchor,target,from,code){
    check(anchor&&target&&valid(from),'Choose the original comparison.');
    const source=refs.open(p,from),board=storyboards.get(p,anchor.board,anchor.version);
    const index=s=>board.shots.findIndex(shot=>shot.id===s);
    check(target.anchor?.board===board.id&&source.anchor?.board===board.id&&
      target.anchor.version<=board.version&&source.anchor.version<=board.version&&target.anchor.shot===anchor.shot&&
      index(source.anchor.shot)>=0&&index(source.anchor.shot)<index(anchor.shot),'Check both shots in this sequence.',409);
    const items=set=>set.items.filter(item=>item.entry&&family(register.get(p,item.entry))===code);
    const a=items(source),b=items(target);
    check(a.length===1&&b.length===1&&a[0].file?.pinned,'Choose a single pinned version for this comparison.',409);
    const before=a[0],after=b[0];
    check(!target.rows.some((r,i)=>i!==after.index-1&&r.version===before.version),'That file is already in this shot.',409);
    const rows=target.rows.slice(),position=after.index-1;
    const {start,end,proxy}=rows[position];
    rows[position]={...source.rows[before.index-1],start,end,proxy};
    return {...target,rows,restored:{position,from:source.id,code:before.code,revision:before.revision,old:after.cue}};
  }
  function decision(p,request,board,version){
    const note=valid(request)&&db.prepare(`SELECT n.*,v.watch FROM shot_match_note n
      LEFT JOIN shot_match_view v ON v.note=n.id WHERE n.project_id=? AND n.id=?`).get(p,request);
    check(note&&(!board||note.board===board&&note.version===version),'Open a decision from this comparison.',404);
    const {changes}=open(p,note.board,note.version,JSON.parse(note.picks));
    const change=changes.find(c=>c.history.some(h=>h.id===request));
    check(change,'Choose the original comparison.',409);
    return {change,note,intent:intents[note.intent]};
  }
  const replies=(p,id,board,version,game)=>continuityAnswers(db,p,decision(p,id,board,version),game);
  return {open,save,repair,decision,replies,index:p=>shootIndex(db,p,storyboards.list(p))};
}
