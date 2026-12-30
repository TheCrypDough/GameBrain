import {StudioError,required} from '../studio-fields.mjs';
import {filmClock} from '../director/clock.mjs';
import {stageTiming} from '../figure/stage-board.mjs';
import {sequencePlan} from './sequence-plan.mjs';

export const sequenceSchema=`
  CREATE TABLE IF NOT EXISTS screenplay_sequence (
    request TEXT PRIMARY KEY, cut TEXT NOT NULL UNIQUE REFERENCES content_cut(id),
    decision TEXT NOT NULL REFERENCES screenplay_decision(id),
    selection TEXT NOT NULL CHECK(json_valid(selection))
  ) STRICT;
  CREATE INDEX IF NOT EXISTS screenplay_cuts ON screenplay_sequence(decision);
  PRAGMA user_version=245;
`;

const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(s);
function valid(ok,reason='Review your footage and choose a sequence again.',status=400){
  if(!ok)throw new StudioError(reason,status);
}
const existing=`SELECT a.request,a.selection,a.cut,a.decision,c.title,c.created_at,r.id AS script,r.version
  FROM screenplay_sequence a JOIN content_cut c ON c.id=a.cut
  JOIN screenplay_decision d ON d.id=a.decision
  JOIN screenplay_revision r ON r.id=d.revision AND r.project=c.project_id
  WHERE c.project_id=?`;

export function cutScript(db,p,cut){
  const row=db.prepare(existing+' AND a.cut=?').get(p,cut);
  if(row)return {script:row.script,version:row.version};
}

function movie(row,lengths,format,label){
  const {id,asset,bytes,pinned,report,preview}=row;
  const shots=filmClock(lengths),last=shots.at(-1);
  const verified=last&&last.endMs>=100&&preview==='video/mp4'&&
    report?.fps===24&&report.frames===last.end&&report.bytes===bytes;
  return {id,asset,bytes,format,label,stage:!!row.stage,shots,frames:last.end,duration:last.endMs,
    ready:!!(verified&&pinned),problem:!verified?'Check the render':!pinned?'Pin this movie again':''};
}

function footage(db,p){
  const metadata=db.prepare(`SELECT v.id,v.size AS bytes,v.asset_id AS asset,v.preview,l.version_id IS NOT NULL AS pinned
    FROM library_version v LEFT JOIN project_library_version l ON l.version_id=v.id AND l.project_id=? WHERE v.id=?`);
  const timing=db.prepare(`SELECT v.content->>'$.format' AS format,
    coalesce(c.first,s.first) AS first,coalesce(c.middle,s.middle) AS middle,coalesce(c.last,s.last) AS last
    FROM storyboard_version v JOIN storyboard b ON b.id=v.storyboard_id
    LEFT JOIN chapter_storyboard c ON c.storyboard_id=b.id LEFT JOIN short_storyboard s ON s.storyboard_id=b.id
    WHERE b.project_id=? AND v.storyboard_id=? AND v.version=1`);
  const reels=db.prepare(`SELECT version_id,report FROM chapter_reel WHERE storyboard_id=?
    UNION ALL SELECT version_id,report FROM short_reel WHERE storyboard_id=?`);
  const stages=db.prepare(`SELECT s.id,s.take,s.number,s.settings,s.version_id,s.report FROM performance_board b
    JOIN performance_scene s ON s.id=b.scene JOIN figure_take t ON t.id=s.take
    WHERE b.board=? AND b.version=1 AND t.project_id=? ORDER BY s.rowid DESC`);
  return (b,current)=>{
    const {first,middle,last,format}=timing.get(p,b.board);
    const lengths=[first,middle,last],stage=stageTiming(b.board,lengths);
    const movies=[],performances=[];
    for(const r of stages.iterate(b.board,p)){
      const settings=JSON.parse(r.settings);
      const label=(settings.title||'Stage')+' · Scene '+r.number;
      performances.push({take:r.take,id:r.id,label,rendered:!!r.version_id});
      if(r.version_id)movies.push(movie({...metadata.get(p,r.version_id),stage:true,report:JSON.parse(r.report)},
        settings.shots.map(item=>item.frames),settings.format==='tall'?'portrait':'landscape',label));
    }
    let i=0;
    for(const r of reels.iterate(b.board,b.board)){
      const report=JSON.parse(r.report);
      movies.push(movie({...metadata.get(p,r.version_id),report},lengths,format,'Rehearsal '+(++i)+' · '+(report.quality??'720p')));
    }
    return {id:b.board,title:b.title,current,format,lengths,performances,movies,stage:stage.key,adjust:stage.fit};
  };
}

export function screenplaySequence(db,write,scripts,{create,insertClip,limits}){
  function read(p,id){
    const script=scripts.open(p,id);
    const decision=script.chosen===id?script.prior:null;
    const groups=Map.groupBy(script.boards,row=>row.scene);
    const build=footage(db,p);
    const scenes=script.scenes.map(({key,heading,body},i)=>{
      const stale=!!script.links[i]?.changed,parts=[];
      const boards=(groups.get(key)??[]).sort((a,b)=>a.start-b.start||a.end-b.end);
      for(const b of boards){
        const {start,end}=b;
        if(parts.at(-1)?.start!==start||parts.at(-1)?.end!==end)parts.push({start,end,boards:[]});
        parts.at(-1).boards.push(build(b,!stale&&decision===b.decision));
      }
      return {key,heading,body,number:i+1,stale,parts};
    });
    const cuts=db.prepare(existing+' AND r.id=? ORDER BY a.rowid DESC').all(p,id)
      .map(({selection,cut,title,decision:source})=>({cut,title,active:decision===source,...JSON.parse(selection)}));
    return {id,title:script.title,version:script.version,decision,chosen:script.chosen,scenes,cuts,limits};
  }
  function assemble(p,input){
    valid(input&&typeof input==='object'&&Object.keys(input).sort().join(' ')==='decision picks request script split title');
    const {request,decision,script,picks,split}=input;
    valid([request,decision,script].every(uuid)&&Array.isArray(picks)&&picks.length>0&&
      picks.length<=limits.maxClips&&picks.every(uuid)&&typeof split==='boolean');
    const title=required(input.title,'Sequence title',100);
    valid(title.isWellFormed()&&!/[\p{Cc}\u2028\u2029]/u.test(title));
    const selection=JSON.stringify({picks,split});
    return write(()=>{
      const retry=db.prepare(existing+' AND a.request=?').get(p,request);
      if(retry){
        valid(retry.decision===decision&&retry.script===script&&retry.title===title&&retry.selection===selection,
          'That request belongs to a different cut. Open the sequence again.',409);
        return retry.cut;
      }
      valid(!db.prepare('SELECT 1 FROM screenplay_sequence WHERE request=?').get(request),
        'Start again from the screenplay.',409);
      const view=read(p,script);
      valid(decision===view.decision,'The production version changed. Check the screenplay again.',409);
      const plan=sequencePlan(view.scenes,picks,split,limits);
      valid(!plan.problems.length,plan.problems[0],409);
      valid(plan.items.every(({movie},i)=>movie.id===picks[i]),'Check the scene order and try again.');
      const cut=create(p,{title,format:plan.items[0].movie.format});
      let n=0;
      for(const {movie} of plan.items){
        const clips=split?movie.shots:[{startMs:0,endMs:movie.duration}];
        for(const shot of clips)insertClip(cut,movie.id,++n,shot.startMs,shot.endMs);
      }
      db.prepare('INSERT INTO screenplay_sequence VALUES (?,?,?,?)').run(request,cut,decision,selection);
      return cut;
    });
  }
  return {read,assemble};
}
