import {StudioError} from '../studio-fields.mjs';

// This relation stays in the private Studio, outside storyboard content.
// A board always points to the production decision that created it.
export const screenplayShotsSchema=`
  CREATE TABLE IF NOT EXISTS screenplay_board (
    board TEXT PRIMARY KEY REFERENCES storyboard(id),
    decision TEXT NOT NULL REFERENCES screenplay_decision(id),
    revision TEXT NOT NULL,scene TEXT NOT NULL,
    start INTEGER NOT NULL CHECK(start>=0),
    end INTEGER NOT NULL CHECK(end>start AND end-start<=900),
    FOREIGN KEY(revision,scene) REFERENCES screenplay_scene(revision,key)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS script_boards ON screenplay_board(revision,scene);
  PRAGMA user_version=240;
`;

export const isScriptPath=value=>typeof value==='string'&&value.startsWith('script.');
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const conflict=()=>{throw new StudioError('Check the selected lines, production version and chapter approval.',409)};

export function readScriptSelection(db,p,path,history=false){
  if(!isScriptPath(path)||path.length>100)conflict();
  const parts=path.split('.'),[,decision,key,a,b]=parts;
  if(parts.length!==5||!uuid.test(decision)||!uuid.test(key)||!/^(0|[1-9]\d{0,4})$/u.test(a)||!/^[1-9]\d{0,4}$/u.test(b))conflict();
  const start=Number(a),end=Number(b);
  if(end<=start||end-start>900)conflict();
  const source=db.prepare(`SELECT v.id,v.version,s.heading,s.position,s.body,s.decision,s.start,s.end,
    ch.id AS chapter,
    d.id=(SELECT id FROM screenplay_decision WHERE thread=v.thread ORDER BY rowid DESC LIMIT 1) AND
    (s.decision IS NULL OR ch.id IS NOT NULL AND
      s.decision=(SELECT id FROM chapter_decision WHERE chapter=ch.chapter ORDER BY rowid DESC LIMIT 1)) AS current
    FROM screenplay_decision d JOIN screenplay_revision v ON v.id=d.revision AND v.thread=d.thread
    JOIN screenplay_scene s ON s.revision=d.revision
    LEFT JOIN chapter_decision c ON c.id=s.decision AND c.action='approve'
    LEFT JOIN chapter_version ch ON ch.id=c.revision AND ch.project_id=v.project
    WHERE v.project=? AND d.id=? AND d.action='use' AND s.key=?`).get(p,decision,key);
  if(!source||(!history&&!source.current)||end>source.body.length)conflict();
  const excerpt=source.body.slice(start,end);
  if(!excerpt.isWellFormed()||!excerpt.trim())conflict();
  const {version,heading,position,id:revision}=source;
  const chapter=source.chapter?{revision:source.chapter,pin:{decision:source.decision,start:source.start,end:source.end}}:null;
  return {path,decision,key,start,end,revision,version,heading,position,current:!!source.current,chapter,
    excerpt,brief:(heading+'\n'+excerpt).replaceAll('\t',' ').trim()};
}

export function scriptBoards(db,p,revision){
  return db.prepare(`SELECT r.board,r.scene,r.start,r.end,r.decision,json_extract(s.content,'$.title') AS title
    FROM screenplay_board r JOIN storyboard b ON r.board=b.id
    JOIN storyboard_version s ON r.board=s.storyboard_id AND s.version=1
    WHERE b.project_id=? AND r.revision=? ORDER BY r.rowid DESC`).all(p,revision);
}

export function shotPath(db,p,board){
  const row=db.prepare(`SELECT decision,scene,start,end FROM screenplay_board r JOIN storyboard b ON b.id=r.board
    WHERE b.project_id=? AND b.id=?`).get(p,board);
  return row&&['script',row.decision,row.scene,row.start,row.end].join('.');
}

export function shotSource(db,p,board){
  const path=shotPath(db,p,board);
  if(!path)return {};
  const {decision,revision,key,position,version,start,end,current}=readScriptSelection(db,p,path,true);
  return {script:{decision,revision,key,position,version,start,end,current}};
}

export function scriptHref(root,{revision,key,start,end}){
  return root+'/manuscript/screenplays?script='+revision+'#scene-'+key+'.'+start+'.'+end;
}
