import { StudioError } from '../studio-fields.mjs';

export const streetKitSchema=`
  CREATE TABLE IF NOT EXISTS street_output (
    street TEXT NOT NULL REFERENCES street_set(id),
    role TEXT NOT NULL CHECK(role IN ('model','texture','data','music','blender')),
    version TEXT UNIQUE NOT NULL REFERENCES library_version(id),
    PRIMARY KEY(street,role)
  ) STRICT;
  PRAGMA user_version=133;
`;

const slots={
  model:['street.glb','Editable street','model'],
  texture:['trims.png','Market trims','image'],
  data:['street.json','Street layout','document'],
  music:['music.wav','Market score','audio'],
  blender:['street.blend','Blender street','model']
};
export const baseFiles=['model','texture','data','music'];
const changed=()=>new StudioError('The street or a linked file changed. Reopen this street before saving.',409);

export function streetLibrary(db,write,saveVersion,pinVersion){
  const location=db.prepare('SELECT version,digest,recipe FROM street_set WHERE project_id=? AND id=?');
  const outputs=db.prepare(`SELECT o.role,v.id,v.asset_id,v.filename,v.size,v.sha256,v.tool,p.version_id IS NOT NULL AS pinned
    FROM street_output o JOIN library_version v ON v.id=o.version
    LEFT JOIN project_library_version p ON p.project_id=? AND p.version_id=v.id
    WHERE o.street=? ORDER BY o.role`);
  function open(project,id,digest){
    const row=location.get(project,id);
    if(!row || row.digest!==digest)throw changed();
    const rows=outputs.all(project,id);
    if(rows.length && (baseFiles.some(role=>!rows.find(r=>r.role===role))||
      rows.some(r=>slots[r.role][0]!==r.filename)))throw changed();
    return rows;
  }
  function pin(project,id,digest,files,existing,version) {
    return write(()=>{
      const prior=open(project,id,digest);
      const row=location.get(project,id);
      if(prior.length!==existing.length||prior.some(item=>!existing.includes(item.id)))throw changed();
      const roles=prior.length?version&&!prior.some(r=>r.role==='blender')?['blender']:[]:baseFiles;
      if(files.length!==roles.length||(!prior.length&&version))throw changed();
      const saved=[];
      for(const role of roles){
        const [filename,part,type]=slots[role];
        const data=files.find(f=>f.filename===filename&&f.kind===type);
        if(!data)throw changed();
        const item=saveVersion(null,{
          title:JSON.parse(row.recipe).name+' · '+part,
          label:'Street v'+row.version+' · '+id.slice(0,8),
          credit:'GameBrain · Street set',tool:version?'Blender '+version:'GameBrain · Street set',
          rights:'Original generated street set, camera moves, trim sheet and score.'
        },data);
        db.prepare('INSERT INTO street_output VALUES (?,?,?)').run(id,role,item.versionId);
        saved.push(item);
      }
      for(const file of prior)pinVersion(project,file.id);
      for(const row of saved)pinVersion(project,row.versionId);
      return saved;
    });
  }
  return {open,pin};
}
