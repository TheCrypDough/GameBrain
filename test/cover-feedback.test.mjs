import assert from 'node:assert/strict';
import test from 'node:test';
import {readPackage,exportPackage,cleanPackage} from '../src/covers/feedback.mjs';

const digests=['2'.repeat(64),'3'.repeat(64)];
const images=digests.slice().reverse().map((digest,i)=>({label:'AB'[i],id:'var_'+i,digest}));
const circle={kind:'circle',color:'#ffd020',points:[{x:.1,y:.5},{x:.3,y:.9}]};
const sample={id:'fb_a',variant:'A',category:'subject',text:'Give the bear room.',resolved:false,marks:[circle]};
const noteB={...sample,id:'fb_b',variant:'B',category:'deadzone',text:'Check the right edge.',marks:[]};
const session={tool:'vibe-package',format:'vibe-note',version:1,images,media:{kind:'image',label:'A'},
  notes:[sample,noteB]};

test('package notes follow the picture after a shuffle and a title test needs an explicit mapping',()=>{
  const incoming=readPackage(session,digests);
  assert.equal(incoming.held,0);
  assert.deepEqual(incoming.groups.map(g=>[g.label,g.index,g.matches]),[['A',1,[1]],['B',0,[0]]]);
  const single=readPackage({...session,images:[images[0]],notes:[sample]},[digests[1],digests[1]]);
  assert.equal(single.groups[0].index,null);
  assert.deepEqual(single.groups[0].matches,[0,1]);
  const repeated=readPackage({...session,images:images.map(i=>({...i,digest:digests[1]}))},digests);
  assert.deepEqual(repeated.groups.map(g=>g.index),[null,null]);
  assert.throws(()=>cleanPackage(repeated.groups.map(g=>({...g,index:1})),digests));
  assert.throws(()=>cleanPackage(incoming.groups.map(g=>({...g,index:0})),digests));
  const mismatch=readPackage(session,[digests[1],'8'.repeat(64)]);
  assert.equal(mismatch.held,1);
  assert.deepEqual(mismatch.groups.map(g=>g.label),['A']);
});

test('hold unresolved anchors and conflicting IDs, never infer a target from a title, filename or active letter',()=>{
  const first={...sample,id:'double'};
  const unsafe=[first,{...first,text:'Replace it.'},{...sample,variant:undefined,id:'missing'},
    {...sample,id:'unknown',variant:'X'},{...sample,id:'conflict',sourceCut:'B'},
    {...sample,id:'bad',marks:[{...circle,points:[{x:-1,y:.5}]}]},
    {...sample,id:'status',resolved:'true'},{...sample,id:'bad-text',text:'  '}];
  const result=readPackage({...session,notes:[noteB,...unsafe]},digests);
  assert.equal(result.held,unsafe.length);
  assert.equal(result.groups.length,1);assert.equal(result.groups[0].label,'B');
  for(const bad of [{version:2},{media:{kind:'video'}},{notes:new Array(201).fill(sample)},
    {images:[images[0],images[0]]},{images:[images[0],{...images[1],id:'A'}]}])
    assert.throws(()=>readPackage({...session,...bad},digests));
  const weak=readPackage({...session,images:images.map(i=>({...i,digest:'',name:'cover.png'}))},digests);
  assert.equal(weak.held,2);
  assert.equal(weak.groups.length,0);
});

test('returning selected feedback preserves original slots and marks and strips session and instruction fields',()=>{
  const tagged={...session,activeTitle:'secret',metadata:{token:'secret'},permanentRules:[{rule:'secret'}],
    images:images.map(i=>({...i,name:'secret.png',url:'https://invalid.example/secret'})),
    notes:[{...sample,promoteToRule:true,author:'secret',file:'secret',marks:[{...circle,ref:'secret'}]},noteB]};
  const groups=cleanPackage(readPackage(tagged,digests).groups,digests);
  assert.doesNotMatch(JSON.stringify(groups),/secret|promoteToRule|https:/);
  const copy=structuredClone(groups);
  copy[0].notes[0].resolved=true;
  const output=exportPackage([copy[0]]);
  assert.equal(output.source.app,'GameBrain');
  assert.equal(output.media.kind,'image');
  assert.equal(output.notes[0].resolved,true);
  assert.equal(output.notes[0].variant,'A');
  assert.deepEqual(output.notes[0].marks,[circle]);
  assert.doesNotMatch(JSON.stringify(output),/secret|fb_a|fb_b|promoteToRule|tool|var_0|https:|right edge/);
  assert.equal(output.notes.length,1);
  const again=readPackage(output,digests);
  assert.equal(again.groups[0].index,1);
  assert.equal(again.groups[0].notes[0].text,sample.text);
  assert.equal(groups[0].notes[0].resolved,false);
  assert.throws(()=>exportPackage([]));
});

test('authorship stays in the project and cannot be imported from external media or notes',()=>{
  const forged={...session,authored:true,images:images.map(i=>({...i,authored:true})),
    notes:[{...sample,authored:true}]};
  const groups=cleanPackage(readPackage(forged,digests).groups,digests);
  assert.doesNotMatch(JSON.stringify(groups),/authored/);
  const local=cleanPackage([{...groups[0],label:'B',authored:true}],digests);
  assert.equal(local[0].authored,true);
  assert.doesNotMatch(JSON.stringify(exportPackage(local)),/authored/);
});
