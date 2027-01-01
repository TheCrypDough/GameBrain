import {StudioError} from './studio-fields.mjs';
import {positivePitch} from './workspace/screen.mjs';

export function standaloneBrief(db,projectId){
  return db.prepare(`SELECT id, body FROM project_brief b WHERE project_id = ?
    AND NOT EXISTS (SELECT 1 FROM canvas_note n WHERE n.brief_id = b.id)
    ORDER BY created_at DESC, rowid DESC LIMIT 1`).get(projectId);
}

const medium=text=>{
  const words=positivePitch(text);
  const film=/\b(?:films?|movies?|cinematics?|commercials?|shorts?|trailers?|videos?)\b/iu.test(words);
  const game=/\b(?:games?|platformer\w*|side[- ]?scroller\w*|shooters?|rpgs?|household sim\w*|stealth levels?|voxel islands?)\b/iu.test(words);
  const book=/\b(?:books?|novels?|manuscripts?)\b/iu.test(words);
  if(Number(film)+Number(game)+Number(book)>1)return 'mixed';
  return film?'film':game?'game':book?'book':null;
};

// Only preselect a passage when the pitch clearly switches medium.
// Leave ambiguous or interleaved directions together for the creator.
function suggest(body,type){
  const chunks=[];
  for(const match of body.matchAll(/(?:[;\n]+|(?<=[.?!])\s+|,\s*|\s+(?:and|plus|also|then)\s+)(?:and\s+|then\s+|also\s+)?/giu)){
    chunks.push([match.index,match.index+match[0].length]);
  }
  chunks.push([body.length,body.length]);
  let start=0,previous=0;
  const pieces=[];
  for(const [end,next] of chunks){
    const kind=medium(body.slice(start,end));
    if(kind==='mixed')return;
    if(kind&&kind!==pieces.at(-1)?.kind){
      if(pieces.length)pieces.at(-1).end=previous;
      pieces.push({kind,start:pieces.length?start:0,end:body.length});
    }
    start=next;
    previous=end;
  }
  const focus=pieces.filter(row=>row.kind===type);
  if(pieces.length>1&&focus.length===1)return focus[0];
}

const broken=()=>new StudioError('The brief changed. Open the latest one on Canvas.',409);
const splitsPair=(text,at)=>at>0&&text.codePointAt(at-1)>0xffff;

// Match textarea offsets, including a pasted Windows line ending. Only
// indices are present in the links to editors. No prose or chat history.
export function rehearsalSource(store,p,token,type){
  const match=/^([0-9a-f-]{36})(?:\.(0|[1-9]\d{0,6})\.([1-9]\d{0,6}))?$/u.exec(token);
  const brief=store.latestStandaloneBrief(p);
  if(!brief||brief.id!==match?.[1])throw broken();
  const body=brief.body.replace(/\r\n?/gu,'\n');
  const part=!match[2]&&type?suggest(body,type):null;
  const start=match[2]?Number(match[2]):part?.start??0;
  const end=match[2]?Number(match[3]):part?.end??body.length;
  if(start>=end||end>body.length||splitsPair(body,start)||splitsPair(body,end))throw broken();
  const text=body.slice(start,end);
  if(!text.trim())throw broken();
  return {text,range:{start,end}};
}

export const canvasBrief=(store,p,token)=>rehearsalSource(store,p,token).text;
