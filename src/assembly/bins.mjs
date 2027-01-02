import {createHash} from 'node:crypto';
import {StudioError,required} from '../studio-fields.mjs';

// A bin points at exact Library versions. Removing a project pin hides its
// entry. Bringing the very same version back also restores its membership.
export const binSchema=`
  CREATE TABLE IF NOT EXISTS footage_bin(
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES project(id),
    name TEXT NOT NULL,
    folded TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK(revision>0),
    receipt TEXT NOT NULL,
    UNIQUE(project_id,folded)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS footage_bin_member(
    bin TEXT NOT NULL REFERENCES footage_bin(id),
    version TEXT NOT NULL REFERENCES library_version(id),
    PRIMARY KEY(bin,version)
  ) STRICT;
  PRAGMA user_version=286;
`;

const invalid=()=>new StudioError('Choose clips in this project and a bin.');
const conflict=()=>new StudioError('This bin changed. Refresh the bins and check your selection.',409);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u;
function folderName(raw){
  const name=required(raw,'Bin name',64);
  if(/[\p{Cc}\p{Zl}\p{Zp}\u202a-\u202e\u2066-\u2069]/u.test(name))throw new StudioError('Use a single line for the bin name.');
  return name;
}

export function footageBins(db,write,project){
  function list(p){
    project(p);
    const bins=new Map();
    for(const row of db.prepare(`SELECT b.id,b.name,b.revision,m.version,v.id AS available
      FROM footage_bin b LEFT JOIN footage_bin_member m ON m.bin=b.id
      LEFT JOIN project_library_version pin ON pin.project_id=b.project_id AND pin.version_id=m.version
      LEFT JOIN library_version v ON v.id=pin.version_id AND v.preview IN ('video/mp4','video/webm')
      WHERE b.project_id=? ORDER BY b.folded,m.rowid`).iterate(p)){
      const {id,name,revision}=row;
      if(!bins.has(id))bins.set(id,{id,name,revision,files:[],missing:0});
      if(row.available)bins.get(id).files.push(row.available);
      else if(row.version)bins.get(id).missing++;
    }
    return [...bins.values()];
  }
  function change(p,{id,action,expected,name,files}){
    const create=action==='create',rename=action==='rename';
    if(!['create','add','remove','rename'].includes(action)||typeof id!=='string'||!uuid.test(id)||
      typeof expected!=='string'||!(create?expected==='0':/^[1-9]\d{0,12}$/u.test(expected)))throw invalid();
    const title=create||rename?folderName(name):'';
    if(!create&&!rename&&name!=='')throw invalid();
    let chosen;
    try{chosen=JSON.parse(files);}catch{throw invalid();}
    if(!Array.isArray(chosen)||chosen.length>4096||(rename?chosen.length!==0:!chosen.length)||
      chosen.some(key=>typeof key!=='string'||!uuid.test(key))||new Set(chosen).size!==chosen.length)throw invalid();
    const receipt=createHash('sha256').update(JSON.stringify([action,expected,title,chosen])).digest('hex');
    return write(()=>{
      project(p);
      const bin=db.prepare('SELECT project_id,revision,receipt FROM footage_bin WHERE id=?').get(id);
      if(bin&&bin.project_id===p&&bin.receipt===receipt)return list(p);
      if(create?bin:!bin||bin.project_id!==p||String(bin.revision)!==expected)throw conflict();
      const folded=title.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ');
      if(title&&db.prepare('SELECT 1 FROM footage_bin WHERE project_id=? AND folded=? AND id<>?').get(p,folded,id))
        throw new StudioError('This name is in use. Choose the existing bin or try another name.',409);
      const ids=JSON.stringify(chosen);
      if(chosen.length!==db.prepare(`SELECT count(*) AS n FROM json_each(?) e
        JOIN project_library_version pin ON pin.version_id=e.value AND pin.project_id=?
        JOIN library_version v ON v.id=pin.version_id AND v.preview IN ('video/mp4','video/webm')`).get(ids,p).n)
        throw new StudioError('One or more clips are no longer pinned. Reopen Project footage to see the current clips.',409);
      if(create)db.prepare('INSERT INTO footage_bin(id,project_id,name,folded,revision,receipt) VALUES(?,?,?,?,1,?)').run(id,p,title,folded,receipt);
      else db.prepare(`UPDATE footage_bin SET revision=revision+1,receipt=?,name=coalesce(nullif(?,''),name),
        folded=coalesce(nullif(?,''),folded) WHERE id=? AND project_id=?`).run(receipt,title,folded,id,p);
      if(action==='remove'){
        const result=db.prepare('DELETE FROM footage_bin_member WHERE bin=? AND version IN (SELECT value FROM json_each(?))').run(id,ids);
        if(result.changes!==chosen.length)throw conflict();
      }else if(!rename){
        db.prepare('INSERT OR IGNORE INTO footage_bin_member(bin,version) SELECT ?,value FROM json_each(?)').run(id,ids);
      }
      return list(p);
    });
  }
  return {list,change};
}
