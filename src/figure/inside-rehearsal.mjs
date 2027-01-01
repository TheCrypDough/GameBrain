import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {StudioError} from '../studio-fields.mjs';
import {revisionId} from './branch-rules.mjs';

// Separate from playable revisions. Saving work in progress never packages
// a release, contacts a crew or copies media into another file.
export const rehearsalSchema=`
  CREATE TABLE IF NOT EXISTS performance_rehearsal(
    id TEXT PRIMARY KEY,
    scene TEXT NOT NULL REFERENCES performance_scene(id),
    number INTEGER NOT NULL CHECK(number>0),
    parent TEXT REFERENCES performance_rehearsal(id),
    content TEXT NOT NULL CHECK(json_valid(content)),
    created_at TEXT NOT NULL,
    UNIQUE(scene,number)
  ) STRICT;
  PRAGMA user_version=243;
`;

export function rehearsals(db,write){
  const join=`FROM performance_rehearsal d JOIN performance_scene s ON s.id=d.scene
    JOIN figure_take t ON t.id=s.take`;
  const row=db.prepare(`SELECT d.number,d.content,d.parent FROM performance_rehearsal d
    WHERE d.scene=? AND d.id=?`);
  const missing=()=>{throw new StudioError('Open this rehearsal from its saved performance.',404);};
  const check=(p,scene)=>{
    if(!db.prepare(`SELECT 1 FROM performance_scene s JOIN figure_take t ON t.id=s.take
        WHERE t.project_id=? AND s.id=?`).get(p,scene))missing();
  };
  function open(p,scene,id){
    check(p,scene);
    const found=revisionId(id)&&row.get(scene,id);
    if(!found)missing();
    return {id,number:found.number,parent:found.parent,...JSON.parse(found.content)};
  }
  function list(p,scene){
    return db.prepare(`SELECT d.id,d.scene,d.number,d.parent,s.take,s.number AS performance,
        (SELECT number FROM performance_rehearsal WHERE id=d.parent AND scene=d.scene) AS fromNumber,
        d.content->>'$.settings.name' AS name,d.content->>'$.settings.at' AS frame,
        d.content->>'$.incomplete' AS incomplete
      ${join} WHERE t.project_id=? AND (? IS NULL OR d.scene=?)
      ORDER BY d.rowid DESC LIMIT ?`).all(p,scene??null,scene??null,scene?-1:6);
  }
  function keep(p,scene,id,parent,rehearse,token){
    if(!revisionId(id)||parent!==null&&!revisionId(parent))missing();
    return lineupWriter(db,write,token)(()=>{
      check(p,scene);
      const parentRow=parent!==null&&row.get(scene,parent);
      if(parent!==null&&!parentRow)missing();
      const data=rehearse();
      // Only a server-verified first save can introduce a Story Lab link.
      if(parentRow)data.decision=JSON.parse(parentRow.content).decision;
      const content=JSON.stringify(data);
      const previous=row.get(scene,id);
      if(previous?.parent===parent&&previous.content===content)return {id,number:previous.number};
      if(db.prepare('SELECT 1 FROM performance_rehearsal WHERE id=?').get(id))
        throw new StudioError('That save already belongs to a different rehearsal.',409);
      const {number}=db.prepare('SELECT coalesce(max(number),0)+1 AS number FROM performance_rehearsal WHERE scene=?').get(scene);
      db.prepare('INSERT INTO performance_rehearsal(id,scene,number,parent,content,created_at) VALUES(?,?,?,?,?,?)')
        .run(id,scene,number,parent,content,new Date().toISOString());
      return {id,number};
    });
  }
  return {open,list,keep};
}
