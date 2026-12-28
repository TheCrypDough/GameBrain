import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {initial} from '../src/quest/track.mjs';
import {trace,brief} from '../src/quest/party-review.mjs';
import {earlierOnline,defaults,partyShapes,readRules} from '../src/quest/party-roles.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {createHelms} from '../src/harbor/helms.mjs';
import {assemble,opportunities,partyTurn,directions,verdict} from '../src/quest/party-rules.mjs';

function create(s){
  const p=s.createProject({title:'Journey',description:'Private internal',media:'game',creator:'Studio'});
  const level=s.levels.save(p,{id:randomUUID(),previous:null,workflow:null,copied:null,sources:[],
    data:{...initial,title:'Lost lights',offer:'Find <maps> & friends'}});
  return {p,take:level.id};
}
test('2 to 4 heroes can meet, trade supplies, resolve a vote and collect once per traveler',()=>{
  for(const size of [2,3,4]){
    let g=assemble(size);
    const play=(seat,...moves)=>{
      for(const key of moves)g=partyTurn(initial,g,seat,key);
    };
    play(0,'maker','decline','go1','gather','gather');
    assert.throws(()=>play(0,'give1'));
    play(1,'envoy','go1');
    const before=g;play(0,'give1');
    assert.equal(before.heroes[0].stock,4);
    assert.equal(g.heroes[1].stock,1);
    play(1,'go3','recruit','go4','guide');
    assert.throws(()=>play(0,'give1'));
    play(0,'go2','craft','go4');
    assert.throws(()=>play(0,'unlock'));
    assert.equal(g.finder,1);
    play(0,'go5','second','first');
    assert.equal(verdict(g),'');
    assert.throws(()=>play(0,'first'));
    assert.match(directions(initial,g,0).goal,/Waiting/);
    play(1,'go5','second');
    for(let i=2;i<size;i++)play(i,'envoy','go1','gather','go3','recruit','go5','first');
    const choice=size===2?'second':'first';
    assert.equal(verdict(g),choice);
    for(const [i,player] of g.heroes.entries()){
      assert.equal(player.end,choice);
      assert.throws(()=>play(i,'first'));
      play(i,'go3','go0','claim');
      assert.throws(()=>play(i,'claim'));
      if(choice==='first'){
        if(i===0)play(i,'go1','gather','go3','recruit','go0');
        else play(i,'go1','gather','gather','go2','craft','go0');
      }
      play(i,'go3','go6','leave');
      assert.deepEqual(opportunities(initial,g,i),[]);
    }
    assert.ok(g.heroes.every(m=>m.finished&&m.xp===8));
  }
});
test('quest party checkpoints survive restart and retries cannot duplicate a move',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-party-'));
  const file=join(dir,'studio.sqlite');
  let s=openStudio(file);
  t.after(async()=>{s?.close();await rm(dir,{recursive:true,maxRetries:3});});
  const {p,take}=create(s),other=create(s),id=randomUUID(),key=randomUUID();
  const move={message:key,seat:0,action:'maker',expect:0};
  s.parties.create(p,take,id,2);
  s.parties.act(p,id,move);
  assert.equal(s.parties.create(p,take,id,2).step,1);
  assert.throws(()=>s.parties.open(other.p,id),/in this project/);
  assert.throws(()=>s.parties.create(other.p,take,randomUUID(),2),/in this project/);
  assert.throws(()=>s.parties.create(p,take,id,3),/another party/);
  assert.throws(()=>s.parties.act(p,id,{...move,action:'envoy'}),/already/);
  assert.throws(()=>s.parties.act(p,id,{...move,seat:1,message:randomUUID()}),/party moved/);
  assert.throws(()=>s.parties.act(p,id,{...move,expect:1,message:randomUUID(),action:'claim'}),/unavailable/);
  s.parties.act(p,id,{...move,seat:1,message:randomUUID(),expect:1});
  s.close();s=null;s=openStudio(file);
  const room=s.parties.act(p,id,move);
  assert.equal(room.step,2);
  assert.equal(room.feed.length,2);
  for(let i=0;i<12;i++)s.parties.create(p,take,randomUUID(),4);
  assert.equal(s.parties.history(p,take,s.parties.history(p,take).before).rows[0].id,id);
});

