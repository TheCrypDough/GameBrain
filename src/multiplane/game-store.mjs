import {StudioError} from '../studio-fields.mjs';
import {directions,firstChoice,readChoice} from './choice.mjs';
import {uuid} from './model.mjs';

export const gameSchema=`
  CREATE TABLE IF NOT EXISTS plane_game(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    version INTEGER NOT NULL, opening TEXT NOT NULL REFERENCES plane_take(id),
    previous TEXT REFERENCES plane_game(id), settings TEXT NOT NULL CHECK(json_valid(settings)),
    created_at TEXT NOT NULL, revision TEXT UNIQUE REFERENCES revision(id),
    UNIQUE(project_id,version)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS plane_choices ON plane_game(opening,version);
  PRAGMA user_version=216;
`;

function check(ok,error='Check this playable scene.',status=400){
  if(!ok)throw new StudioError(error,status);
}
export function shotGames(db,write,desk,insertRevision){
  function open(p,id){
    check(uuid(id));
    const row=db.prepare('SELECT * FROM plane_game WHERE id=? AND project_id=?').get(id,p);
    check(row,'Choose a playable scene from this project.',404);
    const {settings,project_id,...head}=row;
    return {...head,data:JSON.parse(settings)};
  }
  function history(p,opening,before=null){
    check(before===null||Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT id,version,created_at,settings ->> '$.frame' AS frame
      FROM plane_game WHERE project_id=? AND opening=? AND version<? ORDER BY version DESC LIMIT 25`)
      .all(p,opening,before??Number.MAX_SAFE_INTEGER);
    return {rows:rows.slice(0,24),before:rows.length>24?rows[23].version:null};
  }
  function validate(p,opening,data){
    const {shot}=desk.open(p,opening);
    try{readChoice(data,shot);}catch(error){throw new StudioError(error.message);}
    const checkLinks=take=>desk.checkImages(p,{layers:take.layers.filter(l=>l.visible)});
    checkLinks(shot);
    for(const side of directions)if(data[side].take)checkLinks(desk.open(p,data[side].take).shot);
  }
  function save(p,opening,body){
    check(body&&Object.keys(body).length===3&&uuid(body.id)&&(body.previous===null||uuid(body.previous)));
    const {id,previous,data}=body;
    return write(()=>{
      validate(p,opening,data);
      const settings=JSON.stringify(data);
      const retry=db.prepare('SELECT * FROM plane_game WHERE id=?').get(id);
      if(retry){
        check(retry.project_id===p&&retry.opening===opening&&retry.previous===previous&&retry.settings===settings,
          'That save already has a different scene.',409);
        return open(p,id);
      }
      if(previous!==null)check(open(p,previous).opening===opening,'Start a new scene for another opening.');
      const version=db.prepare('SELECT COALESCE(MAX(version),0)+1 AS n FROM plane_game WHERE project_id=?').get(p).n;
      db.prepare('INSERT INTO plane_game(id,project_id,version,opening,previous,settings,created_at) VALUES (?,?,?,?,?,?,?)')
        .run(id,p,version,opening,previous,settings,new Date().toISOString());
      return open(p,id);
    });
  }
  function view(p,source,id,frame){
    const saved=id?open(p,id):null;
    const opening=saved?.opening??source;
    const {name,version,shot}=desk.open(p,opening);
    const data=saved?.data??firstChoice(shot);
    if(frame!=null){
      check(!id&&/^(0|[1-9][0-9]{0,2})$/u.test(frame)&&Number(frame)<shot.frames);
      data.frame=Number(frame);
    }
    const choices=desk.history(p);
    for(const side of directions){
      const take=data[side].take;
      if(take&&!choices.rows.some(r=>r.id===take)){
        const {shot,...head}=desk.open(p,take);
        choices.rows.push(head);
      }
    }
    return {name,version,opening,saved,data,choices,history:history(p,opening),shot};
  }
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      check(!saved.revision,'Open this build from its saved scene.',409);
      validate(p,saved.opening,saved.data);
      const notes=`Multiplane Studio · playable scene ${saved.version}. Try both exits and skip the opening.`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('UPDATE plane_game SET revision=? WHERE id=?').run(revision,id);
      return revision;
    });
  }
  function original(p,revision){
    return !!db.prepare(`SELECT 1 FROM plane_game g JOIN revision r ON r.id=g.revision
      WHERE g.project_id=? AND r.project_id=g.project_id AND g.revision=?`).get(p,revision);
  }
  return {open,save,view,history,original,built:(p,id)=>open(p,id).revision,build};
}
