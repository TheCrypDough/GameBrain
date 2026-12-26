import {noteLimit} from '../live-canvas.mjs';
import {readSequence,locateNote,limit} from './sequence.mjs';

// Director owns these optional tables. Read one imported version on the
// private storyboard only. Never create, repair or infer a missing pairing.
const snapshot=`SELECT d.revision,d.sha256,d.native_version,d.source,d.version_token,d.review_token,
    s.source_project,s.source_sequence,s.board_token
  FROM director_bridge_snapshot d
  JOIN director_bridge_sequence s USING(board_id)
  JOIN director_bridge_project p USING(source_project)
  JOIN storyboard b ON b.id=d.board_id AND b.project_id=p.project_id
  WHERE b.project_id=? AND b.id=? AND d.native_version<=? AND length(CAST(d.source AS BLOB))<=?
  ORDER BY d.native_version DESC LIMIT 2`;
const reviews=`SELECT r.note,r.message,b.body
  FROM director_bridge_review r JOIN project_brief b ON b.id=r.brief_id
  WHERE b.project_id=? AND r.board_id=? AND r.revision=?
  ORDER BY r.rowid DESC LIMIT 26`;

function readReview({message,note,body},source,row){
  try{
    const result=JSON.parse(message);
    const {project,sequence,revision}=source.seq;
    const receipt={schema:'gamebrain.review/1',note,project,sequence,revision,sha256:source.sha256,
      storyboard:row.board_token,version:row.version_token,review:row.review_token};
    if(!result||Object.keys(result).length!==Object.keys(receipt).length+4||
      Object.entries(receipt).some(([k,value])=>!value||result[k]!==value))return [];
    const {text,placement,offset}=result;
    if(typeof text!=='string'||!text.trim()||text.length>noteLimit||!text.isWellFormed()||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/u.test(text))return [];
    const frame=locateNote(source,result);
    if(body!==`Director storyboard v${row.native_version} · source frame ${frame} (zero-based)\n${text}`)return [];
    return [{frame,placement,offset,body:text}];
  }catch{return []}
}

export function directorTiming(db,project,{id,version,shots}){
  try{
    if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='director_bridge_snapshot'").get())return;
    const [row,next]=db.prepare(snapshot).all(project,id,version,limit);
    if(!row||next?.native_version===row.native_version||!Number.isSafeInteger(row.native_version)||row.native_version<1)return;
    const source=readSequence(Buffer.from(row.source,'utf8'));
    if(source.sha256!==row.sha256||source.seq.revision!==row.revision||
      source.seq.project!==row.source_project||source.seq.sequence!==row.source_sequence)return;
    // Later local edits or pinned footage may change timing or order. Offer
    // the original page, never the notes on a different storyboard version.
    if(version!==row.native_version)return {original:row.native_version};
    if(shots.length!==source.shots.length)return;
    const lookup=db.prepare(`SELECT native_id FROM director_bridge_placement
      WHERE board_id=? AND placement=? AND shot=?`);
    const native=source.shots.map(s=>lookup.get(id,s.placement,s.shot)?.native_id);
    if(native.some((n,i)=>!n||n!==shots[i].id))return;
    const rows=db.prepare(reviews).all(project,id,row.revision);
    const notes=rows.slice(0,25).flatMap(r=>readReview(r,source,row));
    return {source,native,notes,more:rows.length>25};
  }catch{
    // A missing or incompatible host must never block a native storyboard.
    return;
  }
}
