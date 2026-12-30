// Read only what can be traced to a saved version. A mention of a name
// or the same sentence elsewhere is never an adaptation or a dependency.
import {questUses} from '../quest/dependencies.mjs';
import {kinds,media} from './continuity.mjs';

function paths(db,p,view){
  const {row,latest,used,active}=view;
  const proposal=used&&latest.id===row.id&&used.id!==row.id;
  const origin=proposal?used:row;
  const current=used?.id===origin.id;
  const selected=new Map(active.map(r=>[r.pick,r]));
  const nodes=new Map(),byPick=new Map();
  function remember(r,parent){
    if(!nodes.has(r.id)){
      const live=selected.get(r.pick);
      nodes.set(r.id,{
        id:r.id,name:r.name,version:r.version,guide:r.guidance,scope:r.medium,topic:r.kind,
        label:kinds[r.kind][0],medium:media[r.medium],parent,pick:r.pick,
        active:Boolean(current&&live&&!live.issue&&!r.block),
        status:r.block||live?.issue||(!r.pick?'Draft':live?'In use':'Earlier selection'),
        revision:r.revision,approval:r.approval,start:r.start,end:r.end
      });
    }
    if(r.pick)byPick.set(r.pick,r.id);
  }
  if(current){
    remember(used);
    for(const later of view.effects)remember(later,byPick.get(later.follows));
  }else{
    // Historical uses can be withdrawn and picked again. Follow the
    // actual selection at each edge, even when a newer draft has the same name.
    for(const link of db.prepare(`SELECT s.id AS pick,r.id,r.name,r.version,r.guidance,r.medium,
        r.kind,r.revision,r.approval,r.start,r.end,r.follows
        FROM writing_selection s JOIN writing_reference r
          ON r.id=s.reference AND r.thread=s.thread AND r.project=s.project
        WHERE s.project=? AND s.action='use' ORDER BY s.rowid`).iterate(p)){
      if(link.id===row.id||byPick.has(link.follows))remember(link,byPick.get(link.follows));
    }
    if(!nodes.size)remember(row);
  }
  return {entries:[...nodes.values()],proposal:proposal?{id:row.id,name:row.name,version:row.version,
    guide:row.guidance,medium:media[row.medium],label:kinds[row.kind][0],topic:row.kind,
    available:!row.issue&&row.follows===used.follows,scope:row.medium,
    moved:row.approval!==used.approval||row.revision!==used.revision||
    row.start!==used.start||row.end!==used.end}:null};
}

// Independently saved alternatives have their own beat order. Traverse
// explicit setup links, even across a flashback, and stop on cycles.
function outlines(db,p,citations){
  const list=[];
  const find=db.prepare(`SELECT id,title,version,medium,steps FROM story_outline o
    WHERE project=? AND version=(SELECT max(version) FROM story_outline WHERE thread=o.thread)
    ORDER BY rowid DESC`);
  for(const row of find.iterate(p)){
    const steps=JSON.parse(row.steps),via=new Map(),next=new Map(),queue=[];
    const position=new Map(steps.map(({key},i)=>[key,i+1]));
    for(const beat of steps){
      if(beat.needs){
        if(!next.has(beat.needs))next.set(beat.needs,[]);
        next.get(beat.needs).push(beat);
      }
      const linked=citations.get(beat.revision)?.filter(r=>r.scope==='all'||r.scope===row.medium);
      if(linked?.length){
        via.set(beat.key,linked.map(r=>r.id));
        queue.push(beat);
      }
    }
    if(!queue.length)continue;
    for(const beat of queue)for(const child of next.get(beat.key)??[]){
      if(via.has(child.key))continue;
      via.set(child.key,[]);queue.push(child);
    }
    const beats=steps.filter(s=>via.has(s.key)).map(s=>({
      key:s.key,title:s.title,revision:s.revision,position:position.get(s.key),
      needs:via.has(s.needs)?position.get(s.needs):null,links:via.get(s.key)
    }));
    list.push({id:row.id,version:row.version,medium:media[row.medium],title:row.title,beats});
  }
  return list;
}

