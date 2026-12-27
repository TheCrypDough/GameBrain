import {StudioError} from '../studio-fields.mjs';
import {filmPlan,sequencePlan,verifiedFilm,millis} from './film.mjs';

export const routeFilmSchema=`
  CREATE TABLE IF NOT EXISTS beat_route_film (
    subject TEXT PRIMARY KEY, take TEXT NOT NULL REFERENCES beat_take(id),
    review TEXT NOT NULL REFERENCES beat_review(id),
    follow_review TEXT REFERENCES beat_review(id),
    version_id TEXT NOT NULL UNIQUE REFERENCES library_version(id),
    title TEXT NOT NULL, report TEXT NOT NULL CHECK(json_valid(report)),
    created TEXT NOT NULL, board TEXT UNIQUE REFERENCES storyboard(id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS route_films_for_take ON beat_route_film(take);
  PRAGMA user_version=166;
`;

const arms=['left','right'];
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const stale=()=>new StudioError('Check both scene approvals and preview this route again.',409);

// The form lists only reachable endings. A shared destination still
// represents two different films because the first decision is visible.
export function filmOptions({scenes,next},fields){
  const [opening]=scenes;
  return arms.flatMap(first=>{
    const follow=scenes[next[first]];
    return (follow?arms:['']).map(last=>({
      route:[first,last].filter(Boolean).join('-'),
      subject:follow?[fields.review,first,fields[first],last].join('.'):[fields.review,first].join('.'),
      label:opening[first]+(follow?' → '+follow[last]:''),
      original:opening.film===first&&(!follow||follow.film===last),
      frames:[opening,follow].filter(Boolean).reduce((sum,s)=>sum+s.handoff+s.reaction+s.payoff,0)
    }));
  });
}

function parseSubject(subject){
  if(typeof subject!=='string')throw stale();
  const values=subject.split('.');
  const [review,first,follow,second,last]=values;
  if(!uuid.test(review)||!arms.includes(first)||
    !(values.length===2||values.length===5&&uuid.test(follow)&&uuid.test(second)&&arms.includes(last)))throw stale();
  return {review,first,follow,second,last};
}

function selected(lab,p,id,subject,history=false){
  const {review,first,follow,second,last}=parseSubject(subject);
  let current=true;
  function read(key,proof,arm){
    if(!history)return {take:lab.approved(p,key,proof),arm,review:proof};
    const take=lab.open(p,key);
    if(!take.reviews.some(r=>r.id===proof&&r.decision==='approve'))throw stale();
    if(take.latest!==key||take.status!=='approved'||take.checks.blocks.length||take.reviews[0].id!==proof){
      current=false;
    }
    return {take,arm,review:proof};
  }
  const parts=[read(id,review,first)];
  if(follow){
    const entry=read(follow,second,last);
    if(entry.take.story===parts[0].take.story)throw stale();
    parts.push(entry);
  }
  return {current,parts};
}

// Keep the per-scene clocks intact for cameras, cues and actions. Convert
// the cumulative frame numbers to milliseconds only at an editor boundary.
function assemble({current,parts}){
  const segments=[],actions=[],sources=[];
  let frames=0;
  for(const {take,arm} of parts){
    const segment=filmPlan({...take.scene,film:arm},take.location);
    segments.push(segment);
    actions.push(take.scene[arm]);
    sources.push({id:take.id,title:take.scene.title,version:take.version,frame:frames,action:take.scene[arm]});
    frames+=segment.frames;
  }
  const title=parts[0].take.scene.title+' · '+parts.map(row=>row.arm==='left'?'A':'B').join(' → ');
  const plan=sequencePlan(segments);
  return {current,plan,title,actions,sources,canPlace:plan.shots.every(s=>millis(s.end)-millis(s.start)>=100)};
}

