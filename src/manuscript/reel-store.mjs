import {createHash} from 'node:crypto';
import {StudioError} from '../studio-fields.mjs';
import {endingIds} from '../story-lab/endings.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {stageOpening,stagedEndings} from '../screenplay/stage-cut.mjs';
import {filmClock,filmMark} from '../director/clock.mjs';
import {clipPlan,effectPlan,audioChoices} from './reel-clip.mjs';

const table=(name,origin)=>`
  CREATE TABLE IF NOT EXISTS ${name} (
    version_id TEXT PRIMARY KEY REFERENCES library_version(id),
    storyboard_id TEXT NOT NULL REFERENCES ${origin}(storyboard_id),
    stamp TEXT NOT NULL, choices TEXT NOT NULL CHECK(json_valid(choices)),
    report TEXT NOT NULL CHECK(json_valid(report)), placed INTEGER CHECK(placed=2),
    UNIQUE(storyboard_id, stamp),
    FOREIGN KEY(storyboard_id,placed) REFERENCES storyboard_version(storyboard_id,version)
  ) STRICT;
`;
export const reelSchema=table('chapter_reel','chapter_storyboard')+'PRAGMA user_version=163;';
export const shortReelSchema=table('short_reel','short_storyboard')+'PRAGMA user_version=170;';
const changed=()=>{throw new StudioError('Check the original board, any chapter approval and the pinned media.',409)};
const valid=n=>Number.isSafeInteger(n)&&n>0;
const outputs=name=>`SELECT r.stamp,r.choices,r.placed,r.report,v.id AS versionId,v.asset_id AS assetId,v.size,v.sha256,v.preview,a.kind,
    EXISTS(SELECT 1 FROM project_library_version l WHERE l.project_id=b.project_id AND l.version_id=v.id) AS pinned
    FROM storyboard b JOIN ${name} r ON b.id=r.storyboard_id JOIN library_version v ON v.id=r.version_id
    JOIN library_asset a ON a.id=v.asset_id WHERE b.project_id=? AND b.id=?`;
const item=row=>row&&({...row,pinned:!!row.pinned,choices:JSON.parse(row.choices),report:JSON.parse(row.report)});

function verify(job,file,report){
  const full=job.plan.quality==='1080p';
  if(!report||Object.keys(report).length!==(full?11:10)||report.version!==(full?2:1)||
    report.quality!==job.plan.quality||report.status!=='verified'||report.closed!==true||
    report.stamp!==job.stamp||report.frames!==job.plan.frames||report.fps!==24||report.bytes!==file.size||
    !valid(report.elapsed)||!valid(report.budget)||typeof report.runtime!=='string'||
    !(job.plan.shots.every(s=>s.clip)?report.runtime==='FFmpeg':/^Chromium [\d.]{1,28}$/u.test(report.runtime))||
    file.kind!=='video'||file.preview!=='video/mp4'||
    !valid(file.size)||file.size>=256*1024*1024||!/^[a-f0-9]{64}$/u.test(file.sha256))changed();
}

