import {StudioError} from '../studio-fields.mjs';
import {discussionFor} from '../story-lab/scene-discussion.mjs';
import {reviewQuestions} from '../review-questions.mjs';
import {frameAt,stageTime,readStage,views,sizes,marks} from './stage.mjs';
import {gestures,actingLabel} from './stage-acting.mjs';
import {actingAsks,actingPick,practiceTakes,intentions} from './stage-acting-exercise.mjs';

const uuid=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u.test(id);
function requireMoment(ok,status=400){
  if(!ok)throw new StudioError('Choose a line and a frame in the original saved scene with a Studio performer.',status);
}
export function actingTrial(subject){
  requireMoment(typeof subject==='string'&&subject.length<128);
  const [kind,take,id,slot,f,intent,...extra]=subject.split('.');
  requireMoment(kind==='acting'&&uuid(take)&&uuid(id)&&/^[ab][2-4]?$/u.test(slot)&&
    /^(?:0|[1-9]\d{0,2})$/u.test(f)&&Object.hasOwn(intentions,intent)&&!extra.length);
  return {take,id,slot,frame:Number(f),intent};
}
export function actingReturn(subject,token){
  const {take,id}=actingTrial(subject);
  const query=new URLSearchParams({acting:subject});
  if(token)query.set('discussion',token);
  return '/actors/'+take+'/stage/'+id+'?'+query+'#acting-team';
}
function resolve(db,p,subject){
  const trial=actingTrial(subject);
  const {take,id,slot,frame,intent}=trial;
  const row=db.prepare(`SELECT s.number AS version,s.settings,s.partner FROM performance_scene s
    JOIN figure_take t ON s.take=t.id WHERE t.project_id=? AND t.id=? AND s.id=?`).get(p,take,id);
  requireMoment(row,404);
  const pair=!!row.partner;
  const plan=readStage(JSON.parse(row.settings),pair);
  const {frames}=stageTime(plan),v=plan.sound?.[slot];
  const side=slot[0],other=side==='a'?'b':'a';
  const speaker=!plan[side].avatar,listener=pair&&!plan[other].avatar;
  requireMoment(v&&frame<frames&&(speaker||listener));
  const {shot,interval}=frameAt(plan,frame);
  const info={intent,speaker,listener,room:frames-1-frame};
  const current=v.beat;
  const assembly=[
    'Goal · '+intentions[intent][0]+'. Frame '+(frame+1)+' of '+frames+' at 24 fps. '+(interval.end-frame)+' frames left in this shot including the accent.',
    'Shot '+(interval.index+1)+' · '+views[shot.view]+' · '+sizes[shot.size]+(pair?' · '+marks[plan.marks]+'.':' · Solo.'),
    'Speaker '+side.toUpperCase()+' · Line '+(slot[1]??1)+' starts at frame '+(v.at+1)+(v.volume?'':' · Muted')+'. '+
      (pair?'Listener '+other.toUpperCase()+'. ':'')+
      (speaker?'':'Speaker has an imported animation. ')+(pair&&!listener?'Listener has an imported animation.':''),
    current&&(current.speakerFace||current.listenerFace)?'Saved acting · '+(actingLabel(current,'speaker')||'None')+' / '+(actingLabel(current,'listener')||'None')+'. Accent at frame '+(v.at+current.offset+1)+'.':
    current?'Saved gestures · '+gestures[current.speaker]+' / '+gestures[current.listener]+'. Accent at frame '+(v.at+current.offset+1)+'.':
      'No gesture has been set on this line.'
  ];
  return {...trial,info,subject,version:row.version,assembly};
}
export function actingHistory(db,p,take,id){
  const prefix='acting.'+take+'.'+id+'.';
  const rows=db.prepare(`SELECT subject,max(rowid) AS last FROM creative_discussion
    WHERE project_id=? AND subject GLOB ? GROUP BY subject ORDER BY last DESC LIMIT 8`).all(p,prefix+'*');
  return rows.map(({subject})=>{
    const {slot,frame,intent}=actingTrial(subject);
    return {link:actingReturn(subject),name:slot.toUpperCase()+' · Frame '+(frame+1)+' · '+intentions[intent][0]};
  });
}
export function actingDiscussion(db,p,subject,token){
  const test=resolve(db,p,subject);
  const post=discussionFor(db,p,subject,test.version,token);
  if(post)for(const r of post.replies)r.pick=actingPick(r,test.info);
  return {...test,post,practice:practiceTakes(test.info)};
}
export const actingReview={
  label:'Direct a performance',
  reference(db,p,subject){return {version:resolve(db,p,subject).version};},
  view(store,p,subject){
    const {version,assembly,info,slot,frame}=store.stageDirection.acting(p,subject);
    const title='Line '+slot.toUpperCase()+' · Frame '+(frame+1);
    const shared=[...assembly,'Only staging and timing are attached. Propose a performance and a way to check it.'];
    const standard=reviewQuestions(shared,actingAsks);
    standard.parts.acting=info;
    return {title,version,assembly,...standard,link:actingReturn(subject),reopen:'Try the gestures',
      disclosure:'The team receives the goal, timing, camera and current directions. Voices, words, pictures and names stay out of this request. You choose what to rehearse.'};
  }
};
