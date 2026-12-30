import {createHash,randomUUID} from 'node:crypto';
import {StudioError,choice} from '../studio-fields.mjs';
import {pendingClues} from './promises.mjs';
import {directionCredit,checkDirection} from './direction-credit.mjs';

// Working notes and permission to offer a reference are separate histories.
// A draft revision never displaces the writer's last selection.
export const continuitySchema=`
  CREATE TABLE IF NOT EXISTS writing_reference (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    thread TEXT NOT NULL, version INTEGER NOT NULL CHECK(version>0),
    parent TEXT REFERENCES writing_reference(id),
    kind TEXT NOT NULL, medium TEXT NOT NULL, name TEXT NOT NULL,
    guidance TEXT NOT NULL, private_note TEXT NOT NULL,
    revision TEXT REFERENCES chapter_version(id), start INTEGER, end INTEGER,
    approval TEXT REFERENCES chapter_decision(id),
    follows TEXT REFERENCES writing_selection(id), created TEXT NOT NULL,
    UNIQUE(thread,version),
    CHECK((revision IS NULL AND start IS NULL AND end IS NULL AND approval IS NULL) OR
      (revision IS NOT NULL AND start IS NOT NULL AND end IS NOT NULL AND start>=0 AND end>start))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS writing_reference_project ON writing_reference(project,thread,version);
  CREATE TABLE IF NOT EXISTS writing_selection (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id), thread TEXT NOT NULL,
    reference TEXT NOT NULL REFERENCES writing_reference(id), prior TEXT REFERENCES writing_selection(id),
    action TEXT NOT NULL CHECK(action IN ('use','withdraw')), created TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS writing_selection_history ON writing_selection(project,thread);
  PRAGMA user_version=235;
`;

// A coordinated decision points to immutable selections. Before and after
// wording comes from their existing version history, never from a second copy.
export const linkedReviewSchema=`
  CREATE TABLE IF NOT EXISTS writing_change (
    id TEXT PRIMARY KEY, project TEXT NOT NULL REFERENCES project(id),
    request_hash TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS writing_change_item (
    batch TEXT NOT NULL REFERENCES writing_change(id),
    position INTEGER NOT NULL CHECK(position>=0),
    selection TEXT NOT NULL UNIQUE REFERENCES writing_selection(id),
    PRIMARY KEY(batch,position)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS writing_selected_reference ON writing_selection(reference);
  PRAGMA user_version=238;
`;

export const maxLinked=300;

export const kinds={
  voice:['Voice','Which words or rhythms make this speaker recognizable?'],
  motive:['Motivation','What does the character want right now, and what would it cost?'],
  pov:['Point of view','Whose experience can we enter? What can they sense?'],
  knowledge:['Knowledge limit','What does this person know, and what must stay hidden?'],
  bond:['Relationship','What has changed between these people?'],
  setup:['Clue or promise','What should the audience be able to notice now?'],
  payoff:['Payoff','What earlier moment does this resolve? What changes because of it?'],
  time:['Timeline','When does this happen relative to the other events?'],
  turn:['Emotional turn','Where does the emotion start, and what changes it?'],
  world:['World rule','What stays true here, and when does the exception apply?'],
  theme:['Theme','Which question or image should return?'],
  beat:['Outline beat','What does this moment do for the story?'],
  mystery:['Deliberate mystery','What do you want to leave unanswered, and why?'],
  question:['Open question','What still needs an answer?']
};
export const media={all:'Shared',book:'Book',film:'Film',game:'Game'};
const check=(ok,message='Refresh the continuity desk and check the current version.',status=409)=>{
  if(!ok)throw new StudioError(message,status);
};
const missing=()=>check(false,'Choose a reference in this project.',404);
const uuid=id=>typeof id==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(id);
const same=(a,b)=>Object.entries(b).every(([k,v])=>a[k]===v);
function shape(item,keys){
  check(item&&typeof item==='object'&&!Array.isArray(item)&&Object.keys(item).length===keys.length&&
    keys.every(k=>Object.hasOwn(item,k)),'Check the reference fields.',400);
}
function text(value,label,max,optional=false){
  check(typeof value==='string'&&value.length<=max&&(optional||value.trim())&&value.isWellFormed()&&
    !/[\x00-\x08\x0b-\x1f\x7f]/u.test(value),label+' needs up to '+max+' characters of plain text.',400);
  return value.trim();
}

