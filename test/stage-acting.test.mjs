import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {randomUUID} from 'node:crypto';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {coverage,readStage,actorSettings} from '../src/figure/stage.mjs';
import {voiceFor,detach} from '../src/figure/stage-voice.mjs';
import {expressions,gestures,newBeat,publicActing,directions} from '../src/figure/stage-acting.mjs';
import {performer} from '../src/figure/stage-blocking.mjs';
import {filmedAction} from '../src/figure/film-performance.mjs';

test('the eyes find a fixed point before the head, even when the body has to start turned',()=>{
  const actor=performer(T,new T.Scene(),{...defaultFigure,motion:'still'});
  const {rig}=actor.animation,base=coverage(false);
  const point=[1500,510,-2210];
  const cue={point,at:24,span:24};
  const aim=(glance=cue)=>({...base,a:{...base.a,glance}});
  const plan=readStage(aim(),false);
  assert.deepEqual(actorSettings(plan.a).glance,cue);
  assert.notEqual(plan.a.glance.point,point);
  const forward=()=>rig.head.getWorldDirection(new T.Vector3());
  const alignment=()=>forward().dot(new T.Vector3(...point).multiplyScalar(.001).sub(actor.face).normalize());
  const place=n=>actor.place(plan,n,false,1);
  try{
    actor.place(base,36,false,1);
    const plain=rig.head.quaternion.clone();
    place(6);
    const stance=actor.monitor.rotation.y;
    assert.ok(stance>Math.PI/2);
    assert.equal(rig.gaze[0].position.x,0);
    place(16);
    assert.ok(rig.gaze[0].position.x>.02&&alignment()<.95);
    place(24);
    assert.ok(alignment()>.999);
    const peak=rig.head.quaternion.clone();
    place(36);
    assert.ok(plain.angleTo(rig.head.quaternion)<1e-6);
    assert.equal(actor.monitor.rotation.y,stance);
    assert.equal(rig.gaze[0].position.y,0);
    place(24);
    assert.ok(peak.angleTo(rig.head.quaternion)<1e-6);
    const clip=filmedAction(T,actor.animation,place,48,24);
    const iris=clip.tracks.find(track=>track.name===rig.gaze[0].name+'.position');
    assert.ok(iris.values[16*3]>.02);
    const head=clip.tracks.find(track=>track.name===rig.head.name+'.quaternion');
    assert.ok(peak.angleTo(new T.Quaternion().fromArray(head.values,24*4).normalize())<1e-6);
    for(const patch of [{point:[]},{point:[100,0,20000]},{point:[1,-1,0]},{point:[1,0,2.7]},
      {at:-1},{at:576},{span:0},{span:36},{memo:'private'}])
      assert.throws(()=>readStage(aim({...cue,...patch}),false),/glance/u);
    assert.throws(()=>readStage({...plan,b:plan.a},false),/glance/u);
    assert.throws(()=>readStage({...plan,a:{...plan.a,avatar:{}}},false),/glance/u);
  }finally{actor.dispose();}
});

test('speaker and listener follow a selected recording without leaking the pin or retiming other actions',()=>{
  const voice=voiceFor(randomUUID(),8),beat={...newBeat(),speaker:'insist',listener:'nod'};
  const plan=readStage({...coverage(true),sound:{a:voice,a2:{...voice,beat,at:13},b:voice}},true);
  assert.equal(directions(plan,'a')[0].peak,21);
  const out=publicActing(plan,true);
  assert.equal(out.acting.b[0].peak,27);
  assert.ok(!JSON.stringify(out).includes(voice.version));
  plan.sound.a2.at=20;
  assert.equal(directions(plan,'b')[0].peak,34);
  assert.equal(plan.sound.a.at,8);
  for(const bad of [null,'shake',{...beat,offset:-600},{...beat,speaker:'constructor'},
    {...beat,listener:'nobody'},{...beat,power:999},{...beat,lag:-1},{...beat,span:1.1},{...beat,prompt:'private'}]){
    assert.throws(()=>readStage({...plan,sound:{a:{...voice,beat:bad}}},true));
  }
  assert.throws(()=>readStage({...plan,sound:{a:{...voice,beat}}},false));
  detach(plan,'b');
  assert.equal(plan.sound.a2.beat.listener,'none');
  assert.deepEqual(publicActing(plan,false).acting.a[0],{move:'insist',peak:28,span:24,power:.8});
});

