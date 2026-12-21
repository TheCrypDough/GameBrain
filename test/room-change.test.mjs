import assert from 'node:assert/strict';
import test from 'node:test';
import { openStudio } from '../src/studio-store.mjs';
import { studioWorkReview } from '../src/creative-review.mjs';
import { addProp,findItem,layout } from '../src/rooms/plan.mjs';
import { observatory } from '../src/rooms/practice.mjs';
import { requestWidth,tryWidth,verifyWidth,compare } from '../src/rooms/correction.mjs';

const practice=()=>{
  const plan=layout(observatory());
  plan.name='Private room';
  plan.source='Never leave this residential site';
  return plan;
};
const settings={time:'afternoon',coast:true,quality:'full',focus:'auto'};
function job(plan,w=1.98){
  return {...settings,target:plan.props.find(p=>p.kind==='table').id,width:w};
}
test('the local command accepts one unambiguous width instruction or an absolute measurement',()=>{
  for(const [words,metres] of [['Make this 20% wider',1.8],['20% narrower',1.2],
    ['Make this 20 cm wider.',1.7],['width 2.1 m',2.1],['190cm',1.9],['Set width to 1.7 metres',1.7]])
    assert.equal(requestWidth(words,1.5),metres);
  for(const words of ['','wide','+40','move it north','make it wider and 22% taller',
    '3m and 4m','2 m; run','500% narrower','make everything 20% wider','999999999m','NaN'])
    assert.throws(()=>requestWidth(words,1.5));
});
test('a selected rotated table changes only across its width. Detect any collateral movement',()=>{
  const a=practice(),job1=job(a);
  const {next,kind,oldWidth}=tryWidth(a,job1);
  assert.equal(kind,'Table');
  assert.equal(oldWidth,1.8);
  assert.equal(next.props.find(p=>p.kind==='table').width,1.98);
  assert.deepEqual(a,practice());
  assert.ok(verifyWidth(a,next,job1));
  for(const edit of [v=>v.props.find(p=>p.kind==='table').angle=3,v=>v.props[2].width+=.01,v=>v.props.find(p=>p.kind==='table').at[0]+=.03,
      v=>v.stops[1].fov=54,v=>v.source='edited',v=>v.walls.reverse(),v=>v.props.find(p=>p.kind==='table').width=1.68]){
    const bad=structuredClone(next);edit(bad);assert.throws(()=>verifyWidth(a,bad,job1));
  }
  assert.throws(()=>tryWidth(a,{...job1,width:1.8}));
  assert.throws(()=>tryWidth(a,{...job1,target:'__proto__'}));
});
test('widen a door to recover the original path. Reject a new pinch point or a collision with a sibling',()=>{
  const before=practice(),o=before.walls[0].openings.find(o=>o.kind==='door');
  const proposal={...settings,target:o.id,width:2};
  o.width=.43;
  const test=compare(before,proposal);
  assert.ok(test.from.walkHit);
  assert.equal(test.to.walkHit,null);
  assert.deepEqual(test.blockers,[]);
  assert.equal(findItem(test.next,o.id).item.center,o.center);
  const narrow=compare(test.next,{...proposal,width:.42});
  assert.ok(narrow.blockers.length);
  assert.throws(()=>compare(before,{...proposal,width:7}));
  const desk=before.props.find(p=>p.kind==='table');
  addProp(before,'block',[desk.at[0],desk.at[1]-1.62]);
  assert.match(compare(before,job(before,2.79)).blockers.join(' '),/overlap/i);
});
function setup(t){
  const store=openStudio(':memory:');t.after(()=>store.close());
  const project=media=>store.createProject({title:'Example',creator:'Studio',description:'A film',media});
  const p=project('game'),other=project('film');
  const rooms=store.library.places.rooms,plan=practice(),space='design';
  const first=rooms.save(p,space,'',JSON.stringify(plan));
  return {store,p,other,rooms,plan,space,first,changes:rooms.changes};
}
test('private comparison, bounded crew brief, exactly one decision and a reversible revision use the same source',t=>{
  const {store,p,other,rooms,plan,space,first,changes}=setup(t);
  const id=changes.propose(p,space,first.id,job(plan));
  assert.equal(changes.propose(p,space,first.id,job(plan)),id);
  assert.equal(rooms.latest(p,space).id,first.id);
  assert.equal(changes.open(p,id).source.id,first.id);
  assert.throws(()=>changes.open(other,id));
  assert.throws(()=>changes.open(p,id,'another'));
  const review=studioWorkReview(store,p,'layout.'+id);
  assert.doesNotMatch(JSON.stringify(review),/Never leave|Private room|2[.]65|[.]95 N/);
  assert.match(review.question,/1.8 m.*1.98 m/);
  assert.ok(review.crew.includes('level-designer')&&review.crew.includes('unreal-specialist'));
  assert.throws(()=>changes.decide(p,space,id,'keep',false));
  changes.decide(p,space,id,'keep',true);
  changes.decide(p,space,id,'keep',true);
  assert.throws(()=>changes.decide(p,space,id,'reject',true));
  const after=rooms.latest(p,space);
  assert.equal(after.revision,2);
  verifyWidth(plan,after.plan,job(plan));
  changes.decide(p,space,id,'revert',true);
  const restored=rooms.latest(p,space);
  assert.equal(restored.revision,3);assert.deepEqual(restored.plan,plan);
  assert.equal(changes.open(p,id).reverted,restored.id);
  assert.equal(changes.open(p,id).result,after.id);
  assert.equal(changes.history(p,space).length,1);
});
test('a stale experiment cannot overwrite another save, resurrect a rejection or undo later work',t=>{
  const {p,rooms,plan,space,first,changes}=setup(t);
  const a=changes.propose(p,space,first.id,job(plan));
  const b=changes.propose(p,space,first.id,job(plan,1.87));
  const c=changes.propose(p,space,first.id,job(plan,1.72));
  changes.decide(p,space,c,'reject',false);
  assert.throws(()=>changes.decide(p,space,c,'keep',true));
  changes.decide(p,space,a,'keep',true);
  assert.throws(()=>changes.decide(p,space,b,'keep',true),/newer|changed/i);
  assert.throws(()=>changes.propose(p,space,first.id,job(plan,1.81)));
  rooms.save(p,space,rooms.latest(p,space).id,JSON.stringify({...plan,name:'Next copy'}));
  assert.throws(()=>changes.decide(p,space,a,'revert',true));
  assert.equal(rooms.latest(p,space).plan.name,'Next copy');
});

