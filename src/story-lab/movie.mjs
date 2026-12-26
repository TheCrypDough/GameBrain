import {createHash} from 'node:crypto';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {StudioError} from '../studio-fields.mjs';
import {createReviewMedia} from '../review-media.mjs';
import {assemblePlayableFilm,validateFilm} from '../playable-film.mjs';
import {filmPlan,filmStamp} from './film.mjs';

// A second approval of the same take is a new production decision. The
// private link lives with the revision, outside the audience's web files.
const link=(take,review)=>createHash('sha256').update(JSON.stringify([take,review])).digest('hex');
export function createStoryMovies(db,write,lab,insertRevision){
  const lookup=db.prepare(`SELECT r.id FROM revision r JOIN revision_web_build w ON w.revision_id=r.id
    WHERE r.project_id=? AND json_extract(w.build,'$.playableFilm.storyReview')=?`);
  const find=(p,take,review)=>lookup.get(p,link(take,review))?.id;
  return {
    find,
    save(p,take,review,build){
      return write(()=>{
        const {scene,version}=lab.approved(p,take,review);
        if(find(p,take,review))throw new StudioError('Open the playable movie already made from this review.',409);
        const name='Playable film · '+scene.title.slice(0,43).toWellFormed()+' · v'+version;
        const used=db.prepare('SELECT 1 FROM revision WHERE project_id=? AND label=?');
        let label=name,number=1;
        while(used.get(p,label))label=name+' ('+(++number)+')';
        // These clips came directly from the camera and have no timeline job
        // IDs. Never let a matching title or temporary preview stand for one.
        const playableFilm={...build.playableFilm,sourceRenders:[],storyReview:link(take,review)};
        return insertRevision(p,{label,destination:'browser',
          notes:'Story lab · '+scene.title+' · Take '+version+'. Check both choices and the ending when you wait.'},
          null,null,{...build,playableFilm});
      });
    }
  };
}

function cutsFor({scene,location}){
  const full=filmPlan(scene,location);
  const {handoff,frames}=full,total=2*frames-handoff;
  return [
    {plan:full,range:{start:0,end:handoff,offset:0,total}},
    ...['left','right'].map((branch,i)=>({
      plan:scene.film===branch?full:filmPlan({...scene,film:branch},location),
      range:{start:handoff,end:frames,offset:handoff+i*(frames-handoff),total}
    }))
  ];
}

function graphFor(scene,previews,cuts){
  const route=(label,next)=>({label,next});
  const graph={title:scene.title,opening:'s1',scenes:[
    {id:'s1',renderId:previews[0].id,label:'Opening',
      choices:[route(scene.left,'s2'),route(scene.right,'s3')],
      timing:{mode:'after',seconds:5,next:scene.film==='left'?'s2':'s3'}},
    {id:'s2',renderId:previews[1].id,label:scene.left,choices:[]},
    {id:'s3',renderId:previews[2].id,label:scene.right,choices:[]}
  ]};
  // Only the text visible on the picture and the audience's recovery cue
  // can be repeated by the player. Keep the private manuscript out.
  graph.scenes.forEach((node,i)=>{
    const {plan,range}=cuts[i];
    const cues=plan.shots.filter(shot=>shot.start>=range.start&&shot.end<=range.end)
      .map(({start,line,clue})=>({start:start-range.start,line,clue}));
    node.pictureText={fps:plan.fps,cues,...(i===0&&{afterSkip:scene.reminder})};
  });
  validateFilm(graph);
  return graph;
}

// Only the three checked clips and the existing playable film player enter
// the build. Do not overwrite a film draft or retain another copy of each MP4.
export async function makeStoryMovie({take,filmPrinter,webBuilds,check,save}){
  const work=await mkdtemp(join(tmpdir(),'gb-story-movie-'));
  try{
    const reviewMedia=createReviewMedia({storageDirectory:work}),previews=[];
    const cuts=cutsFor(take);
    for(const {plan,range} of cuts){
      check();
      const preview=await filmPrinter.print({key:take.id+'/playable',plan,range,check,save:async(file,report)=>{
        check();
        if(report.version!==1||report.status!=='verified'||!report.closed||report.stamp!==filmStamp(plan)||
          report.start!==range.start||report.end!==range.end||report.branch!==plan.branch||
          report.fps!==plan.fps||report.frames!==range.end-range.start)
          throw new StudioError('Check the picture and timing for each part of the movie.',409);
        const copy=await reviewMedia.retainRender(file.path);
        if(copy.size!==report.bytes)throw new StudioError('A clip changed during rendering.',409);
        return copy;
      }});
      previews.push(preview);
    }
    check();
    const graph=graphFor(take.scene,previews,cuts);
    const renders=new Map(previews.map(preview=>[preview.id,{id:preview.id,preview}]));
    return await assemblePlayableFilm({graph,renders},{webBuilds,reviewMedia},async build=>{
      await webBuilds.verify(build);
      check();
      return save(build);
    });
  }finally{
    await rm(work,{recursive:true,force:true,maxRetries:3});
  }
}
