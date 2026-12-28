import {StudioError} from '../studio-fields.mjs';
import {defaultFigure} from '../figure/recipe.mjs';
import {readClip,clipTime} from './clip.mjs';

export const highlightSchema=`
  CREATE TABLE IF NOT EXISTS encounter_clip(
    id TEXT PRIMARY KEY, replay TEXT NOT NULL REFERENCES encounter_replay(id),
    number INTEGER NOT NULL, settings TEXT NOT NULL CHECK(json_valid(settings)),
    created_at TEXT NOT NULL, version_id TEXT UNIQUE REFERENCES library_version(id),
    report TEXT CHECK(json_valid(report)), cut_id TEXT REFERENCES content_cut(id),
    UNIQUE(replay,number)
  ) STRICT;
  PRAGMA user_version=191;
`;

function check(ok,why='Choose a highlight from this recording.',status=400){
  if(!ok)throw new StudioError(why,status);
}
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(x);

export function highlights(db,write,replays,actors,library){
  function history(p,take,run,before=Number.MAX_SAFE_INTEGER){
    check(Number.isSafeInteger(before)&&before>0);
    const rows=db.prepare(`SELECT c.id,c.number,c.settings->>'$.format' AS format,c.settings->>'$.beat' AS beat,
      c.version_id IS NOT NULL AS printed FROM encounter_clip c JOIN encounter_replay r ON r.id=c.replay
      JOIN encounter_take t ON t.id=r.take WHERE t.project_id=? AND t.id=? AND r.id=? AND c.number<?
      ORDER BY c.number DESC LIMIT 13`).all(p,take,run,before);
    return {rows:rows.slice(0,12),before:rows.length===13?rows[11].number:null};
  }
  function source(p,take,id){
    const {game,data,run,summary}=replays.open(p,take,id);
    const figure=game.actor?actors.open(p,game.actor).data:defaultFigure;
    return {data,config:game.data,figure,run,name:game.data.title,version:game.version,no:summary.number};
  }
  function open(p,take,run,id){
    const origin=source(p,take,run);
    const row=db.prepare('SELECT settings,number FROM encounter_clip WHERE replay=? AND id=?').get(run,id);
    check(row,'Open a saved highlight from this run.',404);
    const clip=readClip(JSON.parse(row.settings),origin.data.last);
    return {...origin,...clipTime(clip),clip,id,number:row.number};
  }
  function save(p,take,run,body){
    const {id,clip}=body??{};
    check(uuid(id)&&Object.keys(body).length===2);
    return write(()=>{
      const origin=source(p,take,run);
      let clean;
      try{clean=readClip(clip,origin.data.last);}catch(error){throw new StudioError(error.message);}
      check(!clipTime(clean).over,'Use a shorter range or faster playback. Clips can run for 32 seconds.');
      const settings=JSON.stringify(clean);
      const prior=db.prepare('SELECT replay,settings FROM encounter_clip WHERE id=?').get(id);
      if(prior)check(prior.replay===run&&prior.settings===settings,'Already used. Reopen the saved clip.',409);
      else{
        const {number}=db.prepare('SELECT coalesce(max(number),0)+1 AS number FROM encounter_clip WHERE replay=?').get(run);
        db.prepare('INSERT INTO encounter_clip(id,replay,number,settings,created_at) VALUES(?,?,?,?,?)')
          .run(id,run,number,settings,new Date().toISOString());
      }
      return id;
    });
  }
  function find(p,take,run,id){
    return db.prepare(`SELECT c.id AS clip,c.version_id AS id,v.asset_id AS asset,c.cut_id AS cut,
      v.sha256,v.size,b.version_id IS NOT NULL AS pinned FROM encounter_clip c
      JOIN encounter_replay r ON r.id=c.replay JOIN encounter_take t ON t.id=r.take
      JOIN library_version v ON v.id=c.version_id
      LEFT JOIN project_library_version b ON b.project_id=t.project_id AND b.version_id=v.id
      WHERE t.project_id=? AND t.id=? AND r.id=? AND c.id=?`).get(p,take,run,id)??null;
  }
  function keep(p,take,run,id,file,report){
    return write(()=>{
      const record=open(p,take,run,id);
      check(['id','width','height','fps','frames'].every(k=>report[k]===record[k])&&
        file.preview==='video/mp4'&&file.filename==='highlight.mp4'&&file.kind==='video'&&
        file.size===report.bytes&&Number.isSafeInteger(file.size)&&file.size>0,'Check this clip against the original recording.',409);
      check(!find(p,take,run,id),'The highlight is already available.',409);
      const pin=library.saveHighlight(p,record,file);
      db.prepare('UPDATE encounter_clip SET version_id=?,report=? WHERE id=?')
        .run(pin.versionId,JSON.stringify({...report,keyFrame:record.keyFrame}),id);
      return pin;
    });
  }
  return {source,open,save,history,find,keep};
}
