import {StudioError,required} from '../studio-fields.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {joinQuestions,matchTiming} from './exercise.mjs';
import {trimmed,limits} from './timing.mjs';
import {aims,describePick} from './menu.mjs';

export const editRehearsalSchema=`
  CREATE TABLE IF NOT EXISTS cut_rehearsal (
    id TEXT PRIMARY KEY, source TEXT NOT NULL REFERENCES content_cut(id),
    number INTEGER NOT NULL, stamp TEXT NOT NULL,
    settings TEXT NOT NULL CHECK(json_valid(settings)), snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),
    UNIQUE(source,number)
  ) STRICT;
  PRAGMA user_version=247;
`;

const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(s);
function ensure(ok,message='Check the rehearsal and choose a pair of clips.',status=400){
  if(!ok)throw new StudioError(message,status);
}
const match=`FROM cut_rehearsal m JOIN content_cut c ON c.id=m.source WHERE c.project_id=? AND m.id=?`;

export function priorTimings(db,p,id){
  return db.prepare(`SELECT m.id,m.number,m.settings->>'$.index' AS position,m.settings->>'$.aim' AS aim
    FROM cut_rehearsal m JOIN content_cut c ON c.id=m.source WHERE c.project_id=? AND m.source=? ORDER BY m.number DESC`).all(p,id);
}

function saved(db,p,id){
  const row=uuid(id)&&db.prepare('SELECT m.* '+match).get(p,id);
  ensure(row,'Choose a rehearsal for this cut.',404);
  return {id,number:row.number,stamp:row.stamp,source:row.source,...JSON.parse(row.settings),...JSON.parse(row.snapshot)};
}

export function prepare(db,write,read,p,source,input){
  ensure(input&&typeof input==='object'&&Object.keys(input).sort().join(' ')==='aim copyTracks index lock note rate request stamp title trims');
  const {request,stamp,rate,trims,copyTracks,index,lock,note,aim}=input;
  ensure(uuid(request)&&typeof stamp==='string'&&[24,30].includes(rate)&&Number.isSafeInteger(index)&&
    typeof copyTracks==='boolean'&&Array.isArray(lock)&&lock.length===2&&lock.every(v=>typeof v==='boolean')&&
    typeof aim==='string'&&Object.hasOwn(aims,aim)&&typeof note==='string'&&note.length<=380);
  const title=required(input.title,'Rehearsal title',100);
  ensure([title,note].every(x=>x.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(x)),'Use one line for the title and one for the observation.');
  const settings=JSON.stringify({trims,rate,copyTracks,title,index,lock,aim,note:note.trim()});
  return write(()=>{
    const prior=db.prepare('SELECT source,stamp,settings FROM cut_rehearsal WHERE id=?').get(request);
    if(prior){
      ensure(db.prepare('SELECT 1 '+match).get(p,request)&&prior.source===source&&prior.stamp===stamp&&prior.settings===settings,
        'Open the editor again for a different rehearsal.',409);
      return request;
    }
    const live=read(p,source);
    ensure(live.stamp===stamp&&live.rate===rate,'The timeline changed. Check the source cut before saving this rehearsal.',409);
    const clips=live.data.clips,plan=trimmed(clips,trims,rate);
    ensure(plan&&index>=0&&index<trims.length);
    const room=limits(clips,trims,rate,index);
    const pair=trims[index],shots=plan.shots.slice(index,index+2);
    const lengths=shots.map((s,i)=>s.until-s.first+pair[i]);
    const snapshot=JSON.stringify({pair,room,lengths,first:shots[1].first,
      locations:clips.map(({id,version_id,start_ms,end_ms})=>({id,version_id,start_ms,end_ms}))});
    const {n}=db.prepare('SELECT coalesce(max(number),0)+1 AS n FROM cut_rehearsal WHERE source=?').get(source);
    db.prepare('INSERT INTO cut_rehearsal VALUES (?,?,?,?,?,?)').run(request,source,n,stamp,settings,snapshot);
    return request;
  });
}

export function rehearsalPath(id,post){
  const q=new URLSearchParams({rehearsal:id});
  if(post)q.set('discussion',post);
  return '?'+q+'#editorial-team';
}

export function joinReturn(subject,token){
  const [kind,cut,id,...extra]=subject.split('.');
  ensure(kind==='join'&&uuid(cut)&&uuid(id)&&!extra.length);
  return '/content/cuts/'+cut+'/joins'+rehearsalPath(id,token);
}

function timing({room,pair,lock,rate}){
  return {room,pair,lock,rate};
}

export function editorialDiscussion(db,p,cut,id,token){
  const item=saved(db,p,id);
  ensure(item.source===cut,'Open the rehearsal on its original cut.',404);
  const subject=['join',cut,id].join('.');
  const post=discussionFor(db,p,subject,item.number,token);
  if(post)for(const row of post.replies){
    const pick=matchTiming(item,row);
    if(pick)row.pick=pick;
  }
  return {item,subject,post};
}

export const joinReview={
  label:'Edit rehearsal',
  reference(db,p,id){
    const row=db.prepare('SELECT m.number AS version,m.source '+match).get(p,id.key);
    ensure(row&&row.source===id.cut,'Choose the original cut and rehearsal.',404);
    return {version:row.version};
  },
  view(store,p,id){
    const {item,subject}=store.content.joins.discussion(p,id.cut,id.key,null);
    const {index,aim,number,rate,lock,lengths,pair,note}=item;
    const title='Clips '+(index+1)+' → '+(index+2)+' · Rehearsal '+number;
    const assembly=[aims[aim]+'. At '+rate+' fps the two shots have '+lengths[0]+' and '+lengths[1]+' frames before these trims.',
      'Current choice · '+describePick({end:pair[0],start:pair[1]})+'.'+(lock[0]?' Keep the outgoing trim.':'')+(lock[1]?' Keep the incoming trim.':'')];
    const intro=[...assembly,'No film or audio is attached. Pick a timing experiment and a screening check.'];
    const basic=reviewQuestions(intro,joinQuestions(aim));
    basic.parts.join=timing(item);
    const words=note&&reviewQuestions([...intro,'Creator observation · '+note],basic.parts.asks);
    if(words)words.parts.join=timing(item);
    return {title,version:number,assembly,...basic,link:joinReturn(subject),reopen:'Compare timings',
      ...(words&&{direction:words.question,selectedParts:words.parts,selectionLabel:'Include my observation'}),
      disclosure:'The crew receives timing, locks and purpose. No pictures, audio, titles or filenames are included.'+
        (note?' You can include your observation after checking it.':'')};
  }
};
