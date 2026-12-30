import {questLines} from './story.mjs';
import {names} from './track.mjs';

// The approval as well as the take must match. A later review or another
// occurrence of the same sentence must not inherit a game's source link.
const uses=`SELECT t.id AS take,t.version AS scene,r.id AS review,t.content,
    q.id,q.version,q.settings,b.revision_id AS build,
    NOT EXISTS(SELECT 1 FROM level_take next WHERE next.series=q.series AND next.version>q.version) AS latest
  FROM level_take q
  JOIN beat_take t ON t.project_id=q.project_id AND t.id=q.settings->>'$.scenePin.take'
  JOIN beat_review r ON r.take=t.id AND r.id=q.settings->>'$.scenePin.review' AND r.decision='approve'
  LEFT JOIN level_build b ON b.take=q.id
  WHERE q.project_id=? AND q.genre='quest' AND t.id IN (SELECT value FROM json_each(?))
  ORDER BY latest DESC,q.rowid DESC`;

export function questUses(db,p,ids){
  const groups=new Map();
  if(!ids.length)return groups;
  const sources=new Map();
  for(const {settings,content,latest,...row} of db.prepare(uses).iterate(p,JSON.stringify(ids))){
    if(!sources.has(row.take))sources.set(row.take,questLines(JSON.parse(content)));
    const scene=sources.get(row.take),quest=JSON.parse(settings);
    const changes=Object.keys(scene).filter(key=>key!=='interlude'&&quest[key]!==scene[key])
      .map(key=>({name:names[key][0],before:scene[key],after:quest[key]}));
    if(!groups.has(row.take))groups.set(row.take,[]);
    groups.get(row.take).push({...row,title:quest.title,latest:!!latest,changes});
  }
  return groups;
}

// On a newer take, also point back to active games still using a prior
// take from the same story and exact approved passage. For historical
// takes, report only what actually used that version.
export function gamesForScene(db,p,take){
  const ids=take.latest!==take.id?[take.id]:db.prepare(`SELECT t.id FROM beat_take t
    LEFT JOIN beat_passage a ON a.take=t.id LEFT JOIN beat_passage b ON b.take=?
    WHERE t.project_id=? AND t.story=? AND a.decision IS b.decision AND a.start IS b.start AND a.end IS b.end
    ORDER BY t.version DESC`).all(take.id,p,take.story).map(t=>t.id);
  const games=questUses(db,p,ids);
  return ids.flatMap(id=>(games.get(id)??[]).filter(g=>g.latest||id===take.id));
}
