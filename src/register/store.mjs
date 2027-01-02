import {StudioError,choice,required} from '../studio-fields.mjs';
import {roles,compatible} from '../references/plan.mjs';
import {kinds} from '../references/codes.mjs';
export {kinds};

export const registerSchema=`
  CREATE TABLE IF NOT EXISTS asset_register (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    role TEXT NOT NULL,
    number INTEGER NOT NULL CHECK(number>0),
    variant INTEGER NOT NULL CHECK(variant>0),
    revision INTEGER NOT NULL CHECK(revision>0),
    prior TEXT REFERENCES asset_register(id),
    name TEXT NOT NULL,
    state TEXT NOT NULL,
    cue TEXT NOT NULL,
    file TEXT REFERENCES library_version(id),
    saved TEXT NOT NULL,
    UNIQUE(project_id,role,number,variant,revision)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS register_file ON asset_register(project_id,file);
  CREATE INDEX IF NOT EXISTS slot_register ON reference_slot(json_extract(use_case,'$.entry'))
    WHERE json_extract(use_case,'$.entry') IS NOT NULL;
  PRAGMA user_version=266;
`;

// A code names one variant for the entire project. A version of that
// variant names exactly one set of directions and one optional file.
const key=value=>typeof value==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/u.test(value);
const tidy=value=>value.normalize('NFKC').replace(/\s+/gu,' ').toLowerCase();
const conflict=()=>new StudioError('The register changed. Open the latest entry before saving again.',409);
const pick=(value,label,max)=>{
  const s=required(value,label,max);
  if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]|@\s*(image|audio|video)\s*\d/iu.test(s))
    throw new StudioError('Use plain text. Studio numbers the files for you.');
  return s;
};
export const codeFor=r=>kinds[r.role][0]+String(r.number).padStart(2,'0')+(r.variant===1?'':'-'+r.variant);
const decorate=r=>({...r,code:codeFor(r)});
const same='a.project_id=r.project_id AND a.role=r.role AND a.number=r.number AND a.variant=r.variant';
const current=`NOT EXISTS(SELECT 1 FROM asset_register a WHERE ${same} AND a.revision>r.revision)`;

