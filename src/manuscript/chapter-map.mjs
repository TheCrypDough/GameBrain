import {StudioError} from '../studio-fields.mjs';

// Read only the labels for the author's map. Don't open every manuscript,
// review or scene, or treat a later draft as an adaptation decision.
const chapters=`SELECT first.chapter,v.id,v.title,v.version,d.id AS decision,d.action,
    CASE WHEN d.action='approve' THEN decided.id END AS source,
    decided.version AS decisionVersion
  FROM chapter_version first
  JOIN chapter_version v ON v.chapter=first.chapter AND v.project_id=first.project_id
    AND v.version=(SELECT max(version) FROM chapter_version WHERE chapter=first.chapter)
  LEFT JOIN chapter_decision d ON d.rowid=(
    SELECT rowid FROM chapter_decision WHERE chapter=first.chapter ORDER BY rowid DESC LIMIT 1)
  LEFT JOIN chapter_version decided ON decided.id=d.revision
    AND decided.project_id=first.project_id AND decided.chapter=first.chapter
  WHERE first.project_id=? AND first.version=1 ORDER BY first.rowid`;

// Only the newest take of a story counts, even if its source was moved.
// Board version one has the chapter timing. Link separately to the latest edit.
const links=oneApproval=>`SELECT d.chapter,d.revision,d.id AS decision,v.version AS sourceVersion,work.*
  FROM (
    SELECT 'board' AS kind,b.id,s.version,json_extract(s.content,'$.title') AS title,
      f.decision AS pin,f.start,f.end,b.rowid AS position
    FROM storyboard b JOIN chapter_storyboard f ON f.storyboard_id=b.id
    JOIN storyboard_version s ON s.storyboard_id=b.id
    WHERE b.project_id=?${oneApproval?' AND f.decision=?':''}
      AND s.version=(SELECT max(version) FROM storyboard_version WHERE storyboard_id=b.id)
    UNION ALL
    SELECT 'take',t.id,t.version,json_extract(t.content,'$.title'),a.decision,a.start,a.end,t.rowid
    FROM beat_take t JOIN beat_passage a ON a.take=t.id
    WHERE t.project_id=?${oneApproval?' AND a.decision=?':''}
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
  ) work JOIN chapter_decision d ON d.id=work.pin AND d.action='approve'
  JOIN chapter_version v ON v.id=d.revision AND v.chapter=d.chapter
  WHERE v.project_id=? ORDER BY v.version DESC,d.rowid DESC,work.start,work.end,work.position DESC`;

const pageSize=12;
export const filters={all:'All chapters',changed:'Source changed',drafts:'Newer draft',ready:'Ready to adapt'};

function groupWork(items){
  const groups=new Map();
  let films=0,scenes=0;
  for(const item of items){
    const {decision,start,end,revision,sourceVersion}=item;
    const key=decision+'/'+start+'/'+end;
    if(!groups.has(key))groups.set(key,{revision,sourceVersion,decision,start,end,boards:[],takes:[]});
    const group=groups.get(key);
    const work={id:item.id,title:item.title,version:item.version};
    if(item.kind==='board'){films++;group.boards.push(work)}
    else{scenes++;group.takes.push(work)}
  }
  return {films,scenes,passages:[...groups.values()]};
}

export function workFromApproval(db,p,decision){
  return groupWork(db.prepare(links(true)).all(p,decision,p,decision,p));
}

function entry(row,items,index){
  const work=groupWork(items);
  for(const item of work.passages)item.active=row.source===item.revision&&row.decision===item.decision;
  const changed=work.passages.some(item=>!item.active),current=work.passages.some(item=>item.active);
  return {...row,number:index+1,...work,changed,
    drafts:!!row.source&&row.source!==row.id,ready:!!row.source&&!current};
}

export function mappedChapters(db,p){
  const work=Map.groupBy(db.prepare(links(false)).all(p,p,p),item=>item.chapter);
  return db.prepare(chapters).all(p).map((row,i)=>entry(row,work.get(row.chapter)??[],i));
}

export function chapterMap(db,p,query){
  const show=query.get('show')??'all',raw=query.get('page')??'1';
  if(!Object.hasOwn(filters,show)||!/^[1-9]\d{0,6}$/u.test(raw)||
    query.size!==Number(query.has('show'))+Number(query.has('page')))
    throw new StudioError('Choose a chapter map filter and page.');
  const rows=mappedChapters(db,p);

  const counts={all:rows.length};
  for(const key of ['changed','drafts','ready'])counts[key]=rows.filter(row=>row[key]).length;
  const page=Number(raw),pages=Math.max(1,Math.ceil(counts[show]/pageSize));
  if(page>pages)throw new StudioError('Choose a page in the current chapter map.');
  const visible=show==='all'?rows:rows.filter(row=>row[show]);
  return {page,pages,show,counts,rows:visible.slice((page-1)*pageSize,page*pageSize)};
}
