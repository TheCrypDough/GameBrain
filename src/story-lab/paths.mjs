import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {publicScene} from './scene.mjs';
import {discussionFor} from './scene-discussion.mjs';
import {readTransition} from './transition.mjs';
import {followChoices} from './follow-choices.mjs';

const pin=/^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/u;
const digest=key=>createHash('sha256').update(JSON.stringify(key)).digest('hex');
export const storyPathApproval=(take,review)=>digest(take+'.'+review);
const proof=take=>take.id+'.'+take.reviews[0].id;
const title=take=>take.scene.title+' · Take '+take.version;
const publicTake=take=>publicScene(take.scene,take.location);
const current=take=>take.id===take.latest&&take.status==='approved'&&!take.checks.blocks.length;
const stale=()=>new StudioError('Choose the current approved version of each scene and try again.',409);

// Match the approvals, not just the text. The audience file contains no
// source identifiers, notes, previous versions or other unselected scenes.
export function createStoryPaths(db,write,lab,insertRevision){
  const history=db.prepare(`SELECT r.id,r.label,json_extract(w.build,'$.storyPaths') AS paths
    FROM revision r JOIN revision_web_build w ON r.id=w.revision_id
    WHERE r.project_id=? AND json_extract(w.build,'$.storyPaths.opening')=?
    ORDER BY r.rowid DESC`);
  const lookup=db.prepare(`SELECT r.id FROM revision r JOIN revision_web_build w ON r.id=w.revision_id
    WHERE r.project_id=? AND json_extract(w.build,'$.storyPaths.key')=?`);
  const labelTaken=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
  const written=db.prepare(`SELECT t.id,t.version,c.arm,json_extract(t.content,'$.title') AS title
    FROM beat_continuation c JOIN beat_take t ON t.story=c.story
    WHERE c.review=? AND t.project_id=? AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
    ORDER BY t.created DESC,t.rowid DESC`);
  const candidates=db.prepare(`SELECT t.id FROM beat_take t
    WHERE t.project_id=? AND t.story<>?
      AND t.version=(SELECT max(version) FROM beat_take WHERE story=t.story)
      AND 'approve'=(SELECT decision FROM beat_review WHERE take=t.id ORDER BY rowid DESC LIMIT 1)
    ORDER BY t.created DESC,t.rowid DESC`);

  function options(p,id){
    const first=lab.open(p,id);
    if(!current(first))throw stale();
    const choices=[];
    for(const row of candidates.all(p,first.story)){
      // Still check the referenced manuscript and story bible before offering it.
      const take=lab.open(p,row.id);
      if(current(take))choices.push({proof:proof(take),title:title(take),line:take.scene.opening});
    }
    const byDigest=new Map(choices.map(item=>[digest(item.proof),item.proof]));
    const builds=history.all(p,digest(proof(first))).map(({paths,...previous})=>{
      const {left,right}=JSON.parse(paths);
      const match=hash=>!hash?'':byDigest.get(hash);
      return {...previous,left:match(left),right:match(right)};
    });
    const offered=new Set(choices.map(item=>item.proof.split('.')[0]));
    const continuations=written.all(first.reviews[0].id,p).map(row=>({...row,approved:offered.has(row.id)}));
    return {first,choices,builds,continuations};
  }

  function resolve(p,id,{review,left,right}){
    const first=lab.approved(p,id,review);
    const paths={opening:storyPathApproval(first.id,first.reviews[0].id),left:null,right:null};
    const takes=[first];
    const scenes=[publicTake(first)],next={left:null,right:null};
    const added=new Map();
    for(const [side,value] of Object.entries({left,right})){
      if(value==='')continue;
      const found=pin.exec(value);
      if(!found)throw stale();
      const take=lab.approved(p,found[1],found[2]);
      if(take.story===first.story)throw new StudioError('Choose another scene for what happens next.',409);
      paths[side]=digest(value);
      if(!added.has(value)){
        added.set(value,scenes.length);
        takes.push(take);
        scenes.push(publicTake(take));
      }
      next[side]=added.get(value);
    }
    const key=digest(paths);
    const movieKey=digest(['linked-movie',key]);
    const draft={paths:{...paths,key},data:{scenes,next},prior:lookup.get(p,key)?.id,
      movieKey,movie:lookup.get(p,movieKey)?.id};
    // The ordinary game, engine kits and movies must never receive the
    // passage. Bind separate consent to this exact selection and route.
    if(first.passage){
      const {decision,start,end,text}=first.passage;
      const token=digest(['reading-v1',key,decision,start,end,text]);
      draft.reading={token,prior:lookup.get(p,token)?.id};
    }
    return {takes,draft};
  }
  const plan=(p,id,fields)=>resolve(p,id,fields).draft;
  function withPassage(p,id,fields,token){
    const {takes:[first],draft}=resolve(p,id,fields);
    if(!draft.reading||draft.reading.token!==token)
      throw new StudioError('Review the original passage and all the selected scenes again.',409);
    return {paths:{...draft.paths,key:token,format:'reading-v1'},data:{...draft.data,passage:first.passage.text},prior:draft.reading.prior};
  }
  function linkedSources(p,id,fields){
    const {takes,draft}=resolve(p,id,fields);
    if(takes.length<2)throw new StudioError('Choose a following scene first.');
    return {takes,next:draft.data.next};
  }
  function saveMovie(p,id,fields,build){
    return write(()=>{
      const {paths,data,movieKey,movie}=plan(p,id,fields);
      if(movie)throw new StudioError('Open the playable movie already made from these scenes.',409);
      if(data.scenes.length<2||build.playableFilm?.scenes!==3+2*(data.scenes.length-1))
        throw new StudioError('Check every clip in the linked movie.',409);
      const name='Playable movie · '+data.scenes[0].title.slice(0,44).toWellFormed();
      let label=name,index=1;
      while(labelTaken.get(p,label))label=name+' ('+(++index)+')';
      const notes='Story lab · Play both decisions. Try Skip, unlimited time and the route when you wait.';
      return insertRevision(p,{label,notes,destination:'browser'},null,null,
        {...build,playableFilm:{...build.playableFilm,sourceRenders:[]},storyPaths:{...paths,key:movieKey}});
    });
  }

  function save(p,id,fields,build,passage){
    return write(()=>{
      const {paths,data,prior}=passage===undefined?plan(p,id,fields):withPassage(p,id,fields,passage);
      if(prior)throw new StudioError('Open the browser version already made from these scenes.',409);
      const name=(data.passage?'Read, watch and play · ':'Story · ')+data.scenes[0].title.slice(0,46).toWellFormed();
      let label=name,index=1;
      while(labelTaken.get(p,label))label=name+' ('+(++index)+')';
      const notes=data.passage?'Includes the selected passage. Read it, watch the film and try changing the outcome.':
        data.scenes.length===1?'Watch the film and compare both choices.':
        'Follow the film path. Try each first action and check what changes in the next scene.';
      return insertRevision(p,{label,notes,destination:'browser'},null,null,{...build,storyPaths:paths});
    });
  }
  function transition(p,link,token){
    const pair=readTransition(lab,p,link,{history:true});
    const discussion=discussionFor(db,p,link.subject,pair.first.version,token);
    return {...pair,discussion};
  }
  function tryOpening(p,link,{id,opening}){
    const {last}=readTransition(lab,p,link);
    if(opening.trim().replaceAll('\r\n','\n')===last.scene.opening)
      throw new StudioError('Try a different opening before saving a proposal.');
    const fact=last.source?{id:last.source.id,version:last.source.version}:null;
    // Inherit the second take’s exact set and chapter pin. Recheck the
    // decision in scene one inside the same transaction as the new take.
    return lab.save(p,{id,parent:last.id,scene:{...last.scene,opening},fact},undefined,
      ()=>readTransition(lab,p,link));
  }
  // Recover only the three selected approvals in this project. Resolve once
  // when opening the desk, then recheck those specific takes on each use.
  function readingSelection(p,paths){
    const {opening,left,right}=paths;
    const needed=new Set([opening,left,right].filter(Boolean)),pins=new Map();
    const reviews=db.prepare(`SELECT t.id AS take,r.id AS review FROM beat_take t JOIN beat_review r ON r.take=t.id
      WHERE t.project_id=? AND r.decision='approve' ORDER BY t.created DESC,t.rowid DESC`);
    for(const row of reviews.iterate(p)){
      const ref=row.take+'.'+row.review,hash=digest(ref);
      if(needed.delete(hash))pins.set(hash,ref);
      if(!needed.size)break;
    }
    if(needed.size||!pins.has(opening))throw stale();
    const [id,review]=pins.get(opening).split('.');
    const fields={review,left:pins.get(left)??'',right:pins.get(right)??''};
    return {id,fields};
  }
  return {options,plan,withPassage,readingSelection,save,linkedSources,saveMovie,transition,tryOpening,
    laterScenes:(p,id)=>followChoices(db,p,id,digest)};
}
