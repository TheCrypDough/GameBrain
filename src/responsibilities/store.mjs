import { StudioError, choice, required } from '../studio-fields.mjs';
import { signalSql } from './activity.mjs';
import { contractFor, checkEvidence, currentState, duration, dueNow, digest } from './checks.mjs';

export const responsibilitySchema=`
  CREATE TABLE IF NOT EXISTS crew_responsibility (
    mission_id TEXT PRIMARY KEY REFERENCES mission(id),
    id TEXT NOT NULL UNIQUE,
    contract TEXT NOT NULL CHECK(json_valid(contract)),
    state TEXT NOT NULL CHECK(state IN ('active','paused','held','finished')),
    expires INTEGER NOT NULL,
    serial INTEGER NOT NULL,
    failures INTEGER NOT NULL,
    blocker INTEGER,
    checked INTEGER,
    updated INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS crew_check (
    mission_id TEXT NOT NULL REFERENCES crew_responsibility(mission_id),
    serial INTEGER NOT NULL,
    kind TEXT NOT NULL,
    at INTEGER NOT NULL,
    record TEXT NOT NULL CHECK(json_valid(record)),
    PRIMARY KEY (mission_id,serial)
  ) STRICT;
  PRAGMA user_version=125;
`;
const stale=()=>{throw new StudioError('The responsibility or its work changed. Reopen it before continuing.',409)};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const pageSize=12;
function offset(page){
  if (!/^[1-9]\d{0,6}$/u.test(String(page))) throw new StudioError('Choose a valid page.');
  return (Number(page)-1)*pageSize;
}
function event(row) {
  if (!row) return null;
  return {serial:row.serial,kind:row.kind,at:row.at,...JSON.parse(row.record)};
}

