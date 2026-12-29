import {lineupWriter} from '../workspace/lineup-transaction.mjs';
import {randomUUID} from 'node:crypto';
import {proposals,verifyChoices,validSelection} from './proposals.mjs';
import {visitPasses,visitContract,visitLocks} from './visit-roles.mjs';
import {choiceFields} from '../workspace/decisions.mjs';
import {menuHints} from '../workspace/menu-hints.mjs';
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

export function characterVisits(db,write,{outputs,actors,stage,workflows,insertRevision}){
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
    const {credits=[],...data}=JSON.parse(settings);
    return {...info,credits,...scene(p,row.workflow,row.output,data)};
  }
  function team(p,work){
    const row=workflows.open(p,work);
    if(row.plan.key!=='companion')missing();
    return row;
  }
  function assign(p,workflow,output,id,request,note,choices={}){
    const saved=open(p,id,workflow,output);
    if(!saved.spec.graph.nodes.some(n=>n.memory))throw new StudioError('Save a conversation with a choice and a return line first.');
    if(typeof note!=='string'||!note.isWellFormed()||note.length>240||/\p{Cc}/u.test(note))
      throw new StudioError('Use one line of up to 240 characters for the team.');
    const brief='A courtyard meeting. The character has a refusal, a promise and a changed line on return. '+
      (note.trim()||'Make the change obvious on the second visit.');
    return workflows.planVisit(p,request,brief,id,visitPasses,visitLocks(choices)).id;
  }
  function desk(p,work){
    const {plan}=team(p,work);
    const bound=plan.visit;
    const rows=db.prepare(`SELECT v.id,v.output,v.version,o.workflow,o.title FROM character_visit v
      JOIN workflow_output o ON o.id=v.output AND o.project_id=v.project_id
      WHERE v.project_id=? AND (? IS NULL OR v.id=?) AND length(json_extract(o.snapshot,'$.fields.choice'))>0
      ORDER BY v.rowid DESC LIMIT 8`).all(p,bound??null,bound??null);
    if(bound&&!rows.length)missing();
    return {rows,bound:!!bound};
  }
  function advice(p,workflow,output,selection,source){
    if(!source||typeof source!=='object'||Object.keys(source).sort().join(',')!=='base,keys,work'||
      !uuid(source.base)||source.work!==null&&!uuid(source.work))invalid();
    const {base,work,keys}=source;
    const prior=open(p,base,workflow,output);
    validSelection(keys,8);
    let runs=[];
    if(work){
      const {plan}=team(p,work);
      if(plan.visit&&plan.visit!==base||!prior.spec.graph.nodes.some(n=>n.memory))missing();
      const details=workflows.details(p,work);
      runs=proposals(details.threads,visitContract,menuHints(plan.brief,choiceFields(plan)));
    }
    const credits=verifyChoices(runs,prior.credits,keys,selection)
      .sort((a,b)=>a.control<b.control?-1:1);
    return {base,work,runs,credits};
  }
  function save(p,workflow,output,data,source=null){
    return write(()=>{
      const {selection}=scene(p,workflow,output,data);
      const credits=source?advice(p,workflow,output,selection,source).credits:[];
      return insert(p,output,selection,credits);
    });
  }
  function fromRehearsal(p,workflow,output,data,credits,token){
    if(!token)invalid();
    return lineupWriter(db,write,token)(()=>{
      const {selection}=scene(p,workflow,output,data);
      return insert(p,output,selection,credits);
    });
  }
  function insert(p,output,selection,credits){
    const settings=JSON.stringify(credits.length?{...selection,credits}:selection);
    const same=db.prepare('SELECT id FROM character_visit WHERE project_id=? AND output=? AND settings=?')
      .get(p,output,settings);
    if(same)return same.id;
    const id=randomUUID();
    db.prepare(`INSERT INTO character_visit(id,project_id,output,settings,created_at,version)
      SELECT ?,?,?,?,?,coalesce(max(version),0)+1 FROM character_visit WHERE output=?`)
      .run(id,p,output,settings,new Date().toISOString(),output);
    return id;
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
      const {credits,...selection}=JSON.parse(settings);
      const cast=[name(selection.player,'Studio lead'),name(selection.guest,'Studio partner')];
      return {...row,selection,cast};
    }),
      before:rows.length>6?rows[5].version:null};
  }
  // Resolve every selection through the original project and immutable
  // conversation output. Only the lines a player can hear leave this desk.
  function recent(p,selected){
    const ids=db.prepare(`SELECT id FROM character_visit WHERE project_id=?
      ORDER BY created_at DESC,rowid DESC LIMIT 8`).all(p).map(row=>row.id);
    if(selected&&!ids.includes(selected))ids.unshift(selected);
    return ids.map(id=>{
      const {version,workflow,output,spec}=open(p,id);
      return {id,version,workflow,output,spec};
    });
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
  return {scene,open,save,fromRehearsal,page,recent,built,build,original,assign,desk,advice};
}