test('custom rules apply across hubs and stay separate from old missions and active seats',()=>{
  for(const [id,job] of workflows.get('online').jobs){
    assert.equal(expectedShape('online',id,job),partyShapes[id]);
    assert.notEqual(expectedShape('online',id,earlierOnline[id]),partyShapes[id]);
  }
  const rules=readRules({...defaults(),share:'Anywhere',stock:2,tie:'P1',hold:45});
  assert.throws(()=>readRules({...rules,hold:1440}));
  let g=assemble(2,rules.stock);
  const play=(seat,...moves)=>{for(const key of moves)g=partyTurn(initial,g,seat,key,rules);};
  play(0,'maker','go3');
  play(1,'envoy','give0');
  assert.equal(g.heroes[0].stock,3);
  play(1,'go3','recruit','go4','guide','go5','first');
  play(0,'go5','second');
  assert.equal(g.finder,1);
  assert.equal(g.heroes[1].end,'second');
  let ms=0;
  const leases=createHelms(()=>ms);
  const token=leases.take('room',1,'session',45000);
  ms=21000;leases.check('room',1,'session',token);
  ms=65000;assert.equal(leases.occupied('room')[1],true);
  ms=66000;assert.equal(leases.occupied('room')[1],false);
});

async function studio(t){
  const s=openStudio(':memory:'),key=randomUUID(),{p,take}=create(s);
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  async function login(){
    const res=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
    return res.headers.get('set-cookie').split(';')[0];
  }
  return {s,origin,p,take,base:origin+'/studio/projects/'+p,login};
}
test('live seat keys are temporary and bound to the signed-in session',async t=>{
  const {s,origin,p,take,base,login}=await studio(t),id=randomUUID();
  s.parties.create(p,take,id,4);
  const a=await login(),b=await login();
  const send=(cookie,fields)=>fetch(base+'/parties/play/'+id+'/live',{method:'POST',redirect:'manual',
    headers:{origin,cookie},body:new URLSearchParams(fields)});
  const grab={op:'take',seat:3};
  assert.notEqual((await send('',grab)).status,200);
  const {token}=await (await send(a,grab)).json();
  assert.ok(token);
  assert.equal((await send(b,grab)).status,409);
  assert.equal((await send(b,{op:'stay',seat:3,token})).status,409);
  const r=await (await send(a,{op:'watch'})).text();
  assert.ok(!r.includes(token));
  const move={op:'move',seat:3,token,expect:0,message:randomUUID(),action:'envoy'};
  assert.equal((await send(b,move)).status,409);
  assert.equal((await send(a,move)).status,200);
  assert.equal((await send(a,move)).status,200);
  const stale=await send(a,{...move,message:randomUUID()});
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).retained,true);
  assert.equal((await send(a,{op:'release',seat:3,token})).status,200);
  assert.equal((await send(a,move)).status,409);
  assert.equal((await send(b,grab)).status,200);
  assert.equal(s.parties.open(p,id).step,1);
});