export function responsibilities(db, write, {create, requireProject}) {
  const byId=db.prepare('SELECT * FROM crew_responsibility WHERE mission_id=?');
  const byCheck=db.prepare('SELECT * FROM crew_check WHERE mission_id=? AND serial=?');
  const approved=db.prepare(`SELECT m.title,m.state,m.scope_id,m.approved_by,m.ready_at,
    s.actions,s.mode,s.active FROM mission m LEFT JOIN execution_scope s ON s.id=m.scope_id
    WHERE m.project_id=? AND m.id=?`);
  const taskRows=db.prepare(`SELECT t.id,t.specialist,t.action,r.state,r.updated_at AS updated,
    length(trim(coalesce(r.answer,'')))>0 AS report
    FROM mission_task t LEFT JOIN mission_run r ON r.task_id=t.id
    WHERE t.mission_id=? ORDER BY t.position`);
  const source=db.prepare(`SELECT ${signalSql} AS signature FROM crew_responsibility r
    JOIN mission m ON m.id=r.mission_id LEFT JOIN execution_scope s ON s.id=m.scope_id WHERE m.id=?`);
  const asset=db.prepare(`SELECT v.id,v.label,v.sha256,v.size,a.title,a.id AS assetId FROM project_library_version p
    JOIN library_version v ON p.version_id=v.id JOIN library_asset a ON a.id=v.asset_id
    WHERE p.project_id=? AND p.version_id=?`);
  const web=db.prepare(`SELECT v.id AS revision,v.label,b.build FROM revision v JOIN revision_web_build b
    ON b.revision_id=v.id WHERE v.project_id=? ORDER BY v.rowid DESC LIMIT 1`);
  const film=db.prepare(`SELECT v.id AS revision,v.label,f.id,f.type,f.size,f.sha256 FROM revision v
    JOIN revision_preview f ON f.revision_id=v.id WHERE v.project_id=? ORDER BY v.rowid DESC LIMIT 1`);

  function missionRecord(p,m) {
    const row=approved.get(p,m);
    if (!row) throw new StudioError('Choose a mission from this project.',404);
    const steps=taskRows.all(m).map(t=>({...t,state:t.state??'waiting',report:Boolean(t.report)}));
    const consent=Boolean(row.scope_id&&row.ready_at);
    return {
      id:m,title:row.title,state:row.state,steps,approved:consent,
      authorization:!consent?'Draft':row.approved_by?'Owner approved':'Scoped YOLO',
      allowed:row.actions?JSON.parse(row.actions):[],mode:row.mode,approvedAt:row.ready_at,
      scope:row.scope_id ? digest(row.scope_id) : null,retired:Boolean(row.scope_id&&!row.active)
    };
  }

  function reference(p,c) {
    if (c?.evidence==='asset') return asset.get(p,c.asset.version);
    if (c?.evidence==='web') {
      const row=web.get(p);
      if (row) return {...row,build:JSON.parse(row.build)};
    }
    if (c?.evidence==='video') {
      const row=film.get(p);
      if (row) {
        const {revision,label,...media}=row;
        return {revision,label,media};
      }
    }
    return null;
  }

  function snapshot(p,m,now,includeProof=true) {
    const mission=missionRecord(p,m);
    const row=byId.get(m);
    if (!row) return {view:{mission,contract:null,stamp:digest(mission)}};
    const contract=JSON.parse(row.contract);
    const last=row.checked?event(byCheck.get(m,row.checked)):null;
    const ref=includeProof?reference(p,contract):null;
    const state=currentState(row,now);
    const signal=source.get(m).signature;
    const due=dueNow({state,contract},now,signal,last);
    const view={mission,contract,state,signal,due,serial:row.serial,expires:row.expires,
      failures:row.failures,blocker:row.blocker,updated:row.updated,last,
      stamp:digest([p,m,mission,signal,row.serial,row.id,state,ref])};
    return {row,view,ref};
  }

  function page(p,m,number=1) {
    const {view}=snapshot(p,m,Date.now());
    const history=db.prepare(`SELECT * FROM crew_check WHERE mission_id=?
      ORDER BY serial DESC LIMIT ? OFFSET ?`).all(m,pageSize+1,offset(number));
    return {...view,events:history.slice(0,pageSize).map(event),page:Number(number),more:history.length>pageSize,
      issue:view.blocker?event(byCheck.get(m,view.blocker)):null};
  }

  function list(p,number=1) {
    requireProject(p);
    const rows=db.prepare(`SELECT r.mission_id FROM mission m JOIN crew_responsibility r ON r.mission_id=m.id
      WHERE m.project_id=? ORDER BY r.state='finished',r.blocker IS NULL,r.updated DESC,r.rowid DESC
      LIMIT ? OFFSET ?`).all(p,pageSize+1,offset(number));
    return {page:Number(number),more:rows.length>pageSize,items:rows.slice(0,pageSize).map(({mission_id:m})=>{
      const {view}=snapshot(p,m,Date.now(),false);
      const {contract,state,due,blocker,expires,mission,last}=view;
      return {id:m,title:mission.title,contract,state,due,blocker,expires,checked:last?.at};
    })};
  }

  function append(m,view,next,kind,detail,now) {
    const serial=view.serial+1;
    const body={record:view.mission,expires:next.expires,state:next.state,
      failures:next.failures,blocker:next.blocker,...detail};
    db.prepare('INSERT INTO crew_check VALUES (?,?,?,?,?)').run(m,serial,kind,now,JSON.stringify(body));
    const changed=db.prepare(`UPDATE crew_responsibility SET serial=?,state=?,failures=?,blocker=?,checked=?,updated=?,expires=?
      WHERE mission_id=? AND serial=?`)
      .run(serial,next.state,next.failures,next.blocker,next.checked,now,next.expires,m,view.serial);
    if (!changed.changes) stale();
    return {event:{serial,kind,at:now,...body}};
  }

  function assign(p,fields) {
    return write(()=>{
      requireProject(p);
      let m=fields.mission;
      if (m) {
        const {view}=snapshot(p,m,Date.now());
        if (view.contract||view.stamp!==fields.stamp) stale();
      }
      if (!uuid.test(fields.id??'')) throw new StudioError('Open a new responsibility form.');
      if (db.prepare('SELECT 1 FROM crew_responsibility WHERE id=?').get(fields.id)) stale();
      const contract=contractFor(fields,fields.version?asset.get(p,fields.version):null);
      const now=Date.now();
      const expires=now+duration(fields.days);
      if (!m) {
        const title=required(fields.title,'Mission title',120);
        m=create(p,{title,goal:contract.outcome+'\nOwner test · '+contract.success});
      }
      db.prepare(`INSERT INTO crew_responsibility VALUES (?,?,?,'active',?,0,0,NULL,NULL,?)`)
        .run(m,fields.id,JSON.stringify(contract),expires,now);
      const {view,row}=snapshot(p,m,now);
      append(m,view,row,'assigned',{},now);
      return m;
    });
  }

  function reviewed(p,m,fields,now) {
    const current=snapshot(p,m,now);
    if (!current.row || fields.stamp!==current.view.stamp) stale();
    return current;
  }
  function change(p,m,fields) {
    return write(()=>{
      const now=Date.now();
      const {view,row}=reviewed(p,m,fields,now);
      const action=choice(fields.action,{pause:1,resume:1,renew:1},'state change');
      if (action==='renew') {
        if (view.state!=='expired') stale();
        row.expires=now+duration(fields.days);
        return append(m,view,row,'renewed',{},now);
      }
      if (action==='pause') {
        if (view.state!=='active') stale();
        row.state='paused';
        return append(m,view,row,'paused',{},now);
      }
      if (!['paused','held'].includes(view.state)) stale();
      if (view.state==='held') row.failures=0;
      row.state='active';
      return append(m,view,row,'resumed',{},now);
    });
  }

  async function check(p,m,fields,tools={}) {
    const action=choice(fields.action,{check:1,resolve:1,finish:1},'check');
    const initial=reviewed(p,m,fields,Date.now());
    const {contract,mission,state,blocker}=initial.view;
    if (state!=='active'||(action==='resolve'&&!blocker)||(action==='finish'&&blocker)) stale();
    const note=action==='check'&&!fields.note?'':required(fields.note,'Your observation',480);
    const evidence=await checkEvidence(contract,mission,initial.ref,tools);
    return write(()=>{
      tools.confirm?.();
      const now=Date.now();
      // Check the pin, revision, task records, lease-independent state and
      // owner decision again after reading any files outside the transaction.
      const {view,row}=reviewed(p,m,fields,now);
      const information={evidence,note,requested:action,signal:view.signal};
      row.checked=view.serial+1;
      if (!evidence.ok) {
        row.blocker??=row.checked;
        row.failures++;
        if (row.failures>=3) row.state='held';
        return append(m,view,row,'blocked',information,now);
      }
      row.failures=0;
      if (action==='resolve') row.blocker=null;
      if (action==='finish') row.state='finished';
      return append(m,view,row,{resolve:'resolved',finish:'finished',check:'checked'}[action],information,now);
    });
  }
  return {open:page,list,assign,check,change,checkpoint:(p,m)=>snapshot(p,m,Date.now()).view};
}
