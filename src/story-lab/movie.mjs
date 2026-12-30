import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {StudioError} from '../studio-fields.mjs';
import {createReviewMedia} from '../review-media.mjs';
import {assemblePlayableFilm,validateFilm} from '../playable-film.mjs';
import {filmPlan,filmStamp} from './film.mjs';
import {movieWaitSeconds,trace} from './rehearsal.mjs';
import {spotParts,picturePoints,spotFields} from './places.mjs';
import {endingIds} from './endings.mjs';
import {cutReviewPath,cutSubject,parseCutSubject} from './cut-review.mjs';
import {discussionFor} from './scene-discussion.mjs';

// A long render can outlive a client's response header or idle deadline.
// Start a private JSON response after authorization and validation. Leading
// whitespace keeps it active while the existing progress endpoint reports
// frames. Only the final object can confirm a saved movie.
export async function movieReply({request,response,redirect},produce){
  if(request.headers.accept!=='application/json')return redirect(response,await produce());
  response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store','X-Accel-Buffering':'no'});
  response.write(' \n');
  const pulse=setInterval(()=>{
    if(!response.destroyed&&!response.writableEnded&&!response.writableNeedDrain)response.write(' \n');
  },15000);
  try{
    const location=await produce();
    if(!response.destroyed)response.end(JSON.stringify({saved:true,location}));
  }catch(error){
    if(!response.destroyed)response.end(JSON.stringify({saved:false,status:error instanceof StudioError?error.status:500}));
  }finally{
    clearInterval(pulse);
  }
}

// A second approval of the same take is a new production decision. The
// private link lives with the revision, outside the audience's web files.
const key=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const source=(take,review,cut)=>key([take,review,cut.board,cut.version,...endingIds(cut)]);
const pairSource=(take,review,cut)=>['paths',take,review,cut.left,cut.right,cut.lead].join('.');
const pairCut=cut=>cut?.kind==='paths';
const link=(take,review,cut)=>pairCut(cut)?key(pairSource(take,review,cut)):cut?key([source(take,review,cut),cut.frame,...spotParts(cut)]):key([take,review]);
export function createStoryMovies(db,write,lab,insertRevision,reels,director){
  const lookup=db.prepare(`SELECT r.id FROM revision r JOIN revision_web_build w ON w.revision_id=r.id
    WHERE r.project_id=? AND json_extract(w.build,'$.playableFilm.storyReview')=?`);
  const find=(p,take,review,cut)=>lookup.get(p,link(take,review,cut))?.id;
  const sourceOf=db.prepare(`SELECT json_extract(w.build,'$.playableFilm.studioSource') AS subject,
    json_extract(w.build,'$.playableFilm.storyReview') AS receipt
    FROM revision r JOIN revision_web_build w ON w.revision_id=r.id
    WHERE r.project_id=? AND r.id=?`);
  const history=db.prepare(`SELECT r.id,json_extract(w.build,'$.playableFilm.chapterCut.frame') AS frame,
    json_extract(w.build,'$.playableFilm.chapterCut.spots') AS spots
    FROM revision r JOIN revision_web_build w ON w.revision_id=r.id
    WHERE r.project_id=? AND json_extract(w.build,'$.playableFilm.chapterCut.source')=? ORDER BY r.rowid DESC`);
  return {
    find,
    // Reopen only the decision bound to this saved revision. Older players
    // retain their original behavior. Never infer an edit from a title.
    desk(p,revision){
      const {subject,receipt}=sourceOf.get(p,revision)??{};
      if(typeof subject!=='string'||!receipt)return;
      try{
        if(subject.startsWith('director.'))return director.desk(p,revision,subject,receipt);
        let take,review,cut;
        if(subject.startsWith('paths.')){
          const pieces=subject.split('.');
          if(pieces.length!==6||!['left','right'].includes(pieces[5]))return;
          [,take,review]=pieces;
          cut={kind:'paths',left:pieces[3],right:pieces[4],lead:pieces[5]};
        }else if(subject.startsWith('cut.')){
          ({take,cut}=parseCutSubject(subject));
          review=cut.review;
        }else{
          const parts=subject.split('.');
          if(parts.length!==3||parts[0]!=='take')return;
          [,take,review]=parts;
        }
        if(link(take,review,cut)!==receipt)return;
        const path='/story-lab/'+take;
        const entry=lab.open(p,take),{version,passage}=entry;
        if(!lab.currentApproval(entry,review))return {path,version,changed:'take'};
        if(!cut)return {path,version};
        let stagedPair=false;
        try{
          if(pairCut(cut)){
            const {frame}=reels.choicePair(p,take,review,cut);
            const {left,right,lead}=cut;
            return {path:path+'/join?'+new URLSearchParams({review,left,right,lead}),version,frame};
          }
          stagedPair=!!reels.opening(p,passage,cut,take).endings?.[0].stage;
        }catch(error){
          if(!(error instanceof StudioError))throw error;
          return {path,version,changed:'film'};
        }
        return {path:cutReviewPath(take,cut),version,frame:cut.frame,...(passage===null&&!stagedPair&&{direct:true})};
      }catch(error){
        if(!(error instanceof StudioError))throw error;
      }
    },
    opening(p,take,review,cut){
      const {passage}=lab.approved(p,take,review);
      if(cut.review!==undefined&&cut.review!==review)throw new StudioError('Check the approved take.',409);
      return reels.opening(p,passage,{...cut,review},take);
    },
    discussion(p,take,cut,key){
      return discussionFor(db,p,cutSubject(take.id,cut),take.version,key);
    },
    history(p,take,review,cut){
      return history.all(p,source(take,review,cut)).map(({spots,...row})=>spots?{...row,spots}:row);
    },
    save(p,take,review,build,cut){
      return write(()=>{
        const {scene,version,passage}=lab.approved(p,take,review);
        if(cut&&!pairCut(cut)&&cut.review!==review)throw new StudioError('Check the approved take.',409);
        const from=pairCut(cut)?reels.choicePair(p,take,review,cut):cut&&reels.opening(p,passage,cut,take);
        if(find(p,take,review,cut))throw new StudioError('Open the playable movie already made from this review.',409);
        const name='Playable film · '+scene.title.slice(0,43).toWellFormed()+' · v'+version+(from?' · F'+from.frame:'');
        const used=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
        let label=name,number=1;
        while(used.get(p,label))label=name+' ('+(++number)+')';
        // These clips came directly from the camera and have no timeline job
        // IDs. Never let a matching title or temporary preview stand for one.
        const playableFilm={...build.playableFilm,sourceRenders:[],storyReview:link(take,review,cut),
          studioSource:pairCut(cut)?pairSource(take,review,cut):cut?cutSubject(take,cut):'take.'+take+'.'+review};
        if(from&&!pairCut(cut))playableFilm.chapterCut={source:source(take,review,cut),frame:from.frame,shot:from.shot,offset:from.offset,...spotFields(cut.spots)};
        return insertRevision(p,{label,destination:'browser',
          notes:'Story lab · '+scene.title+' · Take '+version+'. Check both choices and the ending when you wait.'},
          null,null,{...build,playableFilm});
      });
    }
  };
}

