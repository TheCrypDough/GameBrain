// Follow explicit provenance only. A continued story advances with its own
// drafts. A playable edition must always point to the exact approved take.
export function followChoices(db,p,revision,digest){
  const selected=db.prepare('SELECT story,version FROM beat_take WHERE id=? AND project_id=?').get(revision,p);
  if(!selected)return [];
  const links=[];
  const origins=new Map();
  const approved=db.prepare(`SELECT t.id,t.version,r.id AS review
    FROM beat_take t JOIN beat_review r ON t.id=r.take
    WHERE t.project_id=? AND t.story=? AND t.version<=? AND r.decision='approve'
    ORDER BY t.version DESC,r.rowid DESC`).all(p,selected.story,selected.version);
  if(!approved.length)return [];
  const continuations=db.prepare(`SELECT c.arm,t.id FROM beat_continuation c
    JOIN beat_take t ON c.story=t.story
    WHERE t.project_id=? AND c.review=? AND t.version=(
      SELECT max(version) FROM beat_take WHERE story=c.story AND project_id=?)
    ORDER BY t.rowid DESC`);
  for(const origin of approved){
    origins.set(digest(origin.id+'.'+origin.review),origin);
    for(const {arm,id} of continuations.all(p,origin.review,p))
      links.push({arm,origin,id});
  }
  const saved=db.prepare(`SELECT r.id,r.label,json_extract(w.build,'$.storyPaths') AS paths
    FROM revision r JOIN revision_web_build w ON r.id=w.revision_id
    WHERE r.project_id=? AND json_type(w.build,'$.storyPaths')='object'
    ORDER BY r.rowid DESC`);
  const pins=new Map();
  for(const row of saved.iterate(p)){
    const path=JSON.parse(row.paths),origin=origins.get(path.opening);
    if(!origin)continue;
    for(const arm of ['left','right']){
      if(!path[arm])continue;
      pins.set(path[arm],null);
      links.push({arm,origin,pin:path[arm],edition:{id:row.id,label:row.label}});
    }
  }
  if(pins.size){
    const reviews=db.prepare(`SELECT t.id,r.id AS review FROM beat_take t
      JOIN beat_review r ON r.take=t.id WHERE t.project_id=? AND r.decision='approve'`);
    for(const {id,review} of reviews.iterate(p)){
      const key=digest(id+'.'+review);
      if(pins.has(key))pins.set(key,id);
    }
  }
  const source=db.prepare('SELECT id,version,content FROM beat_take WHERE id=? AND project_id=?');
  const seen=new Map();
  function take(id){
    if(!seen.has(id)){
      const row=source.get(id,p);
      if(!row)return null;
      seen.set(id,{id,version:row.version,scene:JSON.parse(row.content)});
    }
    return seen.get(id);
  }
  return links.flatMap(({arm,origin,id,pin,edition})=>{
    const target=take(id??pins.get(pin));
    if(!target)return [];
    const earlier=take(origin.id).scene,s=target.scene;
    return [{arm,from:origin.id,version:origin.version,action:earlier[arm],result:earlier[arm+'Value'],
      payoff:earlier[arm+'Later'],edition,to:target.id,title:s.title,nextVersion:target.version,
      opening:s.opening,clue:s.clue,reminder:s.reminder}];
  });
}
