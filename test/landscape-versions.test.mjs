import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {landKind,originalLand} from '../src/landscape/plan.mjs';

import {startingLook} from '../src/look/profiles.mjs';
import {stageProfile,stageStyles} from '../src/figure/stage-style.mjs';
import {landDirection,portableDirection,preset} from '../src/landscape/direction.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {playerFrom} from '../src/landscape/player.mjs';
import {walkHTML} from '../src/landscape/portable.mjs';

test('a landscape player must match a take here and travels without private names or source links',async t=>{
  const studio=openStudio(':memory:');
  t.after(()=>studio.close());
  const project=()=>studio.createProject({media:'game',title:'Terrain',creator:'Studio',description:'Cross the island.'});
  const p=project(),q=project();
  const actor=studio.actors.save(p,{id:randomUUID(),previous:null,design:null,workflow:null,
    data:{...defaultFigure,name:'Hidden player name',suit:'mantle',motion:'greet',breeze:84}});
  const player=playerFrom(actor);
  const body={id:randomUUID(),previous:null,copied:null,title:'Outdoor title',workflow:null,sources:[],
    data:{kind:landKind,land:originalLand,frame:{turn:-18,tilt:14,distance:225,clock:6},player}};
  assert.throws(()=>studio.landscapes.view(q,null,new URLSearchParams({actor:actor.id})),/performance/);
  assert.throws(()=>studio.landscapes.save(q,body),/performance/);
  for(const patch of [{name:'Hidden player name'},{suit:'orbit'},{breeze:-40}]){
    const clone=structuredClone(body);
    Object.assign(clone.data.player.figure,patch);
    assert.throws(()=>studio.landscapes.save(p,clone));
  }
  const saved=studio.landscapes.save(p,body);
  assert.deepEqual(studio.landscapes.open(p,saved.id).data.player,player);
  const html=await walkHTML(saved.data);
  assert.match(html,/&quot;suit&quot;:&quot;mantle&quot;/u);
  for(const key of [p,q,actor.id,actor.performance,saved.id,'Hidden player name',body.title].filter(Boolean))
    assert.ok(!html.includes(key),key);
});

test('surface selection is repeatable, isolated from height and rejects unrecognized material names',t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const p=s.createProject({media:'game',title:'Forest',creator:'Studio',description:'Changing seasons.'});
  const put=data=>s.landscapes.save(p,{id:randomUUID(),title:'Test',previous:null,copied:null,workflow:null,sources:[],
    data:{kind:landKind,land:originalLand,frame:{turn:0,tilt:19,distance:311,clock:1},...data}}).data;
  const before=put({});
  assert.deepEqual(put({surface:'classic'}),before);
  for(const surface of ['grove','autumn','alpine','mesa','lunar']){
    assert.deepEqual(put({surface}),{...before,surface});
  }
  for(const surface of ['void','constructor',['grove'],null,42])assert.throws(()=>put({surface}),{status:400});
});

test('a saved landscape pins an exact project look and shares only its portable surface',async t=>{
  const studio=openStudio(':memory:');
  t.after(()=>studio.close());
  const project=title=>studio.createProject({title,description:'Two shores.',media:'game',creator:'Studio'});
  const p=project('Home'),other=project('Elsewhere');
  const select=(key,base=null)=>studio.looks.save(p,{action:'adopt',base,source:null,look:{
    ...startingLook(key),name:'Private title',direction:'Keep this direction private.'}});
  const {active,base}=select('anime');
  const style={...stageProfile('project',active),step:1,texture:'hatch',mix:64};
  const save=(where,style)=>studio.landscapes.save(where,{id:randomUUID(),previous:null,copied:null,workflow:null,
    sources:[],title:'A shore',data:{kind:landKind,land:originalLand,frame:{turn:36,tilt:12,distance:394,clock:1},style}});
  const saved=save(p,style);
  assert.deepEqual(saved.data.style,style);
  select('cartoon',base);
  const view=studio.landscapes.view(p,saved.id,new URLSearchParams());
  assert.notEqual(view.projectStyle.look,active.id);
  assert.deepEqual(view.saved.data.style,style);
  assert.throws(()=>save(other,style),{status:404});
  assert.throws(()=>save(p,{...style,version:2}),{status:400});
  assert.throws(()=>save(p,{...style,palette:Array(5).fill('#000000')}),{status:400});
  assert.throws(()=>save(p,{...style,mix:101}),{status:400});
  assert.throws(()=>save(p,{...style,step:3}),{status:400});
  assert.throws(()=>save(p,{...style,source:'palette'}),{status:400});
  const recipe=portableDirection(style);
  assert.equal(recipe.style.source,'palette');
  assert.ok(!JSON.stringify(recipe).includes(active.id));
  assert.deepEqual(landDirection(recipe,true),recipe);
  assert.throws(()=>landDirection({style},true));
  assert.deepEqual(save(other,recipe.style).data.style,recipe.style);
  assert.deepEqual(landDirection({}),{});
  for(const key of Object.keys(stageStyles)){
    const finish=preset(key);
    assert.deepEqual(landDirection(portableDirection(finish),true).style,finish);
    assert.throws(()=>landDirection({style:{...finish,palette:Array(5).fill('#abcdef')}}));
  }
  const walk=await walkHTML({...saved.data,surface:'grove'});
  const html=walk.toString();
  assert.ok(!html.includes(active.id)&&!html.includes('Keep this direction private.'));
  assert.ok(html.includes(style.palette[0]));
  assert.ok(html.includes('surface&quot;:&quot;grove'));
});