function cutsFor({scene,location},opening){
  const full=filmPlan(scene,location);
  if(opening?.endings){
    const [a,b]=opening.endings;
    return [opening,a,b].map(film=>({opening:film,total:3}));
  }
  const {handoff,frames}=full,lead=opening?0:handoff,total=lead+2*(frames-handoff);
  return [
    opening?{opening,total}:{plan:full,range:{start:0,end:handoff,offset:0,total}},
    ...['left','right'].map((branch,i)=>({
      plan:scene.film===branch?full:filmPlan({...scene,film:branch},location),
      range:{start:handoff,end:frames,offset:lead+i*(frames-handoff),total}
    }))
  ];
}

function graphFor(scene,previews,cuts,points){
  const route=(label,next)=>({label,next});
  const graph={title:scene.title,opening:'s1',scenes:[
    {id:'s1',renderId:previews[0].id,label:'Opening',
      choices:[route(scene.left,'s2'),route(scene.right,'s3')],
      timing:{mode:'after',seconds:movieWaitSeconds,next:scene.film==='left'?'s2':'s3'}},
    {id:'s2',renderId:previews[1].id,label:scene.left,choices:[]},
    {id:'s3',renderId:previews[2].id,label:scene.right,choices:[]}
  ]};
  // Only the text visible on the picture and the audience's recovery cue
  // can be repeated by the player. Keep the private manuscript out.
  graph.scenes.forEach((node,i)=>{
    const {plan,range,opening}=cuts[i];
    if(opening&&i){
      // Use the approved consequences. The last shot of each film sets
      // its own payoff frame, independent of the other film and the game.
      const branch=i===1?'left':'right';
      const {echo,paid}=trace(scene,'play',branch);
      node.pictureText={fps:24,cues:[
        {start:0,line:scene[branch+'Reply'],clue:echo},
        {start:opening.frame-opening.offset-(opening.fromFrame??0),line:paid,clue:''}
      ]};
      return;
    }
    if(opening){
      // Keep the chapter picture unobscured. The two sources have different
      // clocks. The approved line and clue appear when control changes hands.
      node.pictureText={fps:24,cues:[{start:0,line:'',clue:''}],
        decision:{line:scene.line,clue:scene.clue},afterSkip:scene.reminder};
      return;
    }
    const cues=plan.shots.filter(shot=>shot.start>=range.start&&shot.end<=range.end)
      .map(({start,line,clue})=>({start:start-range.start,line,clue}));
    node.pictureText={fps:plan.fps,cues,...(i===0&&{afterSkip:scene.reminder})};
  });
  if(points)graph.scenes[0].points=points;
  validateFilm(graph);
  return graph;
}

