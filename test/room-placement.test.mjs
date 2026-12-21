import test from 'node:test';
import assert from 'node:assert/strict';
import { openStudio } from '../src/studio-store.mjs';
import { studioWorkReview } from '../src/creative-review.mjs';
import { encodeGlbDocument } from '../src/glb-model.mjs';
import { observatory } from '../src/rooms/practice.mjs';
import { empty,addProp,layout } from '../src/rooms/plan.mjs';
import { stampProps,fromBlender } from '../src/rooms/prop-source.mjs';
import { placementFromGlb } from '../src/rooms/prop-file.mjs';
import { requestMove,compare,verifyChange } from '../src/rooms/correction.mjs';

const defaults={focus:'auto',time:'afternoon',quality:'full',coast:false};
function setup(t){
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const p=store.createProject({title:'New take',media:'game',description:'A view',creator:'Maker'});
  const rooms=store.library.places.rooms;
  const plan=observatory();
  plan.name='A confidential project';
  plan.props[2].id='prop-with-private-id';
  const src=rooms.save(p,'design','',JSON.stringify(plan));
  const stamps=stampProps(src);
  const back={name:'bench-1',stamp:stamps['bench-1'],east:-2.7,north:2.35,turn:15};
  function propose(fields,options={}){
    return rooms.changes.propose(p,'design',src.id,{...defaults,fromBlender:{...back,...fields},...options});
  }
  return {store,p,rooms,src,stamps,back,propose};
}

function file(node={},options={}){
  const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],meshes:[{primitives:[{}]}],
    nodes:[{mesh:0,translation:[-2.6999998092651367,0,-2.3499999046325684],
      rotation:[0,.13052619993686676,0,.9914448857307434],name:'bench-1',
      extras:{gamebrain_part:'bench-1',gamebrain_set:'a'.repeat(64),memo:'local only'},...node}],
    buffers:[{byteLength:4}],...options};
  return new File([encodeGlbDocument(doc,Buffer.alloc(4))],'private-selected.glb');
}

test('only a single, tagged, upright glTF root yields a placement and no artist metadata',async()=>{
  const v=await placementFromGlb(file());
  assert.deepEqual(v,{name:'bench-1',stamp:'a'.repeat(64),east:-2.7,north:2.35,turn:15});
  const other=await placementFromGlb(file({translation:undefined,rotation:undefined}));
  assert.deepEqual(other,{...v,east:0,north:0,turn:0});
  for(const node of [{extras:{}},{translation:[3,.5,1]},{translation:['3',0,1]},{name:'bench-2'},
    {matrix:[]},{scale:[1,2,1]},{rotation:[1,0,0,0]},{rotation:[0,1,0,.4]},
    {rotation:[0,0,0,0]},{children:[1]},{mesh:2},{translation:[0,0,512]}])
    await assert.rejects(placementFromGlb(file(node)));
  for(const extra of [{scene:1},{scenes:[{nodes:[0,1]}]},{animations:[{}]},{nodes:[{},{}]},
    {buffers:[{byteLength:0}]},{buffers:[{uri:'https://example.org/',byteLength:4}]},
    {buffers:[{byteLength:5}]},{asset:{version:'1.0'}}])
    await assert.rejects(placementFromGlb(file({},extra)));
  const source=file();
  await assert.rejects(placementFromGlb(source.slice(0,source.size-1)));
  await assert.rejects(placementFromGlb(new Blob(['Not a model'])));
  const header=new Uint8Array(await source.slice(0,20).arrayBuffer());
  new DataView(header.buffer).setUint32(12,0xfffffff0,true);
  await assert.rejects(placementFromGlb(new Blob([header,source.slice(20)])));
});