// A recording keeps its filmed cuts even after the author makes a new
// take. Read the original approvals and recheck the saved film stamp.
export function routeFrames(db,p,version){
  const saved=db.prepare(`SELECT f.*,v.size FROM beat_route_film f
    JOIN library_version v ON v.id=f.version_id JOIN beat_take t ON t.id=f.take
    WHERE t.project_id=? AND f.version_id=?`).get(p,version);
  if(!saved)return null;
  const {review,first,follow,second,last}=parseSubject(saved.subject);
  if(review!==saved.review||(second??null)!==saved.follow_review)return null;
  const source=db.prepare(`SELECT t.id,t.content,l.stage FROM beat_review r
    JOIN beat_take t ON t.id=r.take LEFT JOIN beat_location l ON l.take=t.id
    WHERE t.project_id=? AND t.id=? AND r.id=? AND r.decision='approve'`);
  const parts=[];
  for(const [id,proof,arm] of [[saved.take,review,first],[follow,second,last]]){
    if(!id)continue;
    const row=source.get(p,id,proof);
    if(!row)return null;
    parts.push({arm,take:{id,scene:JSON.parse(row.content),location:row.stage&&{set:JSON.parse(row.stage)}}});
  }
  const {plan}=assemble({parts});
  return verifiedFilm(plan,saved.size,JSON.parse(saved.report))?plan.shots.map(s=>s.start):null;
}

function boardShots({plan,actions}){
  return plan.shots.map(({start,end,line,clue},i)=>{
    const n=Math.floor(i/4);
    return {title:(n+1)+' · '+['Opening','Clue',actions[n],'What follows'][i%4],picture:line,
      notes:'F'+start+'–'+(end-1)+' · 24 fps'+(clue?' · '+clue:'')};
  });
}

export function createRouteFilms(db,write,lab,library,boards){
  const byVersion=db.prepare(`SELECT f.subject,f.title,f.report,f.created,f.board,
    v.id AS versionId,v.asset_id AS assetId,v.sha256,v.size,pin.project_id IS NOT NULL AS pinned
    FROM beat_route_film f JOIN library_version v ON f.version_id=v.id
    JOIN beat_take t ON t.id=f.take AND t.project_id=?
    LEFT JOIN project_library_version pin ON pin.version_id=v.id AND pin.project_id=?
    WHERE f.take=? AND v.id=?`);
  const lookup=db.prepare('SELECT version_id AS id FROM beat_route_film WHERE take=? AND subject=?');
  const history=db.prepare(`SELECT f.version_id AS id,f.title,f.created FROM beat_route_film f
    JOIN beat_take t ON f.take=t.id WHERE t.project_id=? AND t.id=? ORDER BY f.rowid DESC`);
  function prepare(p,id,subject){
    const item=selected(lab,p,id,subject);
    return {...assemble(item),prior:lookup.get(id,subject)?.id};
  }
  function selectedTakes(p,id,subject){
    // Make a private cut of just these actions. Never change the author's
    // film choice or load a set from an unchosen destination.
    return selected(lab,p,id,subject).parts.map(({take,arm})=>
      ({...take,scene:{...take.scene,film:arm}}));
  }
  function open(p,id,version){
    const saved=byVersion.get(p,p,id,version);
    if(!saved)throw new StudioError('Choose a film for this scene.',404);
    const cut=assemble(selected(lab,p,id,saved.subject,true));
    const report=JSON.parse(saved.report);
    if(!verifiedFilm(cut.plan,saved.size,report))throw stale();
    return {...cut,...saved,report,pinned:!!saved.pinned};
  }
  function save(p,id,subject,snapshot,report){
    return write(()=>{
      const item=selected(lab,p,id,subject);
      const {title,plan}=assemble(item);
      const prior=lookup.get(id,subject);
      if(prior)throw stale();
      if(!verifiedFilm(plan,snapshot.size,report))throw stale();
      const [opening,second]=item.parts;
      const pin=library.saveStoryFilm(p,title,opening.take.version,snapshot);
      db.prepare('INSERT INTO beat_route_film VALUES(?,?,?,?,?,?,?,?,NULL)')
        .run(subject,id,opening.review,second?.review??null,pin.versionId,title,JSON.stringify(report),new Date().toISOString());
      return pin;
    });
  }
  function place(p,id,version){
    return write(()=>{
      const cut=open(p,id,version);
      if(!cut.current||!cut.pinned)throw stale();
      if(cut.board)return cut.board;
      if(!cut.canPlace)throw new StudioError('Use the recording editor for a shot shorter than 0.1 seconds.',409);
      const trims=cut.plan.shots.map(s=>({start:millis(s.start),end:millis(s.end)}));
      const board=boards.fromStoryRoute(p,{title:cut.title,format:'landscape',intent:cut.actions.join(' → ')},
        boardShots(cut),version,trims);
      db.prepare('UPDATE beat_route_film SET board=? WHERE version_id=?').run(board,version);
      return board;
    });
  }
  return {prepare,save,place,open,selectedTakes,list:(p,id)=>history.all(p,id),check:(p,id,subject)=>{selected(lab,p,id,subject)}};
}
