import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mkdtemp,rm} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {openStudio} from '../src/studio-store.mjs';
import {observatory} from '../src/rooms/practice.mjs';
import {follow} from '../src/rooms/navigation.mjs';
import {exposure,attest,analysis,renderPlan,audio} from '../src/rooms/film.mjs';
import {visitFiles} from '../src/rooms/visit.mjs';

const settings={time:'sunset',quality:'full',coast:true,label:''};
const blank=()=>({pin:undefined,scan:undefined,credit:undefined});
function layout(){
  return {...observatory(),name:'Private location',source:'Do not pass to the renderer'};
}

test('the saved movie uses the exact geometry route, score and a private allowlist of render data',async()=>{
  const plan=layout();
  const style=exposure(settings,blank(),'score',plan);
  const film=await renderPlan(plan,style,blank());
  assert.equal(film.frames,288);assert.equal(film.fps,24);
  assert.deepEqual(film.images,follow(plan));
  assert.equal(film.branch,'walk');
  assert.equal(film.quality,'full');
  assert.ok(!JSON.stringify(film).includes(plan.name));
  assert.ok(!JSON.stringify(film).includes(plan.source));
  assert.throws(()=>attest({...film}));
  const data=await visitFiles({plan,settings});
  const out=Buffer.from(audio(film).buffer);
  assert.equal(out.length,film.frames*4000);
  assert.ok(Buffer.from(data['sound.bin']).subarray(44).equals(out));
  const clean=attest(film);
  film.images[0].fov+=1;
  assert.throws(()=>attest(film));
  assert.ok(clean.length===64);
});

test('walking contacts follow the travelled distance, pause during a hold and use the drawn floor material',async()=>{
  const plan=layout();
  const p=plan.stops[0];
  plan.stops=[{...p,east:0,north:1,seconds:1},{...p,east:0,north:1,seconds:6},
    {...p,east:0,north:7,seconds:1}];
  const timing=analysis(plan);
  assert.equal(timing.frames,168);
  assert.equal(timing.standing,null);
  assert.equal(timing.camera,null);
  assert.equal(timing.contacts.length,8);
  assert.ok(timing.contacts.every(c=>c.frame>24));
  assert.equal(timing.contacts[0].surface,'wood');
  assert.equal(timing.contacts.at(-1).surface,'stone');
  assert.equal(timing.crossings.length,1);
  const track=async key=>audio(await renderPlan(plan,exposure(settings,blank(),key,plan),blank()));
  assert.ok((await track('silent')).every(v=>v===0));
  assert.notDeepEqual(await track('steps'),await track('score'));
  assert.throws(()=>exposure(settings,blank(),'any',plan));
  assert.throws(()=>exposure(settings,blank(),'score',{...plan,stops:[]}));
  const prop=plan.props.find(v=>v.kind==='model');
  prop.at=[0,3];
  const test=analysis(plan);
  assert.ok(test.camera>0&&test.standing>0);
});

test('movie access and progress need the original layout, and storage rejects incomplete render proofs',async t=>{
  const store=openStudio(':memory:');t.after(()=>store.close());
  const create=()=>store.createProject({title:'Study',media:'film',creator:'Studio',description:'One door'});
  const p=create(),other=create(),rooms=store.library.places.rooms;
  const source=rooms.save(p,'design','',JSON.stringify(layout()));
  const movies=store.roomMovies,style=exposure(settings,blank(),'silent',source.plan);
  const take=movies.prepare(p,'design',source.id,style);
  assert.equal(movies.find(p,take),null);
  assert.deepEqual(movies.list(p,'design'),[]);
  assert.throws(()=>movies.prepare(other,'design',source.id,style));
  assert.throws(()=>movies.prepare(p,randomUUID(),source.id,style));
  assert.throws(()=>movies.open(p,randomUUID()));
  const fake={size:44,kind:'video',preview:'video/mp4',filename:'walkthrough.mp4'};
  assert.throws(()=>movies.keep(p,take,fake,{frames:288},'not complete'));
  assert.equal(movies.find(p,take),null);
});

test('schema 147 reopens old layout marks and installs film history exactly once',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-location-film-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:3}));
  const file=join(dir,'studio.sqlite'),s=openStudio(file);
  const p=s.createProject({title:'Older layout',media:'game',creator:'Studio',description:'Test'});
  const saved=s.library.places.rooms.save(p,'design','',JSON.stringify(layout()));
  s.close();
  const db=new DatabaseSync(file);
  db.exec('DROP TABLE room_movie_note; DROP TABLE room_movie; PRAGMA user_version=147;');
  db.close();
  for(let n=0;n<2;n++){
    const current=openStudio(file);
    try{
      assert.deepEqual(current.library.places.rooms.latest(p,'design'),saved);
      assert.deepEqual(current.roomMovies.list(p,'design'),[]);
      const take=current.roomMovies.prepare(p,'design',saved.id,exposure(settings,blank(),'silent',saved.plan));
      assert.equal(take.frames,288);
    }finally{current.close();}
  }
});
