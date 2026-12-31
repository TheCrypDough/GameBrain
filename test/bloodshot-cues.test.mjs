import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packEnvelope,soundEnvelope} from '../src/bloodshot/sound-envelope.mjs';
import {readEnvelope,findRises,timingSheet} from '../src/bloodshot/pulse.mjs';
import {cueReading,listeningPlan,proposedListen} from '../src/bloodshot/listening.mjs';
import {detailExercise,detailTeam} from '../src/bloodshot/detail-review.mjs';
import {correctPath} from '../src/bloodshot/detail-path.mjs';
import {specialistMessageLimit} from '../src/specialist-conversations.mjs';
import {encodedLevels} from '../src/bloodshot/balance.mjs';
import {previewFrames} from '../src/bloodshot/preview.mjs';

test('sound keys cover only the requested frame range and carry no input or CLI payload',async()=>{
  const range={fps:24,frames:5};
  const report={ok:true,rate:'24',start:0,end:5,capped:false,max_error:0,
    input:'/private/filename.mp4',keys:[{at:0,value:0},{at:2,value:1},{at:4,value:0}]};
  const packed=await soundEnvelope(async args=>{
    assert.deepEqual(args.slice(0,9),['project','audio-keys','review.mp4','--rate','24','--from','f0','--to','f5']);
    return report;
  },range,true);
  assert.equal(packed.length,17);
  assert.deepEqual(readEnvelope(packed,5).map(v=>Math.round(v*100)),[0,50,100,50,0]);
  for(const bad of [{rate:24},{ok:false},{end:4},{capped:true},{max_error:.5},{start:1},{keys:[]},
    {keys:[{at:0,value:-1}]},{keys:[{at:1,value:0}]},{keys:[{at:0,value:1},{at:2,value:1}]},
    {keys:[...report.keys,report.keys.at(-1)]}])assert.equal(packEnvelope({...report,...bad},range),undefined);
  assert.equal(await soundEnvelope(()=>{throw Error(report.input);},range,true),'unavailable');
  assert.equal(await soundEnvelope(null,range,false),'silent');
  assert.equal(readEnvelope(packed,6),undefined);
  assert.equal(readEnvelope(packed.slice(0,-1)+'!',5),undefined);
  const flat={...report,keys:[{at:0,value:0}],rate:'60',end:1800};
  const silence=packEnvelope(flat,{fps:60,frames:1800});
  assert.equal(silence.length,4803);
  assert.deepEqual(readEnvelope(silence,1800),Array(1800).fill(0));
  const project={rate:24,clips:[{at:0,duration:10,track:0}]};
  for(const fields of [{cues:'true'},{frameA:'1',frameB:'2'},{mark:'1'},{captions:'include'},{gradeFrame:'2'}])
    assert.throws(()=>previewFrames(project,{first:'1',until:'4',cues:'find',...fields}),/sound cues/);
});

test('sound suggestions favor distinct attacks and the timing sheet keeps the edit clock',()=>{
  const levels=Array(60).fill(0);
  levels[0]=.6;
  levels[11]=.1;
  levels[13]=.3;
  levels[40]=.09;
  assert.deepEqual(findRises(levels,24),[13,40]);
  assert.deepEqual(findRises([.2,.2,.2],30),[]);
  assert.deepEqual(findRises([0,.001,.002],30),[]);
  const sheet=timingSheet(levels,{start:85,fps:24},new Map([[40,'sound'],[36,'control']]));
  assert.deepEqual([sheet.first,sheet.until,sheet.fps],[85,145,24]);
  assert.deepEqual(sheet.cues,[{frame:121,offset:36,kind:'control'},{frame:125,offset:40,kind:'sound'}]);
});