// Reuse the same dependency and chapter checks when a saved performance
// uses an author's selection. Only the current choices can leave this desk.
export function selectionReader(db){
  const selected=db.prepare(`SELECT t.*,s.id AS pick FROM writing_selection s JOIN writing_reference t
    ON t.project=s.project AND t.thread=s.thread AND t.id=s.reference WHERE s.project=?
    AND s.rowid=(SELECT max(rowid) FROM writing_selection WHERE project=s.project AND thread=s.thread)
    AND s.action='use' ORDER BY s.rowid`);
  const label=db.prepare(`SELECT v.title,v.version,v.chapter,
    (SELECT id FROM chapter_version WHERE chapter=v.chapter ORDER BY version DESC LIMIT 1) AS latest,
    (SELECT id FROM chapter_decision WHERE chapter=v.chapter AND action='approve' AND rowid=
      (SELECT max(rowid) FROM chapter_decision WHERE chapter=v.chapter)) AS approval
    FROM chapter_version v WHERE v.project_id=? AND v.id=?`);
  function state(p){
    const byPick=new Map(),byThread=new Map(),citations=new Map();
    function checkRow(row){
      const previous=row.follows&&byPick.get(row.follows);
      let issue='';
      if(row.follows&&!previous)issue='Earlier guidance was withdrawn or replaced.';
      else if(previous?.issue)issue='An earlier reference needs review.';
      if(row.revision){
        if(!citations.has(row.revision))citations.set(row.revision,label.get(p,row.revision));
        const c=citations.get(row.revision);
        if(!c||(row.approval?c.approval!==row.approval:c.latest!==row.revision))
          issue=row.approval?'The chapter approval changed.':'The source draft has a newer version.';
      }
      return {...row,issue};
    }
    // A dependency can only point at an earlier selection. In row order,
    // invalidation therefore reaches later payoffs without a recursive walk.
    for(const row of selected.all(p)){
      const item=checkRow(row);
      byPick.set(row.pick,item);
      byThread.set(row.thread,item);
    }
    return {byPick,byThread,checkRow};
  }
  return state;
}

export function auditionChoices(db,p){
  const {byPick}=selectionReader(db)(p);
  return [...byPick.values()].filter(row=>!row.issue&&row.medium!=='book').reverse()
    .map(({id,pick,kind,name,medium,version,guidance})=>({
      id,pick,topic:kinds[kind][0],name,medium,version,guidance
    }));
}

