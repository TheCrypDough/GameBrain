import {StudioError} from '../studio-fields.mjs';
import {verify} from './checks.mjs';
import {editions} from './play.mjs';

export const ruleGameSchema=`
  CREATE TABLE IF NOT EXISTS rule_game(
    workflow TEXT PRIMARY KEY REFERENCES rule_trial(workflow),
    revision TEXT UNIQUE NOT NULL REFERENCES revision(id)
  ) STRICT;
  PRAGMA user_version=220;
`;

// Keep the public shape closed, even if the private trial grows new fields.
const shared={
  puzzle:['initial','target','wiring'],
  tactics:['width','height','start','route','other','warning','blocked','budget'],
  survival:['stock','costs','price','stop'],
  squad:['units','lanes','recall','crossed','delay'],
  runmap:['rooms','seed','reward','keeps'],
  racing:['gates']
};
export function playableTrial({key,saved}){
  if(!saved||!Object.hasOwn(shared,key))throw new StudioError('Keep the rules on a saved assignment first.',409);
  const checked=verify(key,saved.settings);
  if(!checked.ok)throw new StudioError('Choose a playable set of rules.',409);
  const settings=Object.fromEntries(shared[key].map(k=>[k,checked.settings[k]]));
  return {key,settings};
}

export function ruleGames(db,write,project,inspect,insertRevision){
  const revision=db.prepare('SELECT revision FROM rule_game WHERE workflow=?');
  function open(p,id){
    const info=inspect(p,id);
    const game=playableTrial(info);
    return {id,version:info.version,game,revision:revision.get(id)?.revision??null};
  }
  function build(p,id,label,files){
    return write(()=>{
      if(project(p).media!=='game')throw new StudioError('Build a playable revision in a game project.',409);
      const saved=open(p,id);
      if(saved.revision)throw new StudioError('Open the existing revision from this game.',409);
      const notes='Rule lab · '+editions[saved.game.key][2]+' · Play with a pointer or keyboard.';
      const result=insertRevision(p,{label,destination:'browser',notes},null,null,files);
      db.prepare('INSERT INTO rule_game(workflow,revision) VALUES(?,?)').run(id,result);
      return result;
    });
  }
  function original(p,id){
    return !!db.prepare(`SELECT 1 FROM rule_game g
      JOIN crew_workflow w ON w.id=g.workflow JOIN revision r ON r.id=g.revision
      WHERE w.project_id=? AND r.project_id=w.project_id AND g.revision=?`).get(p,id);
  }
  return {open,built:(p,id)=>open(p,id).revision,build,original};
}
