import {setImmediate} from 'node:timers/promises';
import {StudioError} from '../studio-fields.mjs';
import {webBuildFingerprint} from '../web-build.mjs';
import {filmSource,gameSource} from './reply.mjs';

// Older response files carry a content code, never a project path or id.
// Match only the current project. Check one manifest at a time without
// opening any media, then let the exact-version route verify the original.
export function reviewLookup(db){
  const games=db.prepare(`SELECT r.id FROM revision r JOIN revision_web_build b ON b.revision_id=r.id
    WHERE r.project_id=? ORDER BY r.rowid DESC`);
  const films=db.prepare(`SELECT r.id FROM revision r JOIN revision_preview m ON m.revision_id=r.id
    WHERE r.project_id=? ORDER BY r.rowid DESC`);
  const build=db.prepare(`SELECT build->>'$.id' id, build->'$.files' files
    FROM revision_web_build WHERE revision_id=?`);
  const picture=db.prepare(`SELECT m.id,m.sha256,c.track->>'$.sha256' captions
    FROM revision_preview m LEFT JOIN revision_caption c ON c.revision_id=m.revision_id
    WHERE m.revision_id=?`);
  function code(id,game){
    if(game){
      const data=build.get(id);
      return data&&gameSource(id,data.id,webBuildFingerprint({files:JSON.parse(data.files)}));
    }
    const data=picture.get(id);
    return data&&filmSource(id,{media:data,captions:{sha256:data.captions}});
  }
  return async(p,{source,game},check)=>{
    check();
    const candidates=(game?games:films).all(p);
    for(const [i,{id}] of candidates.entries()){
      if(i&&i%12===0){
        await setImmediate();
        check();
      }
      if(code(id,game)===source)return id;
    }
    throw new StudioError('No matching copy in this project. Check which project sent the original ZIP.',409);
  };
}
