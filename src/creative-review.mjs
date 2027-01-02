import { StudioError } from './studio-fields.mjs';
import { firstContact } from './splats/foot.mjs';
import { preview as splatPreview } from './splats/plan.mjs';
import { productionReview } from './production/review.mjs';
import {leadReview,leadKey} from './production/starter-lead.mjs';
import {starterReview,starterKey} from './production/starter-crew.mjs';
import {choiceReview} from './production/choice-review.mjs';
import {choiceKey} from './production/choice-meeting.mjs';
import {pitchReference} from './production/audience-review.mjs';
import {observationReference} from './production/improve.mjs';
import {coverReview,feedbackReview} from './covers/crew.mjs';
import { frameReview } from './frame-notes/crew.mjs';
import {retestReview} from './review-copy/retest.mjs';
import {landingReview,landingKey} from './landscape/landing-review.mjs';
import {routeReview,routeKey} from './rooms/route-review.mjs';
import {shootKey,shootReview} from './register/shoot-review.mjs';
import {breakdownKey,breakdownReview} from './screenplay/breakdown-review.mjs';
import {continuityReview} from './register/continuity-review.mjs';
import {stageReview} from './worlds/set-crew.mjs';
import {openingReview} from './worlds/crew.mjs';
import {takeReview} from './register/takes-review.mjs';
import { shotReview } from './shot-review/review.mjs';
import { auditionReview } from './auditions/review.mjs';
import {finishReview,finishTrial} from './figure/stage-finish-review.mjs';
import {actingReview,actingTrial} from './figure/stage-acting-review.mjs';
import {framingReview} from './bloodshot/framing-review.mjs';
import {detailReview} from './bloodshot/detail-review.mjs';
import {draftReview} from './assembly/draft-review.mjs';
import {recutReview} from './assembly/recut-store.mjs';
import {joinReview,joinReturn} from './joins/review.mjs';
import {challengeReview} from './manuscript/challenge.mjs';
import {opinionKey,opinionReview} from './manuscript/opinion.mjs';
import {passageReview} from './screenplay/review.mjs';
import { beatReview } from './story-lab/review.mjs';
import { mixReview,parseMixSubject } from './manuscript/mix-review.mjs';
import { cutReview,parseCutSubject } from './story-lab/cut-review.mjs';
import { transitionReview,parseTransition } from './story-lab/transition.mjs';
import { readerReview } from './story-lab/reader-discussion.mjs';
import { isReaderResponse,readingLink } from './story-lab/first-reader.mjs';
import { harborReview } from './harbor/review.mjs';
import { distanceReview } from './survey/span-review.mjs';
import { newViewReview } from './reconstruction/view-review.mjs';
import { angleReview } from './survey/angle-review.mjs';
import { movieReview } from './rooms/film-review.mjs';
import { blockReview } from './blocks/review.mjs';
import { steamReview } from './steam-review/crew.mjs';
import { layoutReview,markupReview,departmentReview } from './rooms/review.mjs';
import { sheetReview } from './frames/review.mjs';
import {lookReviews} from './look/crew.mjs';
import {revisionRequest} from './workspace/redraft.mjs';
import {workflowReview} from './workspace/store.mjs';

// A private discussion keeps the source version that the creator actually
// opened. Only the generated question is offered for use by the chosen crew.
export const creativeReviewSchema=`
  CREATE TABLE IF NOT EXISTS creative_discussion (
    brief_id TEXT UNIQUE REFERENCES project_brief(id),
    mission_id TEXT UNIQUE REFERENCES mission(id),
    project_id TEXT NOT NULL REFERENCES project(id),
    subject TEXT NOT NULL,
    label TEXT NOT NULL,
    version INTEGER NOT NULL,
    CHECK((brief_id IS NULL) <> (mission_id IS NULL))
  ) STRICT;
`;