test('the store rechecks a bad doorway and rejects overlapping props even when checked by the caller',t=>{
  const {rooms,p,space,first,changes}=setup(t);
  for(const proposal of [{...settings,target:'o1',width:.42},{...settings,target:'p6',width:4}]){
    const id=changes.propose(p,space,first.id,proposal);
    assert.ok(changes.open(p,id).blockers.length);
    assert.throws(()=>changes.decide(p,space,id,'keep',true),/overlap|route/);
    assert.equal(rooms.latest(p,space).revision,1);
  }
  for(const invalid of [{focus:288},{quality:'random'},{target:'nothing'},{focus:'walk'},{width:'9'}])
    assert.throws(()=>changes.propose(p,space,first.id,{...job(first.plan),...invalid}));
});

test('an earlier obstruction cannot hide a new obstruction on the standing or camera route',t=>{
  const {rooms,p,space,first,changes}=setup(t);
  for(const height of [3,.4]){
    const plan=layout({...practice(),walls:[{...practice().walls[0],a:[-2,0],b:[2,0],height:1,openings:[]}],
      stops:[-5,5].map(north=>({east:0,north,heading:0,height,pitch:0,seconds:2,fov:65})),props:[],floors:[]});
    const bench=addProp(plan,'bench',[1.5,3]);
    bench.width=1;bench.height=.5;
    const proposed={...settings,target:bench.id,width:3};
    const trial=compare(plan,proposed);
    assert.deepEqual(trial.from.walkHit,trial.to.walkHit);
    assert.ok(trial.from.walkHit);
    assert.match(trial.blockers.join(' '),/standing route/i);
    if(height<1)assert.match(trial.blockers.join(' '),/camera/i);
    const prior=rooms.latest(p,space)||first;
    const source=rooms.save(p,space,prior.id,JSON.stringify(plan));
    const id=changes.propose(p,space,source.id,proposed);
    assert.throws(()=>changes.decide(p,space,id,'keep',true),/route/);
    assert.equal(rooms.latest(p,space).id,source.id);
  }
});