test('a single spoken or silent reaction survives a scrub, fades after its line and bakes on an unkeyed actor',()=>{
  const scene=new T.Scene(),actor=performer(T,scene,{...defaultFigure,motion:'still'});
  const {rig}=actor.animation;
  const voice=voiceFor(randomUUID(),22);
  const beat={...newBeat(),listenerFace:'grin'};
  const plan=readStage({...coverage(false),sound:{a:{...voice,beat}}},true);
  assert.deepEqual(directions(plan,'a'),[]);
  assert.deepEqual(publicActing(plan,true).acting.b,[{move:'none',face:'grin',peak:36,power:.8,span:24}]);
  for(const bad of [null,'','constructor','none','private',{face:'grin'}]){
    assert.throws(()=>readStage({...plan,sound:{a:{...voice,beat:{...beat,listenerFace:bad}}}},true));
  }
  assert.throws(()=>readStage(plan,false));
  const place=n=>actor.place(plan,n,true,-1,[56,75]);
  const clip=filmedAction(T,actor.animation,place,56,24);
  const lip=rig.expression.lips[0];
  const track=clip.tracks.find(t=>t.name===lip.name+'.morphTargetInfluences');
  assert.equal(track.values.length,57*2);
  assert.equal(track.values[0],0);
  assert.equal(track.values[72],Math.fround(.8));
  assert.equal(track.values[100],0);
  const face=()=>[...rig.expression.lips,...rig.expression.brows].flatMap(m=>m.morphTargetInfluences);
  place(0);
  const rest=face(),jaw=rig.lower.position.clone();
  assert.ok(rest.every(v=>v===0));
  for(const name of Object.keys(expressions)){
    plan.sound.a.beat.listenerFace=name;
    place(36);
    const peak=face();
    assert.notDeepEqual(peak,rest);
    assert.deepEqual(rig.lower.position,jaw);
    place(32);
    place(36);
    assert.deepEqual(face(),peak);
    place(13);
    assert.deepEqual(face(),rest);
  }
  plan.sound.a.beat.speakerFace='relief';
  const both=structuredClone(plan);
  detach(plan,'b');
  assert.equal(plan.sound.a.beat.speakerFace,'relief');
  assert.equal(plan.sound.a.beat.listenerFace,undefined);
  readStage(plan,false);
  delete both.sound.a.beat.speakerFace;
  detach(both,'b');
  assert.equal(both.sound.a.beat,undefined);
  actor.dispose();
});

test('every gesture can be scrubbed in reverse, undone and baked without disturbing planted feet or held poses',()=>{
  const scene=new T.Scene(),actor=performer(T,scene,{...defaultFigure,motion:'still'});
  const {rig}=actor.animation;
  const base=coverage(true);
  const voice=voiceFor(randomUUID(),22);
  const bones=[rig.head,rig.spine,rig.chest,...rig.sides.map(s=>s.arm)];
  const sample=(plan,n)=>{
    actor.place(plan,n,true,1);
    return bones.flatMap(v=>v.quaternion.toArray()).concat(rig.gaze.map(v=>v.position.x));
  };
  const feet=()=>rig.sides.flatMap(s=>s.foot.getWorldPosition(new T.Vector3()).toArray());
  const normal=sample(base,30),contact=feet();
  for(const speaker of Object.keys(gestures).slice(1)){
    const plan={...base,sound:{a:{...voice,beat:{...newBeat(),speaker}}}};
    const peak=sample(plan,30);
    assert.notDeepEqual(peak,normal,speaker);
    assert.deepEqual(feet(),contact);
    assert.deepEqual(sample(plan,30),peak);
    sample(plan,44);
    assert.deepEqual(sample(publicPlan(plan),30),peak);
    assert.deepEqual(sample(base,30),normal);
    const clip=filmedAction(T,actor.animation,n=>actor.place(plan,n,true,1),48,24);
    const head=clip.tracks.find(track=>track.name===rig.head.name+'.quaternion');
    const baked=head.values.slice(4*30,4*31);
    assert.deepEqual([...baked],peak.slice(0,4).map(Math.fround));
    assert.equal(clip.name,'Dialogue');
    assert.equal(clip.duration,2);
    assert.equal(head.times.at(-1),2);
  }
  actor.dispose();
  function publicPlan(plan){return {...base,...publicActing(plan,true)};}
});