export function createContinuity(db,write,open,connection){
  const state=selectionReader(db);
  const newest=db.prepare(`SELECT v.* FROM writing_reference v WHERE v.project=?
    AND v.version=(SELECT max(version) FROM writing_reference WHERE thread=v.thread)
    ORDER BY v.rowid DESC`);
  const last=db.prepare('SELECT * FROM writing_selection WHERE project=? AND thread=? ORDER BY rowid DESC LIMIT 1');
  const current=db.prepare('SELECT * FROM writing_reference WHERE project=? AND thread=? ORDER BY version DESC LIMIT 1');
  const get=db.prepare('SELECT * FROM writing_reference WHERE project=? AND id=?');
  const pick=db.prepare(`SELECT t.*,s.id AS pick FROM writing_selection s JOIN writing_reference t
    ON s.reference=t.id AND t.project=s.project AND t.thread=s.thread
    WHERE s.project=? AND s.id=? AND s.action='use'`);

  const insert=db.prepare(`INSERT INTO writing_reference
    (id,project,thread,version,parent,kind,medium,name,guidance,private_note,revision,start,end,approval,follows,created)
    VALUES ($id,$project,$thread,$version,$parent,$kind,$medium,$name,$guidance,$private_note,$revision,$start,$end,$approval,$follows,$created)`);
  const select=db.prepare('INSERT INTO writing_selection VALUES (?,?,?,?,?,?,?)');
  function changeHistory(p,id){
    return db.prepare(`SELECT r.id,r.name,r.version,r.guidance,r.kind,r.medium,
        b.id AS previous,b.version AS was,b.name AS earlier,b.guidance AS before,s.created
      FROM writing_change_item i JOIN writing_change c ON c.id=i.batch
      JOIN writing_selection s ON s.id=i.selection AND s.project=c.project
      JOIN writing_reference r ON r.id=s.reference AND r.project=c.project AND r.thread=s.thread
      JOIN writing_selection a ON a.id=s.prior AND a.project=c.project AND a.thread=s.thread
      JOIN writing_reference b ON b.id=a.reference AND b.project=c.project AND b.thread=s.thread
      WHERE c.project=? AND c.id=(
        SELECT item.batch FROM writing_selection x JOIN writing_change_item item ON item.selection=x.id
        WHERE x.reference=? AND x.project=? LIMIT 1
      ) ORDER BY i.position`).all(p,id,p);
  }

  function source(p,row){
    if(!row.revision)return null;
    const chapter=open(p,row.revision),sample=chapter.body.slice(row.start,row.end);
    check(sample.length===row.end-row.start&&sample.trim()&&sample.isWellFormed(),'Review the original chapter range.');
    return {sample,line:chapter.body.slice(0,row.start).split('\n').length,version:chapter.version,title:chapter.title};
  }
  function eligible(p,medium='book'){
    check(Object.hasOwn(media,medium)&&typeof medium==='string');
    return [...state(p).byPick.values()].filter(x=>!x.issue&&[medium,'all'].includes(x.medium))
      .map(({pick,kind,name,version,revision,medium})=>({pick,kind:kinds[kind][0],name,version,medium,quoted:Boolean(revision)}));
  }
  // Resolve old selections even after withdrawal so archived invitations
  // display exactly what was offered. Only a current selection can dispatch.
  function packet(p,references,medium='book'){
    check(Object.hasOwn(media,medium)&&typeof medium==='string');
    check(Array.isArray(references)&&references.length>=1&&references.length<=4,'Choose one to four references.',400);
    const {byPick}=state(p),seen=new Set();
    let changed=false;
    const words=references.map(ref=>{
      shape(ref,['pick','quote']);
      check(uuid(ref.pick)&&typeof ref.quote==='boolean');
      const row=pick.get(p,ref.pick);
      check(row&&!seen.has(row.thread)&&[medium,'all'].includes(row.medium),'Choose distinct '+media[medium]+' or Shared references.',400);
      seen.add(row.thread);
      check(!ref.quote||row.revision,'Choose a reference with a passage.',400);
      const active=byPick.get(ref.pick);
      if(!active||active.issue)changed=true;
      return {topic:kinds[row.kind][0],name:row.name,guide:row.guidance,...(ref.quote&&{passage:source(p,row).sample})};
    });
    return {words,changed};
  }
  function desk(p,id){
    const {byPick,byThread,checkRow}=state(p);
    function earlier(row){
      if(!row.follows)return null;
      const prev=pick.get(p,row.follows);
      if(!prev)missing();
      return {...prev,replacement:byThread.get(prev.thread)};
    }
    const active=[...byPick.values()];
    const items=newest.all(p).map(row=>({
      ...checkRow(row),used:byThread.get(row.thread)
    }));
    const openSetups=pendingClues(active);

    if(id===null)return {items,active,openSetups};
    const found=uuid(id)&&get.get(p,id);
    if(!found)missing();
    const row=checkRow(found);
    const used=byThread.get(row.thread),latest=current.get(p,row.thread);
    const history=db.prepare(`SELECT id,name,version,created,
      EXISTS(SELECT 1 FROM writing_direction d WHERE d.reference=writing_reference.id) AS credited FROM writing_reference
      WHERE project=? AND thread=? ORDER BY version DESC`).all(p,row.thread);
    const decisions=db.prepare(`SELECT s.action,s.created,t.version,t.id FROM writing_selection s
      JOIN writing_reference t ON t.id=s.reference AND t.project=s.project AND t.thread=s.thread
      WHERE s.project=? AND s.thread=? ORDER BY s.rowid DESC`).all(p,row.thread);
    const prior=last.get(p,row.thread)?.id??null;
    const effects=[],chain=new Set(used?[used.pick]:[]);
    const next=new Map([[used?.pick,row]]);
    const versions=new Map(items.map(item=>[item.thread,item]));
    for(const r of active)if(chain.has(r.follows)){
      const previous=next.get(r.follows);
      const latest=versions.get(r.thread);
      const block=!previous?'Review the earlier link on its own first.':
        previous.medium!=='all'&&previous.medium!==r.medium?'The new source applies to a different medium.':
        latest.id!==r.id?'A newer draft needs its own review.':r.issue;
      effects.push({...r,block,latest:latest.id});
      chain.add(r.pick);
      if(!block)next.set(r.pick,r);
    }
    const review=createHash('sha256').update(JSON.stringify([p,row.id,latest.id,prior,
      row.issue,used?.issue,effects.map(x=>[x.pick,x.latest,x.issue])])).digest('hex');
    return {items,active,openSetups,review,row,credit:directionCredit(db,p,id),source:source(p,row),before:earlier(row),
      used,latest,prior,history,decisions,effects,chain,change:changeHistory(p,id)};
  }
  function save(p,data){
    const credit=data&&Object.hasOwn(data,'credit');
    shape(data,['id','parent','kind','medium','name','guidance','note','anchor','follows',...(credit?['credit']:[])]);
    if(credit)check(uuid(data.credit)&&uuid(data.parent),'Choose a suggestion on this reference.',400);
    const {id,parent,anchor,follows}=data;
    check(uuid(id)&&(parent===null||uuid(parent))&&(follows===null||uuid(follows)));
    const attrs={kind:choice(data.kind,kinds,'topic'),medium:choice(data.medium,media,'use'),
      name:text(data.name,'Reference name',70),guidance:text(data.guidance,'Guidance',280),
      private_note:text(data.note,'Private notes',1800,true),parent,follows};
    if(anchor!==null){
      shape(anchor,['revision','start','end','approval']);
      check(uuid(anchor.revision)&&Number.isSafeInteger(anchor.start)&&Number.isSafeInteger(anchor.end)&&
        (anchor.approval===null||uuid(anchor.approval))&&anchor.start>=0&&anchor.end>anchor.start&&
        anchor.end-anchor.start<=300,'Highlight up to 300 characters from the chapter.',400);
    }
    const row={id,project:p,...attrs,...(anchor??{revision:null,start:null,end:null,approval:null})};
    return write(()=>{
      const old=db.prepare('SELECT * FROM writing_reference WHERE id=?').get(id);
      if(old){
        check(same(old,row)&&directionCredit(db,p,id)?.task===data.credit);
        return id;
      }
      const previous=parent&&get.get(p,parent);
      if(parent&&!previous)missing();
      if(previous)check(current.get(p,previous.thread).id===parent);
      const thread=previous?.thread??id,version=previous?previous.version+1:1;
      if(anchor){
        const ch=open(p,row.revision);
        check(row.end<=ch.body.length);
        const quote=ch.body.slice(row.start,row.end);
        check(quote.trim()&&quote.isWellFormed(),'Choose complete letters in the passage.',400);
        const approval=ch.accepted?.revision===ch.id?ch.accepted.id:null;
        check(row.approval===approval&&(approval||ch.id===ch.latest),
          'Choose the approved chapter or its latest draft and highlight the words again.');
      }
      if(follows){
        const {byPick}=state(p);
        let prev=byPick.get(follows);
        check(prev&&!prev.issue,'The earlier reference changed. Review it before linking.');
        check(prev.medium==='all'||prev.medium===row.medium,'Choose an earlier reference for the same medium or a shared one.',400);
        while(prev){
          check(prev.thread!==thread,'A reference cannot depend on itself, even through another note.',400);
          prev=byPick.get(prev.follows);
        }
      }
      if(credit)checkDirection(db,p,desk(p,parent),data.credit,row.guidance,connection);
      insert.run({...row,thread,version,created:new Date().toISOString()});
      if(credit)db.prepare('INSERT INTO writing_direction(reference,task) VALUES (?,?)').run(id,data.credit);
      return id;
    });
  }
  function decide(p,data){
    shape(data,['id','reference','action','prior','review']);
    const {id,reference,prior}=data;
    const action=choice(data.action,{use:true,withdraw:true},'reference decision');
    check(uuid(id)&&uuid(reference)&&(prior===null||uuid(prior)));
    return write(()=>{
      const old=db.prepare('SELECT * FROM writing_selection WHERE id=?').get(id);
      if(old){check(same(old,{id,reference,action,prior,project:p}));return reference;}
      const row=get.get(p,reference);
      if(!row)missing();
      const checkList=desk(p,reference);
      check(checkList.review===data.review,'The notes affected by this change have moved. Reopen the reference before deciding.');
      const existing=last.get(p,row.thread);
      check(prior===(existing?.id??null));
      if(action==='use'){
        check(current.get(p,row.thread).id===reference);
        check(existing?.action!=='use'||existing.reference!==reference);
        const {issue}=checkList.row;
        check(!issue,issue);
      }else check(existing?.action==='use'&&existing.reference===reference);
      select
        .run(id,p,row.thread,reference,prior,action,new Date().toISOString());
      return reference;
    });
  }
  function reviseTogether(p,data){
    shape(data,['id','reference','prior','review','entries']);
    const {id,reference,prior,review,entries}=data;
    check(uuid(id)&&uuid(reference)&&uuid(prior)&&typeof review==='string'&&/^[a-f0-9]{64}$/u.test(review));
    check(Array.isArray(entries)&&entries.length>0&&entries.length<=maxLinked,
      'Choose between 1 and '+maxLinked+' linked references.',400);
    const chosen=new Map();
    for(const item of entries){
      shape(item,['pick','guidance']);
      check(uuid(item.pick)&&!chosen.has(item.pick),'Choose each linked reference once.',400);
      chosen.set(item.pick,text(item.guidance,'Guidance',280));
    }
    const digest=createHash('sha256').update(JSON.stringify([p,reference,prior,review,[...chosen]])).digest('hex');
    return write(()=>{
      const old=db.prepare('SELECT request_hash FROM writing_change WHERE id=? AND project=?').get(id,p);
      if(old){
        check(old.request_hash===digest);
        return reference;
      }
      check(!db.prepare('SELECT id FROM writing_change WHERE id=?').get(id));
      const view=desk(p,reference);
      check(view.review===review&&view.used?.pick===prior&&view.row.id===view.latest.id&&
        view.row.id!==view.used.id&&!view.row.issue,
        'The guidance or its sources changed. Reopen the reference and review the linked notes again.');
      const ordered=view.effects.filter(x=>chosen.has(x.pick));
      check(ordered.length===chosen.size,'Choose only the affected references in this project.');
      const included=new Set([prior]);
      for(const item of ordered){
        check(!item.block&&included.has(item.follows),'Review the earlier link before updating a later one.');
        included.add(item.pick);
      }

      // A child can only follow a selection written before it. Walk that
      // same order so a payoff can follow the new clue in this transaction.
      const created=new Date().toISOString(),replacements=new Map();
      db.prepare('INSERT INTO writing_change VALUES (?,?,?)').run(id,p,digest);
      const record=db.prepare('INSERT INTO writing_change_item VALUES (?,?,?)');
      function activate(thread,next,before){
        const key=randomUUID();
        select.run(key,p,thread,next,before,'use',created);
        record.run(id,replacements.size,key);
        replacements.set(before,key);
      }
      activate(view.row.thread,reference,prior);
      for(const item of ordered){
        const {thread,kind,medium,name,private_note,revision,start,end,approval}=item;
        const next=randomUUID();
        insert.run({id:next,project:p,thread,version:item.version+1,parent:item.id,kind,medium,name,
          guidance:chosen.get(item.pick),private_note,revision,start,end,approval,
          follows:replacements.get(item.follows),created});
        activate(thread,next,item.pick);
      }
      return reference;
    });
  }
  function preview(p,medium,references){
    check(medium==='film'||medium==='game','Choose a film or game crew.',400);
    const {words,changed}=packet(p,references,medium);
    const receipt=createHash('sha256').update(JSON.stringify([p,medium,references,words])).digest('hex');
    return {words,changed,receipt};
  }
  function forSearch(p){
    return new Map([...state(p).byPick.values()].map(x=>[x.id,x.issue?'Check again':'In use']));
  }
  return {save,decide,reviseTogether,desk,eligible,packet,preview,forSearch};
}
