import {test} from 'node:test';
import assert from 'node:assert/strict';
import {intersect,project} from '../src/survey/frame.mjs';
import {readTargets} from '../src/survey/targets.mjs';

const poses=Array.from({length:6},(_,index)=>({index,q:[0,1,0,0],center:[index-2,1.6,0],forward:[0,0,-1]}));
const report={poses,width:1280,height:960,focal:640,fov:90};
function hits(id,x=-1,z=-6){
  return poses.map(({index})=>{
    const {u,v}=project(report,[x,0,z],index);
    return {index,id,u,v,edge:20,margin:61,hamming:0};
  });
}
test('printed targets choose a wide pair and reproject into at least one extra view',()=>{
  const {targets,skipped}=readTargets(report,[...hits(283),...hits(13,1,-8),...hits(7).slice(0,2)].reverse());
  assert.equal(skipped,1);
  assert.deepEqual(targets.map(t=>t.id),[13,283]);
  for(const found of targets){
    assert.deepEqual(Object.keys(found).sort(),['error','id','pair','views']);
    const m=intersect(report,found.pair);
    assert.equal(found.views,6);
    assert.ok(found.error<.001);
    assert.deepEqual(found.pair.map(v=>v.index),[0,5]);
    assert.ok(m.angle>30);
    assert.ok(Math.abs(m.point[0]-(found.id===13?1:-1))<1e-6);
  }
  assert.deepEqual(readTargets(report,[]),{targets:[],skipped:0});
});
test('refuse reused IDs, inconsistent images, small or weak marks and too little lateral movement',()=>{
  const a=hits(1);
  for(const rows of [[...a,a[3]],[...a,{...a[0],u:.2,margin:5}],
    [...a.slice(0,2),{...a[2],u:a[2].u+.02},...a.slice(3)],hits(2,1,-100),
    ...[{hamming:1},{margin:29},{edge:9}].map(change=>a.map(hit=>({...hit,...change})))]){
    assert.deepEqual(readTargets(report,rows),{targets:[],skipped:1});
  }
  const faint=[...a.slice(0,3),{...a[4],u:.9,margin:2}];
  assert.equal(readTargets(report,faint).targets[0].views,3);
});
test('reject untrusted worker output, unknown frames and impossible marker measurements',()=>{
  const a=hits(21)[0];
  for(const rows of [null,{},[null],Array(1537).fill(a),
    ...[{id:587},{id:'2'},{u:1.01},{v:Infinity},{index:23},{edge:-1},{margin:NaN},{hamming:.1}].map(o=>[{...a,...o}])])
    assert.throws(()=>readTargets(report,rows),/marker/);
});
