import {randomUUID,createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {follow} from './navigation.mjs';
import {validateMark} from './mark.mjs';

export const markSchema=`
  CREATE TABLE IF NOT EXISTS layout_mark(
    id TEXT PRIMARY KEY, trial TEXT NOT NULL REFERENCES layout_change(id),
    record TEXT NOT NULL CHECK(json_valid(record)), digest TEXT NOT NULL, created TEXT NOT NULL,
    UNIQUE(trial,digest)
  ) STRICT;
  PRAGMA user_version=144;
`;

const origin=`FROM layout_mark m JOIN layout_change c ON m.trial=c.id
  JOIN place_layout v ON c.source=v.id WHERE v.project_id=? AND m.id=?`;
export const markReference='SELECT v.revision AS version '+origin;
const digest=s=>createHash('sha256').update(s).digest('hex');
function check(frameCount,raw){
  try{return validateMark(raw,frameCount);}
  catch{throw new StudioError('Check the marked view, strokes, focus and frame.');}
}

export function markBook(db,write,changes){
  function saved(frameCount,row){
    if(digest(row.record)!==row.digest)throw new StudioError('This drawing changed. Check the saved version.',409);
    return {id:row.id,created:row.created,record:check(frameCount,JSON.parse(row.record))};
  }
  function comparison(p,space,id){
    const trial=changes.open(p,id,space);
    const count=follow(trial.source.plan).length;
    const marks=db.prepare('SELECT * FROM layout_mark WHERE trial=? ORDER BY rowid DESC LIMIT 48')
      .all(id).map(row=>saved(count,row));
    return {trial,marks};
  }
  function open(p,id){
    const row=db.prepare('SELECT m.* '+origin).get(p,id);
    if(!row)throw new StudioError('Choose a saved drawing in this project.',404);
    const trial=changes.open(p,row.trial);
    return {trial,mark:saved(follow(trial.source.plan).length,row)};
  }
  function save(p,space,id,raw){
    return write(()=>{
      const trial=changes.open(p,id,space);
      const count=follow(trial.source.plan).length;
      const record=check(count,raw),data=JSON.stringify(record),hash=digest(data);
      const prior=db.prepare('SELECT * FROM layout_mark WHERE trial=? AND digest=?').get(id,hash);
      if(prior)return saved(count,prior);
      if(db.prepare('SELECT count(*) AS n FROM layout_mark WHERE trial=?').get(id).n>=48)
        throw new StudioError('This comparison already has 48 marked views.',409);
      const created=new Date().toISOString(),key=randomUUID();
      db.prepare('INSERT INTO layout_mark VALUES(?,?,?,?,?)').run(key,id,data,hash,created);
      return {id:key,created,record};
    });
  }
  return {open,comparison,save};
}
