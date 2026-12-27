import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import assert from 'node:assert/strict';
import {pairedEndingPath} from '../src/story-lab/ending-links.mjs';
import {cutSubject} from '../src/story-lab/cut-review.mjs';

test('suggest a timed path only when the same approval, opening and opposite ending stay in place',()=>{
  const take=uuid(),cut={board:uuid(),version:uuid(),review:uuid(),frame:11,endingA:uuid(),endingB:uuid()};
  const ref={trigger:'wait',key:'s1-s2-wait',action:'Pull the thread',mode:'after',seconds:5};
  const path={from:{sha256:'original'},reference:ref};
  const film=source=>({playableFilm:{studioSource:source}});
  const original={build:film(cutSubject(take,cut))};
  const next={...cut,endingA:uuid()};
  const sibling={build:film(cutSubject(take,next)),paths:new Map([[ref.key,path]])};
  const select=extra=>pairedEndingPath(original,path,{...sibling,...extra});
  assert.equal(select({}),ref.key);
  for(const other of [cut,{...next,frame:4},{...next,version:uuid()},{...next,board:uuid()},
    {...next,endingB:uuid()},{...next,review:uuid()},{...next,spots:'m30-50-75-50'}])
    assert.equal(select({build:film(cutSubject(take,other))}),undefined);
  for(const source of [cutSubject(uuid(),next),null,'cut.invalid','take.other'])
    assert.equal(select({build:film(source)}),undefined);
  for(const edit of [{action:'Return'},{trigger:'button'},{mode:'during'},{seconds:4}]){
    const item={from:path.from,reference:{...ref,...edit}};
    assert.equal(select({paths:new Map([[ref.key,item]])}),undefined);
  }
  assert.equal(select({paths:new Map([[ref.key,{...path,from:{sha256:'different'}}]])}),undefined);
  assert.equal(select({paths:new Map()}),undefined);
});
