import {StudioError} from '../studio-fields.mjs';
import {maxStoryboardShots} from '../storyboard-store.mjs';
import {shootProgress} from './shoot-index.mjs';

const changed=()=>new StudioError('These choices changed. Reopen Shoot progress and check the keepers again.',409);

export function keeperPlacement({db,write,storyboards,file,get,identity}){
  return async function place(p,id,expected,{request,selected},verify,check){
    const choices=typeof selected==='string'?selected.split(','):[];
    if(!identity(request)||!choices.length||choices.length>maxStoryboardShots||
      !choices.every(identity)||new Set(choices).size!==choices.length)
      throw new StudioError('Select keepers from one screening.');
    check();
    storyboards.get(p,id,expected);
    // A single placement uses a UUID. Grouped uses occupy their own key
    // space and retain their original order across backup and restore.
    const prefix='screen/'+request+'/';
    function prior(){
      const rows=db.prepare('SELECT * FROM shot_take_use WHERE id GLOB ? ORDER BY id').all(prefix+'*');
      if(!rows.length)return;
      if(rows.length!==choices.length||rows.some((r,i)=>r.review_id!==choices[i]||r.board!==id||
        r.expected!==expected||r.placed!==expected+1))throw changed();
      return rows[0].placed;
    }
    const previous=prior();
    if(previous)return previous;
    function current(){
      const board=storyboards.get(p,id);
      if(board.version!==expected)throw changed();
      const {shots}=shootProgress(db,p,[board]).get(id);
      const keepers=[...shots.values()].map(s=>s.keeper).filter(k=>k&&choices.includes(k.review));
      if(keepers.length!==choices.length||keepers.some((k,i)=>k.review!==choices[i]))throw changed();
      return keepers.map(k=>get(p,k.id));
    }
    // Check a repeated file once, through its furthest requested out point.
    // No write lock is held during disk or media work.
    const sources=new Map();
    for(const row of current()){
      const end=Math.max(row.end_ms,sources.get(row.file)?.end||0);
      sources.set(row.file,{end,source:file(p,row.file)});
    }
    for(const {source,end} of sources.values()){
      check();
      await verify(source,end,true);
    }
    return write(()=>{
      check();
      const version=prior();
      if(version)return version;
      const rows=current();
      for(const row of rows){
        const saved=sources.get(row.file);
        if(!saved||saved.end<row.end_ms||saved.source.sha256!==file(p,row.file).sha256)throw changed();
      }
      const placed=storyboards.placeKeepers(p,id,expected,rows);
      const use=db.prepare('INSERT INTO shot_take_use VALUES (?,?,?,?,?)');
      choices.forEach((review,i)=>use.run(prefix+String(i).padStart(2,'0'),review,id,expected,placed));
      return placed;
    });
  };
}
