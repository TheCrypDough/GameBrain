import {randomUUID} from 'node:crypto';
import {dialogueGraph} from '../workspace/dialogue.mjs';
import {StudioError} from '../studio-fields.mjs';
import {gameRules,validRule,visitDefaults} from './visit-rules.mjs';

export const visitSchema=`
  CREATE TABLE IF NOT EXISTS character_visit(
    id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES project(id),
    output TEXT NOT NULL REFERENCES workflow_output(id), version INTEGER NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)), created_at TEXT NOT NULL,
    revision_id TEXT UNIQUE REFERENCES revision(id),
    UNIQUE(output,version), UNIQUE(output,settings)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS visits_by_project ON character_visit(project_id);
  PRAGMA user_version=202;
`;

const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(v);
function invalid(){throw new StudioError('Choose the cast and rules for this conversation.');}
function missing(){throw new StudioError('Open a saved visit from this conversation.',404);}

export function characterVisits(db,write,{outputs,actors,stage,insertRevision}){
  function scene(p,workflow,output,data){
    const graph=dialogueGraph(outputs.open(p,workflow,output));
    const memory=graph.nodes.some(row=>row.memory);
    const selection={player:'',guest:'',...visitDefaults};
    if(!data||Array.isArray(data)||typeof data!=='object')invalid();
    for(const [key,value] of Object.entries(data)){
      if(!Object.hasOwn(selection,key)||typeof value!=='string')invalid();
      selection[key]=value;
    }
    for(const key of Object.keys(visitDefaults))if(!validRule(key,selection[key]))invalid();
    if(!memory)for(const key of ['after','task','forget','gap','pace'])selection[key]=visitDefaults[key];
    const picked=[];
    function cast(key,mark,name){
      const id=selection[key];
      const take=id?actors.open(p,id):stage.standIn(mark);
      if(id)picked.push(take);
      return {...take.data,name};
    }
    const take={data:cast('player','a','Player')};
    const spec={figure:cast('guest','b','Partner'),graph,...gameRules(selection)};
    return {take,spec,selection,picked};
  }
  function open(p,id,workflow=null,output=null){
    if(!uuid(id))missing();
    const row=db.prepare(`SELECT v.id,v.output,o.workflow,v.version,v.settings,v.revision_id AS revision
      FROM character_visit v JOIN workflow_output o ON o.id=v.output AND o.project_id=v.project_id
      WHERE v.project_id=? AND v.id=?`).get(p,id);
    if(!row||workflow!==null&&row.workflow!==workflow||output!==null&&row.output!==output)missing();
    const {settings,...info}=row;
    return {...info,...scene(p,row.workflow,row.output,JSON.parse(settings))};
  }
  function save(p,workflow,output,data){
    return write(()=>{
      const settings=JSON.stringify(scene(p,workflow,output,data).selection);
      const same=db.prepare('SELECT id FROM character_visit WHERE project_id=? AND output=? AND settings=?')
        .get(p,output,settings);
      if(same)return same.id;
      const id=randomUUID();
      db.prepare(`INSERT INTO character_visit(id,project_id,output,settings,created_at,version)
        SELECT ?,?,?,?,?,coalesce(max(version),0)+1 FROM character_visit WHERE output=?`)
        .run(id,p,output,settings,new Date().toISOString(),output);
      return id;
    });
  }
  function page(p,output,before){
    const rows=db.prepare(`SELECT id,version,settings,revision_id AS revision FROM character_visit
      WHERE project_id=? AND output=? AND version<? ORDER BY version DESC LIMIT 7`)
      .all(p,output,before??Number.MAX_SAFE_INTEGER);
    const name=(id,fallback)=>{
      if(!id)return fallback;
      const item=actors.open(p,id);
      return item.name+' v'+item.version;
    };
    return {rows:rows.slice(0,6).map(({settings,...row})=>{
      const selection=JSON.parse(settings);
      const cast=[name(selection.player,'Studio lead'),name(selection.guest,'Studio partner')];
      return {...row,selection,cast};
    }),
      before:rows.length>6?rows[5].version:null};
  }
  function built(p,id){return open(p,id).revision;}
  function build(p,id,label,files){
    return write(()=>{
      const saved=open(p,id);
      if(saved.revision)throw new StudioError('This visit already has a build. Reopen the version.',409);
      const notes=`Character visit · v${saved.version}. Try an interruption and return to check the reply.`;
      const revision=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('UPDATE character_visit SET revision_id=? WHERE project_id=? AND id=?').run(revision,p,id);
      return revision;
    });
  }
  function original(p,revision){
    return !!db.prepare(`SELECT 1 FROM character_visit v JOIN revision r ON r.id=v.revision_id
      WHERE v.project_id=? AND r.project_id=v.project_id AND v.revision_id=?`).get(p,revision);
  }
  return {scene,open,save,page,built,build,original};
}