export function createChapterReels(db,write,boards,films,library,images,filmScores){
  const effects=p=>audioChoices(filmScores(p));
  const tableFor=(p,id)=>films.origin(p,id,1)?.standalone?'short_reel':'chapter_reel';
  const rows=(p,id)=>outputs(tableFor(p,id));
  const history=(p,id)=>db.prepare(rows(p,id)+' ORDER BY r.rowid DESC').all(p,id).map(item);
  const get=(p,id,version)=>item(db.prepare(rows(p,id)+' AND v.id=?').get(p,id,version));
  const find=(p,id,stamp)=>item(db.prepare(rows(p,id)+' AND r.stamp=?').get(p,id,stamp));
  function plan(p,id,choices,quality='720p'){
    if(!['720p','1080p'].includes(quality))throw new StudioError('Choose HD or Full HD for this rehearsal.');
    const board=boards.get(p,id,1);
    const source=films.origin(p,id,1);
    if(!source||source.changed||board.shots.length!==3)changed();
    if(!Array.isArray(choices)||choices.length!==3)throw new StudioError('Choose three pictures.');
    const pinned=images(p);
    const clock=filmClock(source.frames);
    // Only visible content can reach the drawing stage. The source pin,
    // notes, intent, paths, private labels and chapter text stay in Studio.
    const sounds=choices.some(k=>k?.effect)?effects(p):[];
    const shots=board.shots.map((s,i)=>{
      const {start,end}=clock[i];
      const effect=effectPlan(choices[i],end-start,sounds);
      const choice=effect?choices[i].picture:choices[i];
      const cut={start,end,...(effect&&{effect})};
      if(choice==='card')return {...cut,title:s.title,picture:s.picture};
      if(choice&&typeof choice==='object'){
        const clip=clipPlan(choice,p,library);
        const camera=db.prepare('SELECT frames FROM chapter_camera WHERE version_id=?').get(clip.id);
        if(camera&&(clip.sound||clip.from+end-start>camera.frames))
          throw new StudioError('This game camera shot is silent. Keep the cut within its filmed range.');
        return {...cut,clip};
      }
      const still=pinned.find(image=>image.id===choice);
      if(!still)changed();
      return {...cut,image:{id:still.id,sha256:still.sha256}};
    });
    // Existing HD movies retain their exact plan, stamp and receipt.
    const plan={version:1,format:board.format,fps:24,frames:clock.at(-1).end,shots,
      ...(quality==='1080p'&&{quality})};
    const stamp=createHash('sha256').update(JSON.stringify([id,source.standalone?'standalone':source.decision,plan])).digest('hex');
    return {stamp,plan,choices:shots.map(({clip,image,effect})=>{
      const picture=clip?{clip:clip.id,from:clip.from,sound:clip.sound}:image?.id??'card';
      if(!effect)return picture;
      const {id,at,level}=effect;
      return {picture,effect:{id,at,level}};
    })};
  }
  function save(p,id,job,file,report){
    return write(()=>{
      const confirmed=plan(p,id,job.choices,job.plan?.quality);
      if(confirmed.stamp!==job.stamp)changed();
      verify(confirmed,file,report);
      const old=find(p,id,confirmed.stamp);
      if(old)return old;
      const pin=library.saveChapterReel(p,boards.get(p,id,1).title,file,confirmed.plan.shots.some(s=>s.clip?.sound),
        confirmed.plan.shots.some(s=>s.effect),confirmed.plan.quality);
      db.prepare(`INSERT INTO ${tableFor(p,id)} VALUES (?,?,?,?,?,NULL)`).run(
        pin.versionId,id,confirmed.stamp,JSON.stringify(confirmed.choices),JSON.stringify(report));
      return get(p,id,pin.versionId);
    });
  }
  function verified(p,id,versionId){
    const film=get(p,id,versionId);
    if(!film?.pinned)changed();
    const job=plan(p,id,film.choices,film.report.quality);
    if(job.stamp!==film.stamp)changed();
    verify(job,film,film.report);
    return {film,job};
  }
  function endingChoices(p,exclude){
    // Keep the original rehearsal numbers even if an earlier print was
    // unpinned. The menu is a convenience, never proof a clip is current.
    return db.prepare(`WITH prints AS (
        SELECT r.version_id AS id,r.storyboard_id AS board,r.rowid AS seq,
          row_number() OVER(PARTITION BY r.storyboard_id ORDER BY r.rowid) AS number,
          json_extract(r.report,'$.frames') AS frames
        FROM short_reel r JOIN storyboard b ON b.id=r.storyboard_id WHERE b.project_id=?
      )
      SELECT id,board,number,frames,json_extract(v.content,'$.title') AS title,
        json_extract(v.content,'$.format') AS format
      FROM prints JOIN storyboard_version v ON v.storyboard_id=board AND v.version=1
      WHERE id<>? AND EXISTS(SELECT 1 FROM project_library_version l WHERE l.project_id=? AND l.version_id=prints.id)
      ORDER BY seq DESC`).all(p,exclude,p);
  }
  function choiceMenu(p,take,review){
    const boards=new Map(films.forTake(p,take).filter(row=>row.review===review).map(row=>[row.board,row]));
    return endingChoices(p,'').flatMap(row=>{
      const ref=boards.get(row.board);
      if(!ref)return [];
      return [{...row,arm:ref.arm}];
    });
  }
  // Both sources have a first shot. Show it from just one of them. A
  // branch always starts with its own second picture and audio sample.
  function choicePair(p,take,review,cut){
    const menu=choiceMenu(p,take,review);
    const arms=['left','right'];
    const parts=arms.map(arm=>{
      const row=menu.find(r=>r.id===cut[arm]&&r.arm===arm);
      if(!row)throw new StudioError('Select the current pinned rehearsal for each path.',409);
      const {frames}=films.origin(p,row.board,1);
      const full=completeFilm(p,row.id);
      return {row,frames,full};
    });
    if(!arms.includes(cut.lead)||parts[0].full.format!==parts[1].full.format)
      throw new StudioError('Choose an opening and use the same frame shape for both films.',409);
    const {row,frames}=parts[arms.indexOf(cut.lead)];
    const start=opening(p,null,{board:row.board,version:row.id,frame:frames[0]-1});
    return {...start,endings:parts.map(({frames,full})=>({...full,fromFrame:frames[0]}))};
  }
  function completeFilm(p,version){
    const row=db.prepare(`SELECT r.storyboard_id AS board,s.first+s.middle+s.last AS frames
      FROM short_reel r JOIN storyboard b ON b.id=r.storyboard_id
      JOIN short_storyboard s ON s.storyboard_id=b.id WHERE b.project_id=? AND r.version_id=?`).get(p,version);
    if(!row)changed();
    // A full reel follows the same plan, pins, frame and receipt checks as
    // the opening. Only the selected part of the opening can be trimmed.
    return opening(p,null,{board:row.board,version,frame:row.frames-1});
  }
  function stageMenu(p,take,review){
    return {boards:films.forTake(p,take).filter(row=>row.review===review),
      clips:stagedEndings(db,p,take,review)};
  }
  function opening(p,passage,cut,take){
    const {board,version,frame}=cut;
    const ids=endingIds(cut);
    const origin=films.origin(p,board,1);
    // An independent take has an explicit null passage. An omitted or
    // mismatched pin must never turn an adaptation into an independent cut.
    if(!origin)changed();
    if(origin.standalone){
      if(passage!==null)changed();
    }else if(!passage||['revision','decision','start','end'].some(k=>passage[k]!==origin[k]))changed();
    const stage=stageOpening(db,p,take,cut);
    if(stage){
      if(origin.changed)changed();
      if(ids.length){
        const clips=stagedEndings(db,p,take,cut.review??null);
        const endings=ids.map((id,i)=>clips.find(c=>c.asset.id===id&&c.arm===(i?'right':'left')));
        if(endings.every(f=>f&&f.format===stage.format&&f.shot>=3))return {...stage,endings};
        // Independent productions can also use two ordinary full reels.
        // A chapter never accepts unlinked films or a mixture of sources.
        if(!origin.standalone)changed();
      }
      return {...stage,...(ids.length&&{endings:ids.map(id=>completeFilm(p,id))})};
    }
    if(ids.length&&!origin.standalone)changed();
    const {film,job}=verified(p,board,version);
    const {frames,format}=job.plan;
    const mark=filmMark(origin.frames,frame);
    if(!mark||frame>=frames)changed();
    const effects=job.plan.shots.some(s=>s.effect&&s.start+s.effect.at<=frame);
    return {...mark,frames,format,...(ids.length&&{endings:ids.map(id=>completeFilm(p,id))}),...(job.plan.quality&&{quality:job.plan.quality}),...(effects&&{effects:true}),
      ...(effects||job.plan.shots.some(s=>s.start<=frame&&s.clip?.sound)?{sound:true}:{}),
      asset:{id:version,size:film.size,sha256:film.sha256},assetId:film.assetId};
  }
  function place(p,id,versionId){
    return write(()=>{
      const {film,job}=verified(p,id,versionId);
      if(film.placed)return film.placed;
      const trims=filmClock(films.origin(p,id,1).frames).map(({startMs:start,endMs:end},i)=>
        ({start,end,still:job.plan.shots[i].image?.id}));
      const version=boards.placeChapterReel(p,id,versionId,trims);
      db.prepare(`UPDATE ${tableFor(p,id)} SET placed=? WHERE storyboard_id=? AND version_id=?`).run(version,id,versionId);
      return version;
    });
  }
  const discussion=(p,subject,key)=>discussionFor(db,p,subject,1,key);
  return {plan,history,get,find,save,place,opening,stageMenu,endingChoices,choiceMenu,choicePair,effects,verified,discussion};
}
