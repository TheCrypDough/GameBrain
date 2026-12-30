import {storySources,storyChoices} from '../manuscript/casting-guidance.mjs';
import {playKinds} from './plan.mjs';
import {randomUUID} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {inLineup} from '../workspace/lineup-transaction.mjs';

export const productionCastSchema=`
  CREATE TABLE IF NOT EXISTS production_cast(
    project_id TEXT NOT NULL REFERENCES project(id),
    source TEXT NOT NULL REFERENCES figure_take(id),
    local TEXT NOT NULL UNIQUE REFERENCES figure_take(id),
    output_id TEXT NOT NULL REFERENCES production_output(id),
    PRIMARY KEY(project_id,source),
    CHECK(local<>source)
  ) STRICT;
  PRAGMA user_version=252;
`;

function demand(value,message='Choose a performance on the current production plan.',status=404){
  if(!value)throw new StudioError(message,status);
  return value;
}

export function productionCasting(db,write,{project,latest,actors,id,work,origin}){
  // A new plan can remove a linked project. Rebuild the allowed set on
  // every read and again inside the transaction, including for a retry.
  function context(owner,plan,piece,from){
    const saved=latest(owner);
    demand(saved?.id===plan,'The plan changed. Return to the current production.',409);
    const selected=demand(saved.outputs.find(o=>o.id===piece));
    const target=selected.project??owner;
    const projects=new Map([[owner,{id:owner,title:project(owner).title,home:true}]]);
    for(const item of saved.outputs)if(item.project)
      projects.set(item.project,{id:item.project,title:item.name,home:false});
    const source=demand(projects.get(from===null?target:id(from)));
    return {saved,selected,source,target:demand(projects.get(target)),projects:[...projects.values()]};
  }
  function localTake(target,source){
    const row=db.prepare('SELECT local FROM production_cast WHERE project_id=? AND source=?').get(target,source);
    return row?actors.open(target,row.local):null;
  }
  function view(owner,plan,piece,{from=null,take=null,before=null,older=null}={}){
    const ctx=context(owner,plan,piece,from);
    const {source,target}=ctx;
    demand(before===null||take===null&&/^[1-9][0-9]{0,15}$/u.test(before),'Choose a page of performances.',400);
    const page=actors.page(source.id,before===null?null:Number(before));
    const key=take===null?page.rows[0]?.id:id(take);
    const performance=key?actors.open(source.id,key):null;
    const local=!performance?null:source.id===target.id?performance:localTake(target.id,key);
    demand(!older||local&&take&&before===null,'Choose a local performer first.',400);
    const options=local?work.list(owner,piece,older,{project:target.id,quests:playKinds.includes(ctx.selected.kind)}):null;
    return {...ctx,page,paged:before!==null,performance,local,options};
  }
  function keep(owner,plan,piece,{from,take,target,name}){
    return inLineup(db,write,token=>{
      const ctx=context(owner,plan,piece,from);
      demand(ctx.target.id===target&&ctx.source.id!==target,'Check the source and destination projects.',409);
      demand(typeof name==='string'&&name.isWellFormed()&&name.trim()&&name.length<=80,'Give the local performance a name.',400);
      const original=actors.open(ctx.source.id,id(take));
      const prior=localTake(target,take);
      if(prior){
        demand(prior.name===name.trim(),'This take is already here. Open its local version to make changes.',409);
        return prior;
      }
      // Only the typed figure and a fresh local title cross the boundary.
      // The source's portrait, workflow, notes and team decisions stay there.
      const local=actors.save(target,{id:randomUUID(),previous:null,design:null,workflow:null,
        data:{...original.data,name}},token);
      db.prepare('INSERT INTO production_cast VALUES(?,?,?,?)').run(target,take,local.id,piece);
      return local;
    });
  }
  // An actor can belong to a project with its own plan, a piece on a
  // parent plan, or both. A detached piece no longer grants that route.
  function destinations(p,preferred){
    const parent=origin(p)?.owner;
    const groups=[];
    for(const owner of [parent,p]){
      if(!owner)continue;
      const plan=latest(owner);
      if(!plan||owner!==p&&!plan.outputs.some(piece=>piece.project===p))continue;
      const rows=plan.outputs.map(piece=>({
        id:piece.id,kind:piece.kind,name:piece.name,
        local:(piece.project??owner)===p,
        audition:piece.id===preferred
      }));
      const order=row=>row.audition?0:row.local?1:2;
      rows.sort((a,b)=>order(a)-order(b));
      groups.push({owner,plan:plan.id,version:plan.version,rows});
    }
    return groups.sort((a,b)=>Number(b.rows[0].audition)-Number(a.rows[0].audition));
  }
  return {view,keep,destinations,
    storySources:(p,piece)=>storySources(db,p,piece),
    storyChoices:(p,piece,from)=>storyChoices(db,p,piece,from)
  };
}