const types={
  ...lookReviews,
  retest:retestReview,
  detail:detailReview,
  framing:framingReview,
  connection:challengeReview,
  workflow:workflowReview,redraft:revisionRequest,
  covers:coverReview,
  feedback:feedbackReview,
  notes:frameReview,
  sampler:openingReview,
  staging:stageReview,
  slate:takeReview,
  continuity:continuityReview,
  walk:movieReview,
  angles:angleReview,
  viewpoint:newViewReview,
  span:distanceReview,
  blocks:blockReview,
  steam:steamReview,
  layout:layoutReview,
  departments:departmentReview,
  markup:markupReview,
  splat:{
    label:'Splat camera',
    reference:'SELECT version FROM splat_walk WHERE project_id=? AND id=?',
    view(store,p,id){
      const {version,report,plan}=store.captures.open(p,id);
      const assembly=[`${report.stops.length} stops · ${report.frames} frames · 24 fps`,
        `${report.visible} of ${report.count} splats in the picture set`,
        `${report.contacts} foot cues · peak speed ${report.peak.toFixed(2)} m/s`];
      const climbs=plan.climbs??[];
      const levels=new Set(plan.stops.map(m=>m.level??0));
      const lifts=plan.stops.filter((m,i)=>i&&(m.level??0)!==(plan.stops[i-1].level??0)).length;
      if(lifts)assembly.push(levels.size+' floors · '+lifts+' lift rides · Check walls and view matching on each floor.');
      if(lifts||climbs.length||plan.walls?.length){
        if(climbs.length){
          const sets=climbs.filter(c=>c.steps).length;
          assembly.push(sets+' stair flights · '+(climbs.length-sets)+' smooth slopes');
        }
        const blocked=firstContact(plan,splatPreview(plan));
        if(plan.walls?.length)assembly.push(plan.walls.length+' player wall'+(plan.walls.length===1?'':'s')+' · '+
          (blocked?'first contact at frame '+blocked.frame:'no contact along this camera path'));
        return {title:'Splat camera',version,assembly,
          question:`A private camera pass with a handoff to play.\n${assembly.join('\n')}\nBlender Camera and Shots Specialist, pick a frame to step in. Controls Designer, explain how to check direction on touch and keyboard. Gameplay Designer, ${lifts?'check the departure and arrival separately. Try matching the view from the wrong floor.':climbs.length?'check both directions on the climb and one landing or edge for a sudden change in height.':'propose a route through a doorway and one way to test getting stuck.'} Playability Specialist, compare watching the approach and skipping straight to control. You have timing and counts only. Suggest checks the creator can run. Leave the cut unchanged.`,
          crew:['blender-camera-and-shots-specialist','controls-designer','gameplay-designer','playability-specialist'],
          link:'/splats/'+id,reopen:'Open camera review',
          disclosure:'The draft includes timing, speed, counts and the first contact frame if present. The scan, coordinates, walls, dimensions, names and notes stay private.'};
      }
      return {title:'Splat camera',version,assembly,
        question:`A private Gaussian camera walk.\n${assembly.join('\n')}\nBlender Camera and Shots Specialist, propose a test for a turn or close approach. Lighting Artist, identify a way to check exposure and baked highlights. Performance QA Specialist, suggest a test for missing detail on a phone. Sound Effects Designer, propose one way to check foot cadence against the move. Explain what the creator needs to see or hear. You only have the counts.`,
        crew:['blender-camera-and-shots-specialist','lighting-artist','performance-qa-specialist','sound-effects-designer'],
        link:'/splats/'+id,reopen:'Open camera review',
        disclosure:'The draft includes timing, speed and counts. It leaves out the capture, coordinates, path, names and review notes.'};
    }
  },
  scout:{
    label:'Location scout',
    reference:'SELECT version FROM location_scout WHERE project_id=? AND id=?',
    view(store,p,id){
      const {version,report,counts,triangles}=store.scouts.open(p,id);
      const assembly=[`${report.frames} frames · ${report.blocked} obstructed`,
        `${report.walkable.filter(Boolean).length} of ${report.walkable.length} stops on clear ground`,
        `${triangles} triangles · ${counts.placed} buildings · ${counts.floors+counts.fallback} estimated heights`];
      return {title:'Location scout',version,assembly,
        question:`One private route for a camera and a player.\n${assembly.join('\n')}\nGeospatial Mapping Specialist, identify the most useful alignment check. City Generation Specialist, choose a rooftop or entrance to verify. Blender Camera and Shots Specialist, suggest one framing comparison. Performance QA Specialist, describe the repeat test for movement on a phone. Use only the counts. You have no imagery or location data.`,
        crew:['geospatial-mapping-specialist','city-generation-specialist','blender-camera-and-shots-specialist','performance-qa-specialist'],
        link:'/scout/'+id,reopen:'Open this route',
        disclosure:'Only counts enter the draft. The route, coordinates, project images, services and notes stay out.'};
    }
  },
  street:{
    label:'Street set',
    reference:'SELECT version FROM street_set WHERE project_id=? AND id=?',
    view(store,p,id){
      const {version,checks,config,delta}=store.streets.open(p,id);
      const assembly=[`Road · ${config.width} m wide, bends of ${config.first}, ${config.middle} and ${config.last} m`,
        `Headland · ${config.rise} m rise, ${delta?delta.moved.length+' repositioned buildings':'first layout'}`,
        `Checks · ${checks.shots} clear camera positions, ${checks.lit} pickups, beacon ${checks.arrived?'reached':'missed'}`];
      return {title:'Street set',version,assembly,
        question:`Private 64 m walking route. The lighthouse stays at the end. Three stars, then the beacon. Four shots of 72, 84, 72 and 60 frames at 24 fps.\n${assembly.join('\n')}\nLevel Designer, pick a change for one bend. Texture and Materials Artist, propose a check for visible repetition. Blender Camera and Shots Specialist, name a frame for testing the reveal. Performance QA Specialist, describe the same route on a phone. Use the measurements only. You cannot see the street.`,
        crew:['level-designer','texture-and-materials-artist','blender-camera-and-shots-specialist','performance-qa-specialist'],
        link:'/street/'+id,reopen:'Open street set',
        disclosure:'The question uses layout measurements, shot lengths and checks. Names, images, map coordinates and files stay private.'};
    }
  },
  trailer:{
    label:'Playtest trailer',
    reference:'SELECT 1 AS version FROM playtest_trailer WHERE project_id=? AND id=?',
    view(store,p,id){
      const {plan}=store.trailers.open(p,id);
      const assembly=['01 Opening · 48 frames','02 Gameplay · '+plan.frames+' frames','03 Invitation · 66 frames'];
      const cut=plan.insert;
      const picture=cut?'Cut away for '+cut.length+' frames at gameplay frame '+cut.at+'.':'Uninterrupted gameplay.';
      const sound='Backing track · '+plan.sound+(plan.voice?' with voice.':' without voice.');
      const words=plan.captions?plan.captions.cues.length+(plan.burn?' printed cues.':' optional cues.'):'No captions.';
      return {title:'Playtest trailer',version:1,assembly,
        question:`Private ${plan.format} trailer at 30 fps.\n${assembly.join('\n')}\n${picture} ${sound} ${words}\nTrailer and Shorts Producer, choose one timing change to test. Cutaway and Sequence Planner, say how to protect the decisive action. Audio Mixer, set one listening check. Accessibility QA Specialist, propose a phone test with sound off. You have timing alone. Do not claim to have seen or heard the recording.`,
        crew:['trailer-and-shorts-producer','cutaway-and-sequence-planner','audio-mixer','accessibility-qa-specialist'],
        link:'/playtest-trailers/'+id,reopen:'Open trailer plan',
        disclosure:'Only format, timing, audio choices and caption count enter the proposed question. The copy, captions, filenames and media stay out.'};
    }
  },
  clip:{
    label:'Launch clip',
    reference:'SELECT version FROM motion_board WHERE project_id=? AND id=?',
    view(store,p,id){
      const {plan,version,changes}=store.motion.open(p,id);
      const assembly=[`01 Hook · ${plan.opening} frames`,
        `02 Demonstration · ${plan.demo} frames · count rises at ${plan.rise} and settles at ${plan.settle}`,
        `03 Payoff · ${plan.closing} frames`];
      const changed=changes?'A revision affects shot numbers '+changes.shots.join(', ')+'.':'Initial storyboard.';
      return {title:'Launch clip',version,assembly,
        question:`Private motion storyboard at 24 fps. ${changed}\n${assembly.join('\n')}\nTrailer and Shorts Producer, test one edit for a stronger opening. Storyboard Artist, check reading time and picture hierarchy on a phone. Sound Effects Designer, mark one cue without obscuring a line. Marketing and Audience Lead, propose a way to validate the number and the invitation. No artwork, words or evidence are attached. Avoid inferring any claim.`,
        crew:['trailer-and-shorts-producer','storyboard-artist','sound-effects-designer','marketing-audience-lead'],
        link:'/content/launch-clips/'+id,reopen:'Open launch clip',
        disclosure:'The draft uses timing and changed shot numbers. It leaves out brand art, media, text, figures and private sources.'};
    }
  },
  shots:{
    label:'Shot review',
    reference:`SELECT e.version FROM recording_shots s JOIN recording_edit e ON e.id=s.edit
      WHERE e.project_id=? AND s.id=?`,
    view:(store,p,id)=>shotReview(store,p,id,store.library.edits.shots.owner(p,id))
  },

  audition:{
    label:'Character test',
    reference:'SELECT version FROM actor_pair WHERE project_id=? AND id=?',
    view:(store,project,id)=>auditionReview(store.auditions.open(project,id))
  },
  reading:{
    label:'Character reading',
    reference:`SELECT a.version FROM actor_pair a JOIN actor_reading r ON r.pair=a.id
      WHERE a.project_id=? AND r.id=?`,
    view(store,project,id){
      const reading=store.auditions.reading(project,id);
      return auditionReview(store.auditions.open(project,reading.pairId),reading);
    }
  },
  beat:{
    label:'Story lab',
    reference:'SELECT version FROM beat_take WHERE project_id=? AND id=?',
    view:(store,project,id)=>beatReview(store.storyLab.open(project,id))
  },
  voyage:{
    label:'Shared world',
    reference:`SELECT w.version FROM harbor_world w JOIN harbor_round r ON r.world_id=w.id
      WHERE w.project_id=? AND r.id=? AND r.status IN ('home','flooded')`,
    view:(store,project,id)=>harborReview(store.harbor.round(project,id))
  },
  pitch:{label:'First audience',reference:pitchReference,view:(store,p,id)=>store.production.audience.review(p,id)},
  improve:{label:'Test review',reference:observationReference,view:(store,p,id)=>store.production.improvement(p,id)},
  delivery:{
    label:'Production plan',
    reference:'SELECT p.version FROM production_output o JOIN production_plan p ON p.id=o.plan_id WHERE p.project_id=? AND o.id=?',
    view:(store,project,id)=>productionReview(store.production.output(project,id))
  },
  sheet:{
    label:'Frame sheet',
    reference:'SELECT version FROM frame_sheet WHERE project_id=? AND id=?',
    view:(store,project,id)=>sheetReview(store.library.sheets.open(project,id))
  }
};