test('keep just the placement, preserve the whole camera and return to the original with a new revision',t=>{
  const {store,p,rooms,src,back,propose}=setup(t);
  const {changes}=rooms;
  const id=propose({}, {focus:37});
  assert.equal(propose({}, {focus:37}),id);
  const trial=changes.open(p,id);
  assert.deepEqual(trial.blockers,[]);
  assert.equal(trial.job.target,'prop-with-private-id');
  assert.equal(trial.job.focus,37);
  assert.equal(trial.kind,'Bench');
  const expected=structuredClone(src.plan);
  expected.props[2].at=[-2.7,2.35];expected.props[2].angle=105;
  assert.deepEqual(trial.next,expected);
  assert.ok(verifyChange(src.plan,trial.next,trial.job));
  const changed=structuredClone(expected);changed.props[1].width+=1;
  assert.throws(()=>verifyChange(src.plan,changed,trial.job));
  assert.equal(rooms.latest(p,'design').id,src.id);
  const review=studioWorkReview(store,p,'layout.'+id);
  assert.match(review.question,/placement/iu);
  assert.ok(review.crew.includes('blender-build-specialist'));
  assert.doesNotMatch(JSON.stringify(review),/confidential|prop-with-private-id|2\.35|-2\.7|width only/iu);
  assert.ok(!JSON.stringify(review).includes(back.stamp));
  const mark=rooms.marks.save(p,'design',id,{mode:'split',angle:'film',frame:37,split:8,tint:false,
    topic:'framing',note:'Unshared opinion about the flowers',strokes:[[[742,3025],[1835,3075]]]});
  const subject='markup.'+mark.id,draft=studioWorkReview(store,p,subject);
  assert.match(draft.question,/frame 38/iu);
  assert.match(draft.question,/proposed placement/iu);
  assert.equal(draft.link,'/places/design/layout/change/'+id+'#mark-'+mark.id);
  assert.doesNotMatch(JSON.stringify(draft),/Unshared|flowers|private-id|-2\.7|2\.35|widths/iu);
  assert.ok(!JSON.stringify(draft).includes(back.stamp));
  assert.throws(()=>changes.decide(p,'design',id,'keep',false));
  changes.decide(p,'design',id,'keep',true);
  assert.deepEqual(rooms.latest(p,'design').plan,expected);
  changes.decide(p,'design',id,'revert',true);
  const restored=rooms.latest(p,'design');
  assert.equal(restored.revision,3);
  assert.equal(restored.sha256,src.sha256);
  assert.deepEqual(studioWorkReview(store,p,subject),draft);
  assert.throws(()=>changes.propose(p,'design',restored.id,{...defaults,fromBlender:back}),/version|export/i);
});

test('a rehearsal cannot move a different part or carry other edits into the saved project',t=>{
  const {p,rooms,src,back,stamps,propose}=setup(t);
  assert.equal(Object.keys(stamps).length,16);
  assert.equal(new Set(Object.values(stamps)).size,16);
  assert.doesNotMatch(JSON.stringify(stamps),/prop-with-private-id|confidential/iu);
  assert.ok(!JSON.stringify(stamps).includes(src.id));
  for(const edit of [{stamp:'a'.repeat(64)},{name:'bench-2'},{name:'wall-1'},{east:501},{turn:'80'},
    {turn:361},{north:null},{width:4},{target:'p2'},{east:-2.85,north:2.25,turn:0}])
    assert.throws(()=>propose(edit));
  for(const fields of [{width:1},{target:'p1'},{placement:{at:[0,0],angle:90}},{focus:288}])
    assert.throws(()=>propose({},fields));
  assert.throws(()=>rooms.changes.propose(p,'design',src.id,{...defaults,target:src.plan.props[2].id,
    placement:{at:[-2,2],angle:0}}));
  for(const [at,pattern] of [[[2.65,2.8],/overlap/i],[[0,2.5],/standing/i],[[0,0],/Clear both sides/i]]){
    const id=propose({east:at[0],north:at[1],turn:0});
    const blocked=rooms.changes.open(p,id);
    assert.match(blocked.blockers.join(' '),pattern);
    assert.throws(()=>rooms.changes.decide(p,'design',id,'keep',true));
    rooms.changes.decide(p,'design',id,'reject',false);
  }
  const same=fromBlender(src,{...defaults,fromBlender:{...back,east:-2.85,north:2.25,turn:90}});
  assert.equal(same.placement.angle,180);
  assert.deepEqual(same.placement.at,src.plan.props[2].at);
  assert.equal(rooms.latest(p,'design').id,src.id);
});

test('a turn in place can block both the moving camera and a standing player between camera marks',()=>{
  const plan=empty();
  const prop=addProp(plan,'cabinet',[.69,0]);prop.angle=90;
  plan.stops=[-2,2].map(north=>({east:0,north,heading:0,pitch:0,height:1.35,fov:60,seconds:1}));
  const trial=compare(layout(plan),{...defaults,target:prop.id,placement:{at:prop.at,angle:0}});
  assert.equal(trial.from.walkHit,null);
  assert.match(trial.blockers.join(' '),/standing/i);
  assert.match(trial.blockers.join(' '),/camera/i);
});

