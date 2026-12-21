import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {compileEdit,changedRanges,clockAt,sourceAt} from '../src/edits/timeline.mjs';
import {editReview} from '../src/edits/review.mjs';
import {labelWindows,position,screens} from '../src/edits/labels.mjs';

const movie={title:'Flight test',fps:24,from:0,to:192,format:'landscape',main:randomUUID()};
const label=(fields={})=>({name:'Penryn Sound',detail:'APPROACH · 05:40',from:24,to:108,
  corner:'lower-left',look:'editorial',entry:'still',...fields});
const cut=(from,to)=>({kind:'cut',from,to,why:'Trim'});
const make=(labels,options={})=>compileEdit({...movie,labels,...options});

test('labels are optional and validated against one source clock without changing an older stamp',()=>{
  assert.deepEqual(make([]),compileEdit(movie));
  assert.ok(!Object.hasOwn(make([]).plan,'labels'));
  const item=label({name:'  O’Brien & <Unit 3>  ',detail:' '});
  assert.deepEqual(make([item]).plan.labels,[label({name:'O’Brien & <Unit 3>',detail:''})]);
  assert.deepEqual(make([label({from:108,to:130}),label()]).plan.labels.map(x=>x.from),[24,108]);
  for(const wrong of [null,1,'',{},[null],[label(),label({from:107,to:115})],
    Array.from({length:13},(_,i)=>label({from:2*i,to:2*i+1}))])
    assert.throws(()=>make(wrong));
  for(const fields of [{name:''},{name:'X'.repeat(43)},{name:'\u000b'},{name:'Hi\u202e.'},{name:'a\nb'},
    {detail:'X'.repeat(53)},{detail:{}},{from:.5},{to:108.2},{from:-1},{to:24},{to:90000},
    {entry:'url'},{corner:'__proto__'},{look:['editorial']},{look:'toString'}])
    assert.throws(()=>make([label(fields)]),JSON.stringify(fields));
});

test('one label follows retained frames across cuts and camera changes, including uncut and fully removed versions',()=>{
  const labels=[label(),label({from:124,to:140,name:'Bell tower'})];
  const edit=make(labels,{from:18,screen:randomUUID(),ranges:[
    cut(20,31),cut(48,60),{kind:'pip',from:65,to:80,why:'Camera'},cut(98,138),cut(138,142)]});
  const [run,removed]=labelWindows(edit);
  assert.deepEqual([run.first,run.start,run.end],[31,2,57]);
  assert.deepEqual([run.item.name,removed.item.name],['Penryn Sound','Bell tower']);
  assert.equal(removed.first,null);
  assert.equal(removed.end-removed.start,0);
  assert.deepEqual(edit.plan.labels,labels);
  assert.deepEqual(edit.kept,[]);
  for(let n=0;n<edit.length;n++){
    const source=sourceAt(edit,n);
    assert.equal(run.start<=n&&n<run.end,source>=24&&source<108);
    assert.equal(clockAt(edit,source),n);
  }
  assert.equal(labelWindows(make(labels))[1].first,124);
});

test('version review counts only visible label changes on the source clock and the crew gets timing without text',()=>{
  const first=make([label()]),before=make([]);
  const picture=(from,to)=>({from,to,kind:'Picture'});
  assert.deepEqual(changedRanges(first,before),[picture(24,108)]);
  assert.deepEqual(changedRanges(first,make([label({name:'Other'})])),[picture(24,108)]);
  assert.deepEqual(changedRanges(first,make([label({to:99})])),[picture(99,108)]);
  assert.deepEqual(changedRanges(first,make([label({from:26})])),[picture(24,26)]);
  assert.deepEqual(changedRanges(first,make([label({entry:'slide'})])),[picture(24,32)]);
  assert.deepEqual(changedRanges(make([],{ranges:[cut(18,110)]}),make([label()],{ranges:[cut(18,110)]})),[]);
  const review=editReview({edit:first,version:3,id:randomUUID()},true);
  assert.match(review.parts.shared,/label/i);
  assert.match(review.parts.shared,/edit frame 24 · primary source frame 24/);
  assert.match(review.parts.asks.editor,/read/i);
  assert.doesNotMatch(review.question,/Penryn|APPROACH/);
});

test('placements fit both screen shapes and a slide settles at the same frame after seeking back',()=>{
  for(const format of ['landscape','portrait'])for(const corner of ['lower-left','upper-left','lower-right','upper-right','middle-left','middle-right']){
    const item=label({corner,entry:'slide'});
    const [run]=labelWindows(make([item],{format}));
    const [w,h]=screens[format],graphic={width:400,height:126};
    const timeline=Array.from({length:12},(_,i)=>position(run,run.start+i,format,graphic));
    assert.deepEqual(position(run,24,format,graphic),timeline[0]);
    assert.notDeepEqual(timeline[0],timeline[7]);
    assert.deepEqual(timeline[8],timeline[11]);
    assert.equal(position(run,23,format,graphic),null);
    assert.equal(position(run,108,format,graphic),null);
    for(const {x,y} of timeline){
      assert.ok(x>=0&&x+400<=w&&y>=0&&y+126<=h);
      assert.equal(x%2,0);assert.equal(y%2,0);
    }
  }
});