const adaptations=`WITH passages AS (
    SELECT 'scene' AS kind,b.decision,b.start,b.end,t.id AS work,t.version AS version,
      json_extract(t.content,'$.title') AS title,
      NOT EXISTS(SELECT 1 FROM beat_take n WHERE n.story=t.story AND n.version>t.version) AS latest,
      NULL AS scene,NULL AS number,NULL AS production FROM beat_passage b
      JOIN beat_take t ON t.id=b.take WHERE t.project_id=$p
    UNION ALL
    SELECT 'board',f.decision,f.start,f.end,NULL,NULL,NULL,NULL,NULL,NULL,NULL FROM chapter_storyboard f
      JOIN storyboard b ON b.id=f.storyboard_id WHERE b.project_id=$p
    UNION ALL
    SELECT 'script',s.decision,s.start,s.end,r.id,r.version,r.title,
      NOT EXISTS(SELECT 1 FROM screenplay_revision n WHERE n.thread=r.thread AND n.version>r.version),
      s.key,s.position+1,
      (SELECT d.id FROM screenplay_decision d WHERE d.thread=r.thread AND d.revision=r.id AND d.action='use'
        AND d.rowid=(SELECT max(rowid) FROM screenplay_decision WHERE thread=r.thread))
      FROM screenplay_scene s JOIN screenplay_revision r ON r.id=s.revision WHERE r.project=$p
  )
  SELECT x.*,v.id AS revision,d.rowid AS position
  FROM passages x JOIN chapter_decision d ON d.id=x.decision AND d.action='approve'
  JOIN chapter_version v ON v.id=d.revision AND v.chapter=d.chapter AND v.project_id=$p
  WHERE v.id IN (SELECT value FROM json_each($versions))
  ORDER BY d.rowid DESC,x.start,x.end,x.kind,x.version DESC,x.number`;

function production(db,p,citations){
  const groups=new Map();
  for(const item of db.prepare(adaptations).iterate({p,versions:JSON.stringify([...citations.keys()])})){
    const {decision,revision,start,end,kind}=item;
    const links=citations.get(revision).filter(r=>r.approval===decision&&r.start<end&&r.end>start&&
      (r.scope==='all'||r.scope===(kind==='scene'?'game':'film')));
    if(!links.length)continue;
    const key=decision+'/'+start+'/'+end;
    if(!groups.has(key))groups.set(key,{decision,revision,start,end,scripts:0,boards:0,takes:[],pages:[],links:new Map()});
    const group=groups.get(key);
    if(kind==='scene')group.takes.push({id:item.work,version:item.version,title:item.title,current:Boolean(item.latest)});
    else if(kind==='board')group.boards++;
    else{
      group.scripts++;
      group.pages.push({id:item.work,key:item.scene,number:item.number,current:Boolean(item.latest),
        version:item.version,title:item.title,production:item.production});
    }
    for(const r of links)group.links.set(r.id,{id:r.id,exact:start===r.start&&end===r.end});
  }
  return [...groups.values()].map(group=>({...group,links:[...group.links.values()]}));
}

export function traceConsequences(db,p,view){
  const {entries,proposal}=paths(db,p,view);
  const cited=Map.groupBy(entries.filter(x=>x.revision),x=>x.revision);
  const orders=cited.size?outlines(db,p,cited):[];
  const passages=cited.size?production(db,p,cited):[];
  const takes=passages.flatMap(item=>item.takes);
  const quests=questUses(db,p,takes.map(t=>t.id));
  for(const t of takes)t.quests=quests.get(t.id)??[];
  const ids=new Set([...cited.keys(),...orders.flatMap(x=>x.beats.map(s=>s.revision).filter(Boolean))]);
  const chapters=new Map();
  if(ids.size)for(const v of db.prepare(`SELECT v.id,v.title,v.version,
      (SELECT id FROM chapter_version WHERE chapter=v.chapter ORDER BY version DESC LIMIT 1) AS latest,
      (SELECT id FROM chapter_decision WHERE chapter=v.chapter ORDER BY rowid DESC LIMIT 1) AS decision
    FROM chapter_version v WHERE v.project_id=? AND v.id IN (SELECT value FROM json_each(?))`).iterate(p,JSON.stringify([...ids])))
    chapters.set(v.id,v);
  return {entries,orders,chapters,passages,proposal};
}