test('replays reconstruct an exact turn across checkpoints and leave out private and authored text',t=>{
  const s=openStudio(':memory:');t.after(()=>s.close());
  const {p,take}=create(s),other=create(s),key=randomUUID();
  s.parties.create(p,take,key,2);
  let step=0;
  const play=(seat,action)=>s.parties.act(p,key,{message:randomUUID(),seat,action,expect:step++});
  play(0,'maker');play(1,'envoy');
  for(let i=0;i<35;i++)play(0,i%2?'go0':'go1');
  play(0,'gather');play(1,'go1');
  const current=play(0,'give1');
  const {moves,rules,saved}=s.parties.recording(p,key);
  const replay=trace(saved.data,rules,moves);
  assert.equal(replay.at(32).heroes[0].here,0);
  assert.equal(replay.at(39).heroes[0].stock,2);
  assert.deepEqual(replay.at(40),current.group);
  assert.equal(replay.at(40).heroes[1].stock,1);
  const handoff=brief(replay,rules,40);
  assert.match(handoff,/Total supplies stayed/);
  for(const text of [key,p,take,'Find <maps>','Amber','Briar Quay','Lost lights'])assert.ok(!handoff.includes(text));
  assert.throws(()=>s.parties.recording(other.p,key),/this project/);
  assert.throws(()=>s.parties.recording(p,key,42,41),/recorded/);
  assert.throws(()=>s.parties.recording(p,key,38,39),/recorded/);
  play(1,'gather');
  assert.deepEqual(s.parties.recording(p,key,40,39).moves,moves);
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('two signed-in windows play, trade, rejoin and see one decision on a narrow screen',
 {skip:!browser,timeout:73000},async t=>{
  const {origin,s,base,p,take,login}=await studio(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const errors=[];
  async function screen(width){
    const page=await app.newPage({hasTouch:true,viewport:{width,height:812}});
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(12500);
    const [name,value]=(await login()).split('=');
    await page.context().addCookies([{name,value,url:origin}]);
    return page;
  }
  const a=await screen(1140),b=await screen(375);
  await a.goto(base+'/levels/'+take);
  await a.getByText(/Play together ·/).tap();
  await a.getByText('Start private party').tap();
  await a.waitForURL('**/parties/play/*');
  const url=a.url();
  await b.goto(url);
  await a.getByText('Join P1').tap();
  await b.getByText('Join P2').tap();
  let step=0;
  async function play(page,...actions){
    await page.getByText('Move '+step,{exact:true}).waitFor();
    for(const action of actions){
      await page.locator('[data-pq-act="'+action+'"]').tap();
      await page.getByText('Move '+(++step),{exact:true}).waitFor();
    }
  }
  await play(a,'maker','go1','gather','gather');
  await play(b,'envoy','go1');
  await play(a,'give1','go2','craft','go4','unlock','go5','second');
  await play(b,'go3','recruit','go5','first','go3','go0','claim','go3','go6','leave');
  await b.getByRole('button',{name:'Switch seats'}).tap();
  await b.getByText('Join P2').tap();
  await b.getByText(initial.echoB).waitFor();
  await play(a,'go3','go0','claim','go3','go6','leave');
  for(const page of [a,b]){
    await page.getByText('Party across the pass').waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  const id=url.split('/').at(-1);
  const recording=await screen(375);
  await recording.goto(base+'/parties/review/'+id);
  const el=name=>recording.locator('[data-rp-'+name+']');
  await el('result').filter({hasText:'earned'}).waitFor();
  await recording.locator('[data-rp-jump="Trade"]').tap();
  await el('result').filter({hasText:'Total supplies'}).waitFor();
  const link=await el('pin').getAttribute('href');
  await recording.getByText('Ask about this move').tap();
  const draft=recording.locator('textarea');
  assert.match(await draft.inputValue(),/Total supplies/);
  await draft.fill('Why did the supplies move here?');
  await recording.locator('[data-rp-jump="Ballot"]').tap();
  assert.match(await draft.inputValue(),/second/);
  await recording.locator('[data-rp-jump="Trade"]').tap();
  assert.equal(await draft.inputValue(),'Why did the supplies move here?');
  assert.ok(await recording.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  const [target]=await Promise.all([recording.context().waitForEvent('page'),
    recording.getByText('Open draft in Workspace ↗').tap()]);
  assert.equal(await target.locator('#ws-brief').inputValue(),'Why did the supplies move here?');
  assert.match(link,/through=\d+&move=\d+$/);
  await recording.goto(new URL(link,origin).href);
  await el('result').filter({hasText:'Total supplies'}).waitFor();
  assert.equal(s.parties.open(p,id).step,step);
  assert.deepEqual(errors,[]);
});
