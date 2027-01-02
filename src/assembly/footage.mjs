import {codeFor} from '../register/store.mjs';
import {decisions} from '../register/takes.mjs';

// These are the receipt fields written by print-intake. They suggest a
// position for playback only. An edit or a review rechecks the actual pin.
const references=new Map([
  ['GameBrain · Printed artwork',['printed','Browser print · Reference f']],
  ['GameBrain · Titles and captions',['captioned','Captioned preview · First hold f']],
  ['GameBrain · Replay upload',['replay','Replay · Reference f']],
  ['GameBrain · First pass upload',['first-pass','First pass · Reference f']]
]);
function markOf(file){
  const receipt=references.get(file.tool);
  if(!receipt)return;
  const ext=file.preview==='video/webm'?'webm':'mp4';
  if(file.filename!==receipt[0]+'.'+ext||!file.credit.startsWith(receipt[1]))return;
  const timing=/^([1-9]\d{0,3}) frames · (24|25|30|48|50|60) fps · (?:silent|sound)$/u.exec(file.label);
  const mark=/^(0|[1-9]\d{0,3}) · (MP4|WEBM) ([a-f0-9]{64})$/u.exec(file.credit.slice(receipt[1].length));
  if(!timing||!mark||mark[2]!==ext.toUpperCase()||mark[3]!==file.sha256)return;
  const frame=Number(mark[1]),frames=Number(timing[1]),fps=Number(timing[2]);
  if(frame<frames&&frames<=30*fps)return {frame,frames,fps};
}

// Join by exact pinned version inside a single project. Two Library
// versions may have matching bytes and still have different histories.
// Keep the page independent of file reads, prompts, credits and notes.
export function projectVideos(db,p){
  const files=new Map();
  for(const row of db.prepare(`SELECT v.id,v.asset_id AS asset,v.filename,v.preview,a.title,
    v.label,v.tool,v.credit,v.sha256,v.size,p.created_at AS pinned FROM project_library_version p
    JOIN library_version v ON v.id=p.version_id JOIN library_asset a ON a.id=v.asset_id
    WHERE p.project_id=? AND v.preview IN ('video/mp4','video/webm')
    ORDER BY p.created_at DESC,p.rowid DESC`).iterate(p)){
    const {id,asset,filename,title,label,tool,size,pinned}=row;
    files.set(id,{id,asset,filename,title,label,tool,size,pinned:pinned.slice(0,10),mark:markOf(row),
      cuts:[],takes:[],variants:[]});
  }
  if(!files.size)return [];
  for(const {file,...shot} of db.prepare(`SELECT x.version_id AS file,c.id,c.title,x.position,
    x.start_ms AS start,x.end_ms AS end FROM content_cut c JOIN content_clip x ON x.cut_id=c.id
    WHERE c.project_id=? ORDER BY c.rowid DESC,x.position`).iterate(p))files.get(file)?.cuts.push(shot);
  for(const {file,code,ordinal,decision,...take} of db.prepare(`SELECT t.file,t.id,t.board,t.version,t.shot,t.code,t.ordinal,
    t.start_ms AS start,t.end_ms AS end,
    json_extract(b.content,'$.title') AS sequence,
    (SELECT json_extract(value,'$.title') FROM json_each(b.content,'$.shots') WHERE json_extract(value,'$.id')=t.shot) AS shotTitle,
    r.decision,r.id AS review,r.revision,t.stage
    FROM shot_take t JOIN storyboard_version b ON b.storyboard_id=t.board AND b.version=t.version
    LEFT JOIN shot_take_review r ON r.id=(SELECT id FROM shot_take_review WHERE take_id=t.id ORDER BY revision DESC LIMIT 1)
    WHERE t.project_id=? ORDER BY t.rowid DESC`).iterate(p)){
    files.get(file)?.takes.push({...take,slate:code+'-T'+String(ordinal).padStart(2,'0'),
      decision:decision??'new',status:decisions[decision]??'Unreviewed'});
  }
  for(const row of db.prepare(`SELECT id,file,role,number,variant,revision,name FROM asset_register
    WHERE project_id=? AND file IS NOT NULL ORDER BY rowid DESC`).iterate(p)){
    files.get(row.file)?.variants.push({id:row.id,name:row.name,code:codeFor(row)+' v'+row.revision});
  }
  for(const {movie,id,version} of db.prepare(`SELECT movie,id,version FROM frame_note_pass
    WHERE project_id=? ORDER BY movie,version DESC`).iterate(p)){
    const item=files.get(movie);
    if(item&&!item.review)item.review={id,version};
  }
  return [...files.values()];
}