// The rehearsal has no writer. Read the same complete, verified reels
// the exporter would copy and show only the audience lines.
export function rehearseFilms(take,opening){
  if(!opening.endings||opening.frame!==opening.frames-1)
    throw new StudioError('Use three full films for this rehearsal.',409);
  const cuts=cutsFor(take,opening);
  const graph=graphFor(take.scene,cuts.map(({opening})=>({id:opening.asset.id})),cuts);
  const scenes=graph.scenes.map(({renderId,...node},i)=>({
    ...node,clip:'/studio/library/assets/'+cuts[i].opening.assetId+'/versions/'+renderId+'/preview'
  }));
  return {...graph,scenes};
}

export async function makeStoryMovie({take,filmPrinter,webBuilds,check,save,opening,libraryFiles,spots}){
  const points=picturePoints(spots);
  if(points&&!opening)throw new StudioError('Choose a held opening frame.');
  const cuts=cutsFor(take,opening);
  return renderClips({key:take.id+'/playable',cuts,graph:previews=>graphFor(take.scene,previews,cuts,points),
    filmPrinter,webBuilds,check,save,opening,libraryFiles});
}

// Copy only verified clips into the private player. Keep Studio references
// outside the audience files and discard staged media on every exit.
export async function renderClips({key,cuts,graph,filmPrinter,webBuilds,check,save,opening,libraryFiles}){
  const work=await mkdtemp(join(tmpdir(),'gb-story-movie-'));
  try{
    const reviewMedia=createReviewMedia({storageDirectory:work}),previews=[];
    const retain=async(file,report)=>{
      const copy=await reviewMedia.retainRender(file.path);
      if(copy.size!==report.bytes)throw new StudioError('A clip changed during rendering.',409);
      return copy;
    };
    for(const {plan,range,opening:chapter,total,source='story'} of cuts){
      check();
      if(chapter?.renderOpening){
        previews.push(await chapter.renderOpening({key,check,libraryFiles,save:retain}));
        continue;
      }
      if(chapter){
        const first=await filmPrinter.opening({key,opening:chapter,total,
          libraryFiles,check,save:(file,report)=>{
            check();
            if(report.version!==1||report.status!=='verified'||!report.closed||report.source!==chapter.asset.sha256||
              report.fps!==24||(report.fromFrame??0)!==(chapter.fromFrame??0)||
              report.frames!==chapter.frame+1-(chapter.fromFrame??0))throw new StudioError('Check the chapter opening.',409);
            return retain(file,report);
          }});
        previews.push(first);
        continue;
      }
      const preview=await filmPrinter.print({key,source,plan,range,check,save:async(file,report)=>{
        check();
        if(report.version!==1||report.status!=='verified'||!report.closed||report.stamp!==filmStamp(plan)||
          report.start!==range.start||report.end!==range.end||report.branch!==plan.branch||
          report.fps!==plan.fps||report.frames!==range.end-range.start)
          throw new StudioError('Check the picture and timing for each part of the movie.',409);
        return retain(file,report);
      }});
      previews.push(preview);
    }
    check();
    const renders=new Map(previews.map(preview=>[preview.id,{id:preview.id,preview}]));
    return await assemblePlayableFilm({graph:graph(previews),renders},{webBuilds,reviewMedia},async build=>{
      await webBuilds.verify(build);
      if(opening){
        const assets=opening.renderOpening?opening.assets:[opening,...(opening.endings??[])].map(film=>film.asset);
        for(const asset of assets){
          check();
          await libraryFiles.verify(asset);
        }
      }
      check();
      return save(build);
    });
  }finally{
    await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
