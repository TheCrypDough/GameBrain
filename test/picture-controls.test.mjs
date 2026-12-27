import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as id} from 'node:crypto';
import {cutSubject,parseCutSubject} from '../src/story-lab/cut-review.mjs';
import {openingMark} from '../src/story-lab/cut-route.mjs';
import {picturePoints} from '../src/story-lab/places.mjs';
import {validateFilm} from '../src/playable-film.mjs';

test('a picture layout identifies its own review without changing earlier links',()=>{
  const take=id(), base={board:id(),version:id(),frame:0,review:id()};
  const spots='m10-20-40-20';
  const pair={endingA:id(),endingB:id()};
  for(const films of [{},pair]){
    const cut={...base,...films};
    const original=cutSubject(take,cut);
    assert.equal(original,['cut',take,cut.board,cut.version,cut.review,'0',...Object.values(films)].join('.'));
    const marked=cutSubject(take,{...cut,spots});
    assert.equal(marked,original+'.'+spots);
    assert.deepEqual(parseCutSubject(marked),{take,cut:{...cut,spots}});
    assert.deepEqual(parseCutSubject(original),{take,cut});
    for(const extra of ['.','.m11-22-14-29','.m10-50-39-79','.x','.'+spots+'.'+spots])
      assert.throws(()=>parseCutSubject(original+extra));
  }
  const first=[base.board,base.version,base.frame].join('.');
  const preview=first+'.'+[pair.endingA,pair.endingB,spots].join('.');
  assert.equal(openingMark(preview).spots,spots);
  assert.throws(()=>openingMark(first+'.'+spots));
  assert.throws(()=>openingMark(preview,false));
  assert.deepEqual(picturePoints('m89-90-86-60'),[[89,90],[86,60]]);
  for(const bad of ['m08-32-90-10','m99-42-10-90','m81-42-31-72\n',null,[],{}])
    assert.throws(()=>picturePoints(bad));
});

test('only the held opening with two distinct actions accepts a pair of picture targets',()=>{
  const [a,b,c]=['s1','s2','s3'].map(name=>({id:name,label:name,renderId:id(),choices:[]}));
  a.choices=[{label:'Carry',next:'s2'},{label:'Drop',next:'s3'}];
  a.timing={mode:'after',next:'s2',seconds:5};
  const check=()=>validateFilm({title:'Tide',opening:a.id,scenes:[a,b,c]});
  check();
  for(const points of [[],{},[[30,50],[40,49]],[[90,90],[20.1,80]],[[10,20],[50,51],[55,10]],null]){
    a.points=points;
    assert.throws(check,/held opening/);
  }
  a.points=[[20,20],[80,80]];
  check();
  b.points=a.points;
  assert.throws(check,/held opening/);
  delete b.points;
  a.timing.mode='during';
  assert.throws(check);
});