export function assetRegister(db,write,project,refs){
  function get(p,id){
    const r=key(id)&&db.prepare('SELECT * FROM asset_register WHERE project_id=? AND id=?').get(p,id);
    if(!r)throw new StudioError('That asset entry is unavailable in this project.',404);
    return decorate(r);
  }
  function list(p){
    project(p);
    return db.prepare(`SELECT * FROM asset_register r WHERE r.project_id=? AND ${current}
      ORDER BY r.role,r.number,r.variant`).all(p).map(decorate);
  }
  function save(p,input){
    const {request,mode,prior}=input;
    if(!key(request)||!['add','variant','update'].includes(mode)||(mode==='add'?prior!=='':!key(prior)))
      throw new StudioError('Open the register again before saving.');
    const role=choice(input.role,kinds,'asset type');
    const name=pick(input.name,'Asset name',80),state=pick(input.state,'Variant',64);
    const cue=pick(input.cue,'What to keep',280),file=input.file===''?null:input.file;
    if(file!==null&&!key(file))throw new StudioError('Choose a pinned file or plan the asset first.');
    return write(()=>{
      project(p);
      const parent=prior?get(p,prior):null;
      if(parent&&parent.role!==role)throw new StudioError('Keep this asset type or create a separate asset.');
      const revision=mode==='update'?parent.revision+1:1;
      const existing=db.prepare('SELECT * FROM asset_register WHERE id=?').get(request);
      if(existing){
        if(existing.project_id!==p||existing.prior!==(prior||null)||existing.revision!==revision||
           existing.name!==name||existing.state!==state||existing.role!==role||existing.cue!==cue||existing.file!==file)
          throw conflict();
        return decorate(existing);
      }
      const rows=list(p).filter(r=>r.role===role);
      if(parent&&!rows.some(r=>r.id===parent.id))throw conflict();
      if(file){
        const pinned=refs.pins(p).find(f=>f.id===file);
        if(!pinned)throw new StudioError('That version needs to be pinned to this project.',409);
        if(!compatible(role,pinned))throw new StudioError('Choose a matching reference for '+roles[role][0]+'.');
      }
      const match=rows.find(r=>!(mode==='update'&&parent.id===r.id)&&
        (tidy(r.name)===tidy(name)||parent?.number===r.number)&&tidy(r.state)===tidy(state));
      if(match)throw new StudioError('Use '+match.code+' or give the variant a different name.',409);
      const family=rows.find(r=>tidy(r.name)===tidy(name)&&r.number!==parent?.number);
      if(family)throw new StudioError('Choose Add variant on '+family.code+' to keep the versions together.',409);
      if(mode==='update'&&name===parent.name&&state===parent.state&&cue===parent.cue&&file===parent.file)
        throw new StudioError('Change a file or direction before saving a new version.');
      const number=parent?.number??(rows.at(-1)?.number??0)+1;
      const variant=mode==='update'?parent.variant:(rows.findLast(r=>r.number===number)?.variant??0)+1;
      db.prepare('INSERT INTO asset_register VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(request,p,role,number,variant,revision,prior||null,name,state,cue,file,new Date().toISOString());
      return get(p,request);
    });
  }
  // One project scan, including older revisions only where a code is named.
  // No file IDs, directions, previous briefs or content leave this lookup.
  function byCode(p,codes){
    project(p);
    const entries=new Map();
    if(!codes.size)return entries;
    const rows=db.prepare(`SELECT a.id,role,number,variant,revision,name,state,
        CASE WHEN a.file IS NULL THEN 'plan' WHEN pin.version_id IS NULL THEN 'pin' ELSE 'ready' END AS status
      FROM asset_register a LEFT JOIN project_library_version pin ON pin.project_id=a.project_id AND pin.version_id=a.file
      WHERE a.project_id=?`);
    for(const row of rows.iterate(p)){
      const code=codeFor(row);
      if(!codes.has(code))continue;
      if(!entries.has(code))entries.set(code,{latest:0,versions:new Map()});
      const entry=entries.get(code);
      entry.latest=Math.max(entry.latest,row.revision);
      entry.versions.set(row.revision,{id:row.id,name:row.name,state:row.state,status:row.status});
    }
    return entries;
  }
  function choices(p){
    project(p);
    return db.prepare(`SELECT role,number,variant,revision,name,state,
        CASE WHEN r.file IS NULL THEN 'Planned' WHEN pin.version_id IS NULL THEN 'Pin missing' ELSE 'Pinned' END AS status
      FROM asset_register r LEFT JOIN project_library_version pin ON pin.project_id=r.project_id AND pin.version_id=r.file
      WHERE r.project_id=? AND ${current} ORDER BY r.name COLLATE NOCASE,r.role,r.number,r.variant`)
      .all(p).map(row=>({code:codeFor(row),revision:row.revision,role:kinds[row.role][1],
        name:row.name,state:row.state,status:row.status}));
  }
  function exact(p,id,revision){
    const current=get(p,id);
    const row=db.prepare(`SELECT * FROM asset_register WHERE project_id=? AND role=? AND number=? AND variant=? AND revision=?`)
      .get(p,current.role,current.number,current.variant,revision);
    if(!row)throw new StudioError('That version is missing for this code.',404);
    return decorate(row);
  }
  function history(p,id){
    const item=get(p,id);
    return db.prepare(`SELECT * FROM asset_register WHERE project_id=? AND role=? AND number=? AND variant=?
      ORDER BY revision DESC`).all(p,item.role,item.number,item.variant).map(decorate);
  }
  function uses(p){
    return db.prepare(`SELECT json_extract(s.use_case,'$.entry') AS entry, r.id,r.version,r.shot,r.board,r.board_version,
      json_extract(r.direction,'$.title') AS title,
      NOT EXISTS(SELECT 1 FROM shot_reference later WHERE later.parent=r.id) AS latest
      FROM shot_reference r JOIN reference_slot s ON s.set_id=r.id
      WHERE r.project_id=? AND json_extract(s.use_case,'$.entry') IS NOT NULL
      ORDER BY r.rowid DESC`).all(p);
  }
  return {get,list,save,history,uses,exact,byCode,choices};
}

// Only this pair of public labels enters the prompt. IDs stay in private
// records. An older set continues to use the originally selected revision.
export function registeredSlot(db,p,row){
  const item=db.prepare('SELECT * FROM asset_register WHERE project_id=? AND id=?').get(p,row.entry);
  if(!item||!item.file||item.file!==row.version||item.role!==row.role||codeFor(item)!==row.code||item.revision!==row.revision)
    throw new StudioError('Reopen the asset register and choose the exact file and version for this role.',409);
}