test('direct one move in a held shot, bind it to the current layout and reuse the review of the same Blender pose',t=>{
  const {store,p,rooms,src,propose}=setup(t);
  const plan=src.plan,target=plan.props[2].id;
  const phrase='Move it 15 cm east, 10 cm north and turn 15° left.';
  const ask={...defaults,focus:37,target,move:requestMove(phrase)};
  assert.deepEqual(ask.move,{east:.15,north:.1,turn:15});
  const send=(change={})=>rooms.changes.propose(p,'design',src.id,{...ask,...change});
  const id=send();
  assert.equal(id,propose({},{focus:37}));
  const trial=rooms.changes.open(p,id);
  assert.equal(trial.job.target,target);
  assert.equal(trial.job.focus,37);
  assert.deepEqual(trial.job.placement,{at:[-2.7,2.35],angle:105});
  assert.equal(trial.job.move,undefined);
  const review=studioWorkReview(store,p,'layout.'+id);
  assert.match(review.question,/Frame 38/);
  assert.doesNotMatch(review.question,/move it|east|north|private-id|-2\.7|2\.35/iu);
  assert.equal(rooms.latest(p,'design').revision,1);
  for(const bad of [{target:'wall-1'},{target:plan.walls[0].openings[0].id},{focus:'auto'},{focus:288},
    {focus:-1},{focus:'37'},{width:1},{placement:{}},{camera:{}},{fromBlender:{}},{move:0},{move:{}},
    ...[{extra:2},{east:'25'},{north:NaN},{turn:181},{north:Infinity},{east:600},{east:0,north:0,turn:0}]
      .map(v=>({move:{...ask.move,...v}}))])assert.throws(()=>send(bad));
  const block=send({move:requestMove('2.85 m east, 2.25 m south')});
  assert.match(rooms.changes.open(p,block).blockers.join(' '),/Clear both sides/);
  assert.throws(()=>rooms.changes.decide(p,'design',block,'keep',true));
  rooms.changes.decide(p,'design',id,'keep',true);
  assert.throws(()=>send(),/newer/);
  assert.deepEqual(rooms.latest(p,'design').plan,trial.next);
  rooms.changes.decide(p,'design',id,'revert',true);
  assert.deepEqual(rooms.latest(p,'design').plan,plan);
});

test('read a complete floor direction or leave the prop alone',()=>{
  const read=requestMove;
  assert.deepEqual(read('Shift 1.5 metres west, 25 CENTIMETERS south, rotate 90 degrees right'),
    {east:-1.5,north:-.25,turn:-90});
  assert.deepEqual(read('15° left'),{east:0,north:0,turn:15});
  assert.deepEqual(read('turn it right 15 degrees , move it 20 cm to the south'),{east:0,north:-.2,turn:-15});
  assert.deepEqual(read('0.2m north and turn it 180 deg right'),{east:0,north:.2,turn:-180});
  assert.deepEqual(read('10cm west'),{east:-.1,north:0,turn:0});
  for(const text of ['','1 m','move 100 left','20% wider','left','ten centimetres west',
    '20 cm north, 5 cm north','5 cm south, 1 m north','20° right, 45° left','15° left, make the door wider',
    '20 cm east and','2m south, 1m east, 15° left,','5 cm east or 5 cm west','1 cm left',
    '-1m east','0 cm east','501 m north','1000° left','181° left',{},null,' '.repeat(121)+'15° left'])
    assert.throws(()=>read(text),/amount/);
});

test('frame a matched detail at the edge, drop a stray sample and decline an invisible change',async()=>{
  const {changedArea}=await import('../src/rooms/closeup.mjs');
  const w=192,h=108;
  const before=new Uint8ClampedArray(w*h*4),after=before.slice();
  const region=()=>changedArea(before,after,w,h);
  const paint=(x,y)=>{after[(y*w+x)*4]=150;};
  assert.equal(region(),null);
  paint(165,3);
  assert.equal(region(),null);
  for(let i=0;i<10;i++)for(let j=0;j<10;j++)paint(i,h-j-1);
  const {x,y,size,split}=region();
  assert.equal(x,0);
  assert.equal(y+size,1);
  assert.ok(size<.25&&split>=3&&split<10);
  after.fill(190);
  assert.deepEqual(region(),{x:0,y:0,size:1,split:50});
});