test('an audible cue starts a fixed choice, cutting off at the next picture edit',async()=>{
  const {cueReview}=await import('../src/bloodshot/cue-review.mjs');
  const {cueTrack,cueWindow,cuePath}=await import('../src/bloodshot/cue-track.mjs');
  const range={first:85,until:157,frames:72,fps:24};
  const origin={kind:'cut',id:'test',stamp:'r3',sound:'mix'};
  const inputs={handle:{readFile:async()=>Buffer.from('sample')},current(){},bytes:6,envelope:'v1.test',range,
    project:{size:[1280,720],clips:[{at:0,duration:36},{at:36,duration:113},{at:149,duration:48},{at:123,duration:1,video:false}]}};
  const details={start:async(_,p,o,r,body)=>{
    assert.equal(o.cue,121);
    assert.equal(r.mark,121);
    assert.equal(body,r.proof);
    return {id:'edit',version:1};
  }};
  const run=cueReview({},'p',origin,details);
  const {action}=await run(inputs);
  const receipt=JSON.parse(action);
  assert.deepEqual(receipt.cuts,[64]);
  assert.deepEqual(cueWindow(receipt,range,36,72),[36,63]);
  assert.deepEqual(cueWindow(receipt,range,64,72),[64,71]);
  assert.deepEqual(cueWindow(receipt,range,71,72),[71,71]);
  const span=cueWindow(receipt,range,36,24);
  const path=cuePath(72,span,864,212);
  assert.deepEqual(span,[36,59]);
  assert.deepEqual([path[35],path[36],path[37],path[59],path[60]],
    [null,[864,212,'pin'],[864,212,'bridge'],[864,212,'pin'],null]);
  assert.ok(cueTrack(receipt,range,121).points.every(p=>p===null));
  for(const changed of [{...inputs,bytes:25*1024*1024},{...inputs,envelope:'silent'},{...inputs,range:{...range,frames:145}}])
    assert.deepEqual(await run(changed),{});
  const next=await run({...inputs,envelope:'v1.other'});
  assert.notEqual(JSON.parse(next.action).proof,receipt.proof);
  assert.notEqual(JSON.parse((await cueReview({},'p',{...origin,stamp:'r4'},details)(inputs)).action).proof,receipt.proof);
  for(const cueAt of ['084','1.0',undefined])
    assert.throws(()=>cueReview({cueAt,keep:'{}'},'p',origin,details));
  for(const cueAt of ['84','157'])
    await assert.rejects(cueReview({cueAt,keep:'{}'},'p',origin,details)(inputs),/inside/);
  assert.equal((await cueReview({cueAt:'121',keep:receipt.proof},'p',origin,details)(inputs)).saved.id,'edit');
});

test('listening tests use the saved cut, protect the pins and leave previous choices intact',()=>{
  const track={first:85,frames:72,fps:24,mark:121,points:Array(72).fill(null)};
  const samples=Buffer.alloc(144);
  samples.writeUInt16BE(34000,34*2);
  const keys='v1.'+samples.toString('base64url');
  const reading=cueReading(track,[4,65],keys);
  assert.deepEqual(reading,{from:4,to:64,rise:34});
  assert.equal(cueReading(track,[36,65],keys).rise,undefined);
  assert.equal(cueReading({...track,mark:144},[4,65],keys).rise,undefined);
  track.cueReading=reading;
  const path=track.points.map((_,i)=>i<36||i>59||i===50?null:[124,46,i===36||i===59?'pin':'bridge']);
  const copy={prompt:'a'.repeat(140),found:'b'.repeat(220),missed:'c'.repeat(220)};
  const record={row:{origin:{cue:121,kind:'recording'},copy},path,positions:path,span:[36,59],track};
  const draft=detailTeam(record);
  assert.ok(draft.direction.length+130<=specialistMessageLimit);
  assert.equal(draft.crew.length,8);
  const plan=listeningPlan(record);
  const testRole='supervising-sound-editor';
  assert.deepEqual(plan.compare.sync.range,[34,59]);
  assert.deepEqual(plan.compare.hold.range,[36,64]);
  const check=detailExercise(testRole,{listening:plan.menus[testRole]});
  const body=check.read(JSON.stringify({trial:'sync',observe:'edit'}));
  assert.deepEqual(proposedListen({testRole,body},plan).range,[34,59]);
  for(const other of [{body},{body,testRole:'audio-mixer'},{body:body+'!',testRole}])assert.equal(proposedListen(other,plan),undefined);
  const saved=correctPath(track.points,path,record.span);
  for(const trial of ['sync','delay','hold']){
    const range=plan.compare[trial].range;
    assert.ok(saved.audition(21,range));
    assert.deepEqual(saved.bounds(),range);
    assert.equal(saved.points()[50],null);
    assert.equal(saved.points()[range[0]].x,124);
    assert.equal(saved.points()[range[1]].y,46);
    assert.equal(saved.undo(),21);
    assert.deepEqual(saved.bounds(),record.span);
    assert.equal(saved.points()[34],null);
  }
  const extra=path.with(35,[30,120,'pin']);
  assert.equal(listeningPlan({...record,positions:extra}).compare.sync,undefined);
  assert.equal(correctPath(track.points,extra,record.span).audition(21,[34,59]),undefined);
  const old=listeningPlan({...record,track:{...track,cueReading:undefined}});
  assert.deepEqual(Object.keys(old.compare),['mute']);
});

test('encoded loudness strips filenames, distinguishes silence and ignores the processed levels',async()=>{
  const value=report=>encodedLevels(async args=>{
    assert.equal(args[4],'review.mp4');
    return 'Input #0, private-path\n[Parsed_loudnorm_0 @ ffff] \r\n'+JSON.stringify(report)+'\r\n[out#0/null @ ff] video 0\n';
  });
  assert.deepEqual(await value({input_tp:'-1.32',input_i:'-23.41',output_i:'-11',output_tp:'0'}),
    {lufs:-23.4,peak:-1.3});
  assert.deepEqual(await value({input_tp:'-inf',input_i:'-inf'}),{lufs:null,peak:null});
  assert.equal(await value({input_i:'-28',input_tp:'hello'}),undefined);
  assert.equal(await encodedLevels(async()=>{throw Error('Meter unavailable');}),undefined);
});