function find(subject){
  if(typeof subject==='string'&&subject.startsWith('passlead.')){
    leadKey(subject);
    return {type:leadReview,id:subject};
  }
  if(typeof subject==='string'&&subject.startsWith('starter.')){
    starterKey(subject);
    return {type:starterReview,id:subject};
  }
  if(typeof subject==='string'&&subject.startsWith('landing.'))return {type:landingReview,id:landingKey(subject)};
  if(typeof subject==='string'&&subject.startsWith('route.'))return {type:routeReview,id:routeKey(subject)};
  if(typeof subject==='string'&&subject.startsWith('shoot.'))return {type:shootReview,id:shootKey(subject)};
  if(typeof subject==='string'&&subject.startsWith('breakdown.'))return {type:breakdownReview,id:breakdownKey(subject)};
  if(typeof subject==='string'&&subject.startsWith('variant.')){
    choiceKey(subject);
    return {type:choiceReview,id:subject};
  }
  if(typeof subject==='string'&&/^workflow\.[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.J(?:[1-9]|1[0-6])$/u.test(subject))
    return {type:workflowReview,id:subject.slice('workflow.'.length)};
  if(typeof subject==='string'&&/^redraft\.[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.D[1-6]$/u.test(subject))
    return {type:revisionRequest,id:subject.slice('redraft.'.length)};
  if(typeof subject==='string'&&subject.startsWith('opinion.')){
    opinionKey(subject);
    return {type:opinionReview,id:subject};
  }
  if(typeof subject==='string'&&subject.startsWith('acting.')){
    actingTrial(subject);
    return {type:actingReview,id:subject};
  }
  if(typeof subject==='string'&&subject.startsWith('finish.')){
    finishTrial(subject);
    return {type:finishReview,id:subject};
  }
  if(typeof subject==='string'&&subject.startsWith('draftpair.'))return {type:draftReview,id:subject};
  if(typeof subject==='string'&&subject.startsWith('recut.'))return {type:recutReview,id:subject};
  if(typeof subject==='string'&&subject.startsWith('join.')){
    joinReturn(subject);
    const [,cut,key]=subject.split('.');
    return {type:joinReview,id:{cut,key}};
  }
  if(typeof subject==='string'&&subject.startsWith('script.'))return {type:passageReview,id:subject};
  if(isReaderResponse(subject))return {type:readerReview,id:readingLink(subject)};
  if(typeof subject==='string'&&subject.startsWith('transition.'))return {type:transitionReview,id:parseTransition(subject)};
  if(typeof subject==='string'&&subject.startsWith('mix.'))return {type:mixReview,id:parseMixSubject(subject)};
  if(typeof subject==='string'&&subject.startsWith('cut.'))return {type:cutReview,id:parseCutSubject(subject)};
  const parsed=typeof subject==='string'&&subject.match(/^([a-z]+)[.]([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})$/u);
  if(!parsed||!Object.hasOwn(types,parsed[1]))throw new StudioError('Choose a saved Studio item.');
  return {type:types[parsed[1]],id:parsed[2]};
}
export function studioWorkReview(store,projectId,subject){
  const {type,id}=find(subject);
  return {...type.view(store,projectId,id),subject,heading:type.label};
}
export function attachStudioWork(db,projectId,subject,{brief=null,mission=null,storyLab,firstReaders,chapterReels,content},created=true){
  if(!created){
    const prior=db.prepare('SELECT subject FROM creative_discussion WHERE brief_id=? AND project_id=?').get(brief,projectId);
    if(prior?.subject!==subject)throw new StudioError('Use a new post for a different Studio item.',409);
    return;
  }
  if(subject===undefined)return;
  const {type,id}=find(subject);
  const item=type===recutReview||type===draftReview?type.reference(content,projectId,id):
    type===mixReview||type===cutReview?type.reference(chapterReels,projectId,id,storyLab):
    typeof type.reference==='function'?type.reference(db,projectId,id,storyLab,firstReaders):db.prepare(type.reference).get(projectId,id);
  if(!item)throw new StudioError('Choose a saved version in this project.',404);
  db.prepare('INSERT INTO creative_discussion VALUES (?,?,?,?,?,?)').run(brief,mission,projectId,subject,type.label,item.version);
}

// A review can start as a private direction note or a question to the crew.
// Follow its actual post when the creator replies or asks for a team plan.
// The marker stays in Studio task metadata, outside model messages.
export function isReviewPost(db,projectId,kind,postId){
  if(!postId)return false;
  const brief=kind==='brief';
  let id=postId;
  if(!brief){
    const task=db.prepare(`SELECT t.mission_id,json_extract(t.input,'$.reviewOnly') AS limited
      FROM mission_task t JOIN mission m ON m.id=t.mission_id
      WHERE t.id=? AND m.project_id=?`).get(postId,projectId);
    if(!task)return false;
    if(task.limited===1)return true;
    id=task.mission_id;
  }
  const field=brief?'brief_id':'mission_id';
  // Older posts already have the same version links, even without a marker.
  return !!db.prepare(`SELECT 1 FROM creative_discussion WHERE ${field}=?
    UNION ALL SELECT 1 FROM recording_discussion WHERE ${field}=?
    UNION ALL SELECT 1 FROM reference_discussion WHERE ${field}=?
    UNION ALL SELECT 1 FROM camera_discussion WHERE ${field}=? LIMIT 1`).get(id,id,id,id);
}