test('landscape versions migrate, preserve the camera, prevent stale edits and support isolated copies',async t=>{
  const home=await mkdtemp(join(tmpdir(),'gb-world-'));
  const path=join(home,'studio.sqlite');
  let store=openStudio(path);
  t.after(async()=>{store?.close();await rm(home,{force:true,recursive:true,maxRetries:6,retryDelay:100});});
  const project=title=>store.createProject({title,description:'Find a campsite.',media:'game',creator:'A'});
  const p=project('Near'),other=project('Far');
  store.close();
  store=null;
  const raw=new DatabaseSync(path);
  try{raw.exec('DROP TABLE landscape_build; DROP TABLE landscape_take; PRAGMA user_version=202;');}finally{raw.close();}
  store=openStudio(path);
  const w=store.landscapes;
  const data={kind:landKind,land:originalLand,frame:{turn:-83,tilt:23,distance:251,clock:5.125}};
  const v={id:randomUUID(),previous:null,copied:null,workflow:null,sources:[],title:'Lake',data};
  const a=w.save(p,v);
  assert.deepEqual(a.data,data);
  assert.deepEqual(w.save(p,v),a);
  assert.throws(()=>w.save(p,{...v,title:'Pines'}),{status:409});
  assert.throws(()=>w.open(other,a.id),{status:404});
  assert.throws(()=>w.history(other,a.id),{status:404});
  const next={...v,id:randomUUID(),previous:a.id};
  assert.throws(()=>w.save(other,next),{status:404});
  assert.throws(()=>w.save(p,{...next,data:{...data,frame:{...data.frame,tilt:109}}}),{status:400});
  const b=w.save(p,next);
  assert.equal(b.version,2);
  assert.equal(b.series,a.id);
  assert.throws(()=>w.save(p,{...next,id:randomUUID()}),{status:409});
  const c=w.save(p,{...v,id:randomUUID(),copied:a.id});
  assert.equal(c.version,1);
  assert.equal(c.copied,a.id);
  assert.equal(c.series,c.id);
  assert.equal(w.open(p,a.id).latest,b.id);
  for(let i=0;i<11;i++)w.save(p,{...v,id:randomUUID()});
  const page=w.history(p);
  assert.equal(page.rows.length,12);
  assert.equal(page.before,c.id);
  assert.deepEqual(w.history(p,page.before).rows.map(row=>row.id),[b.id,a.id]);
  assert.deepEqual(w.history(other).rows,[]);
  const {createWebBuilds}=await import('../src/web-build.mjs');
  const builds=createWebBuilds({storageDirectory:join(home,'builds')});
  const start={east:0,north:0,up:60,heading:0,pitch:-15,lens:35};
  const cut=w.save(p,{...v,id:randomUUID(),data:{...data,shots:[{start,frames:24,motion:'ease'}]}});
  const makeBuild=async(take,opening)=>builds.assemble([{path:'index.html',content:Buffer.from(await walkHTML(take.data,null,opening))}],
    files=>store.landscapes.forRelease(opening).build(p,take.id,store.landscapes.view(p,take.id,new URLSearchParams()).suggestion,files));
  const first=await makeBuild(cut,false);
  const before=store.revisionWebBuild(p,first);
  store.close();
  store=null;
  const old=new DatabaseSync(path);
  try{old.exec('DROP TABLE landscape_race; DROP TABLE landscape_opening; PRAGMA user_version=275;')}finally{old.close()}
  store=openStudio(path);
  assert.deepEqual(store.landscapes.review(p,cut.id),{id:first,opening:false});
  assert.deepEqual(store.revisionWebBuild(p,first),before);
  assert.throws(()=>store.landscapes.forRelease(true).built(p,cut.id),{status:409});
  const copy=store.landscapes.save(p,{...v,id:randomUUID(),data:cut.data,copied:cut.id});
  const second=await makeBuild(copy,true);
  store.close();
  store=openStudio(path);
  assert.equal(store.revisionWebBuild(p,second).label,'Field trip · v1 (2)');
  assert.deepEqual(store.landscapes.review(p,copy.id),{id:second,opening:true});
  assert.deepEqual(store.landscapes.review(p,cut.id),{id:first,opening:false});
  assert.deepEqual(store.landscapes.open(p,c.id),c);
});
