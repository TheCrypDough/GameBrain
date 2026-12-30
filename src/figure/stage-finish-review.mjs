import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {stageStyles,stageProfile,finishOnly,shotStyle,finishKey,finishName,surfaceModes} from './stage-style.mjs';
import {frameAt,stageTime,lights,readStage} from './stage.mjs';
import {finishAsks,finishVote,finishDifferences} from './stage-finish-exercise.mjs';

const uuid=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id);
const topic={shape:'silhouette',surface:'material detail',motion:'motion readability'};
const project=/^p([1-9]\d{0,9})-(100|[1-9]?\d)-([a-z]+)$/u;
function valid(key){
  const saved=project.exec(key);
  return key==='natural'||key==='current'||Object.hasOwn(stageStyles,key)||!!saved&&Object.hasOwn(surfaceModes,saved[3]);
}
function requireChoice(ok,status=400){
  if(!ok)throw new StudioError('Open two different finishes on a frame of the original saved scene.',status);
}
export function finishTrial(subject){
  requireChoice(typeof subject==='string'&&subject.length<170);
  const [type,take,id,f,lesson,a,b,...extra]=subject.split('.');
  requireChoice(type==='finish'&&uuid(take)&&uuid(id)&&/^(?:0|[1-9]\d{0,2})$/u.test(f)&&
    Object.hasOwn(topic,lesson)&&valid(a)&&valid(b)&&a!==b&&!extra.length);
  return {take,id,frame:Number(f),lesson,a,b};
}
export function finishReturn(subject,post){
  const {take,id}=finishTrial(subject);
  const query=new URLSearchParams({finish:subject});
  if(post)query.set('discussion',post);
  return '/actors/'+take+'/stage/'+id+'?'+query+'#finish-team';
}
function describe(look){
  if(!look?.mix)return 'Original light, no color treatment.';
  const {grade,palette,texture,mix}=look;
  return finishName(look)+', '+mix+'% strength, '+surfaceModes[texture]+'. '+
    'Exposure '+grade.light+', contrast '+grade.contrast+', saturation '+grade.color+'%, warmth '+grade.warmth+
    ', tint '+grade.tint+'%, cel '+grade.bands+'%, ink '+grade.ink+'%, glow '+grade.glow+'%, grain '+grade.grain+'%, pixel size '+grade.grid+'. '+
    'Palette '+palette.join(' ')+'.';
}

// Resolve the grade from this project's immutable scene and look history.
// Only bounded surface and strength controls travel with a version.
// Browser-supplied names, arbitrary grade settings and pixels are never inputs.
function resolve(db,p,subject){
  const trial=finishTrial(subject),{take,id,frame,a,b}=trial;
  const row=db.prepare(`SELECT s.number AS version,s.settings,s.partner FROM performance_scene s
    JOIN figure_take t ON s.take=t.id WHERE t.project_id=? AND t.id=? AND s.id=?`).get(p,take,id);
  requireChoice(row,404);
  const plan=readStage(JSON.parse(row.settings),!!row.partner);
  requireChoice(frame<stageTime(plan).frames&&plan.set!=='key');
  const {shot,interval,local}=frameAt(plan,frame);
  function look(key){
    if(key==='current')return finishOnly(shotStyle(plan,shot));
    if(key==='natural')return null;
    if(Object.hasOwn(stageStyles,key))return finishOnly(stageProfile(key));
    const [,v,strength,texture]=project.exec(key),version=Number(v);
    const saved=db.prepare('SELECT id,definition FROM project_look WHERE project_id=? AND version=?').get(p,version);
    requireChoice(saved,404);
    const base=stageProfile('project',{version,id:saved.id,look:JSON.parse(saved.definition)});
    return finishOnly({...base,mix:Number(strength),texture});
  }
  const left=look(a),right=look(b);
  requireChoice(finishKey(left)!==finishKey(right));
  return {...trial,version:row.version,index:interval.index,local,light:lights[plan.light],step:plan.style?.step??1,left,right};
}

export function finishHistory(db,p,take,id){
  const prefix='finish.'+take+'.'+id+'.';
  const items=db.prepare(`SELECT subject,max(rowid) AS last FROM creative_discussion
    WHERE project_id=? AND subject GLOB ? GROUP BY subject ORDER BY last DESC LIMIT 8`).all(p,prefix+'*');
  return items.map(({subject})=>{
    const {frame,lesson}=finishTrial(subject);
    return {link:finishReturn(subject),name:'Frame '+(frame+1)+' · '+topic[lesson]};
  });
}

export function finishDiscussion(db,p,subject,token){
  const test=resolve(db,p,subject);
  const post=discussionFor(db,p,subject,test.version,token);
  if(post)for(const reply of post.replies)reply.vote=finishVote(reply,finishDifferences(test.left,test.right));
  return {...test,subject,post};
}

export const finishReview={
  label:'Compare finishes',
  reference(db,p,subject){return {version:resolve(db,p,subject).version};},
  view(store,p,subject){
    const test=store.stageDirection.finishes(p,subject);
    const {index,frame,lesson,version,light,step,left,right}=test;
    const title='Shot '+(index+1)+' · Frame '+(frame+1);
    const assembly=[title+' · Check '+topic[lesson]+'. Same camera · '+light+' · '+24/step+' poses/s.',
      'A · '+describe(left),'B · '+describe(right)];
    const standard=reviewQuestions([...assembly,'Only settings are attached. Which finish would you try first, and how would you test it?'],finishAsks);
    standard.parts.finish=finishDifferences(left,right);
    return {title,version,assembly,...standard,link:finishReturn(subject),reopen:'Compare on this frame',
      disclosure:'The team receives the two treatments and frame settings. No images, cast, project notes or files are included. Try the advice before keeping a change.'};
  }
};