const cue=()=>({mode:'after',angle:'film',frame:168,split:50,tint:false,topic:'framing',
  note:'Personal direction </textarea> never send',strokes:[[[612,217],[2100,1435]],[[956,1300]]]});

test('a sketch follows one exact shot, change and version through a decision, restore and crew handoff',t=>{
  const {p,other,first,changes,rooms,space,store,plan}=setup(t);
  const trial=changes.propose(p,space,first.id,job(plan));
  const saved=rooms.marks.save(p,space,trial,cue());
  assert.equal(rooms.marks.save(p,space,trial,cue()).id,saved.id);
  assert.equal(saved.record.frame,168);
  assert.equal(rooms.marks.comparison(p,space,trial).marks.length,1);
  assert.throws(()=>rooms.marks.save(other,space,trial,cue()));
  assert.throws(()=>rooms.marks.save(p,'wrong',trial,cue()));
  const subject='markup.'+saved.id;
  const draft=studioWorkReview(store,p,subject);
  assert.throws(()=>studioWorkReview(store,other,subject));
  assert.match(draft.question,/frame 169.*168/i);
  assert.match(draft.question,/upper left/i);
  assert.match(draft.question,/framing/i);
  // IDs can contain the same digits as a private stroke. Check each exact
  // reference separately and search all remaining fields for leaked details.
  const {subject:reference,link,...text}=draft;
  assert.equal(reference,subject);
  assert.doesNotMatch(JSON.stringify(text),/Personal|textarea|Never leave|612|1435|2\.65|Private room/);
  assert.deepEqual(draft.crew,['blender-camera-and-shots-specialist','level-designer','unreal-specialist','performance-qa-specialist']);
  assert.equal(link,'/places/design/layout/change/'+trial+'#mark-'+saved.id);
  assert.equal(draft.version,1);
  assert.equal(changes.open(p,trial).choice,null);
  changes.decide(p,space,trial,'keep',true);
  changes.decide(p,space,trial,'revert',true);
  assert.equal(rooms.latest(p,space).revision,3);
  assert.deepEqual(studioWorkReview(store,p,subject),draft);
  assert.deepEqual(rooms.marks.comparison(p,space,trial).marks[0],saved);
});

test('annotations reject mismatched views, oversized strokes, new fields and invalid frame positions',t=>{
  const {p,first,changes,rooms,space,plan}=setup(t);
  const trial=changes.propose(p,space,first.id,job(plan));
  for(const invalid of [{frame:-1},{frame:288},{frame:.2},{frame:null},{angle:'start'},{mode:'plan'},
    {mode:'badge'},{tint:'false'},{topic:'secret'},{split:1.5},{split:101},{strokes:[]},{strokes:[[]]},
    {strokes:[[[0,NaN]]]},{strokes:[[[2,-1]]]},{strokes:[[[0,10001]]]},{strokes:[[[222,100,200]]]},
    {strokes:[Array(1025).fill([0,0])]},{strokes:Array(25).fill([[1,1]])},{note:'x'.repeat(401)},
    {note:'no\u0001control'},{photo:'url'},{note:null}])
    assert.throws(()=>rooms.marks.save(p,space,trial,{...cue(),...invalid}));
  assert.equal(rooms.marks.comparison(p,space,trial).marks.length,0);
  const a={...cue(),mode:'plan',angle:'submitted',frame:null,note:''};
  assert.equal(rooms.marks.save(p,space,trial,a).record.mode,'plan');
  assert.throws(()=>rooms.marks.save(p,space,trial,{...a,tint:true}));
});
