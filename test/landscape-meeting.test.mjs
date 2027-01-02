import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {visitDefaults} from '../src/figure/visit-rules.mjs';
import {dialogueGraph} from '../src/workspace/dialogue.mjs';
import {landKind,originalLand,landSettings} from '../src/landscape/plan.mjs';
import {createGrid,landscapePlants} from '../src/landscape/grid.mjs';
import {survey,arrival,distance} from '../src/landscape/traversal.mjs';
import {partner} from '../src/landscape/partner.mjs';
import {walkHTML} from '../src/landscape/portable.mjs';

const fields={
  name:'Rae <b>& "Tide"</b>',persona:'Unpublished motive',canon:'Private secret',
  greeting:'Where is the lighthouse?',fallback:'The tide is turning.',
  choice:'I lit the lamp.',return:'You lit the lamp. The boats came home.',
  trigger:'Private entrance cue',reaction:'Private prop',interrupt:'Private blocking',
  remember:'Private memory',forget:'Private boundary',offline:'Private advice'
};
const card={kind:'characters',fields};
const graph=dialogueGraph(card);

function rehearse(rules){
  const plan=landSettings(originalLand),grid=createGrid(plan);
  const site=survey(grid,plan,landscapePlants(grid,plan));
  const player=arrival(site),events=[];
  const visit=partner({graph,...visitDefaults,...rules},player,site,id=>events.push(id));
  function move(to){
    Object.assign(player,{east:to.east,north:to.north});
    visit.update(1/30,true);
  }
  return {...visit,player,events,site,move};
}

test('a promise requires fresh stops, survives an interruption and changes the return',()=>{
  const {site,act,status,events,guest,player,move,frame,subject}=rehearse({task:'two',after:'jump'});
  const home={...player};
  player.index=3;
  act('talk');
  assert.equal(status().line,fields.greeting);
  assert.ok(frame(true).lens);
  act('ask');
  assert.equal(subject.step.pose,'guard');
  act('interrupt');act('resume');act('choose');act('leave');act('return');
  assert.equal(status().kept,true);
  assert.equal(act('guide'),site.route[0]);
  move(site.route[1]);
  assert.equal(act('guide'),site.route[0]);
  move(site.route[0]);
  assert.equal(act('guide'),site.route[1]);
  move(site.route[1]);
  assert.equal(act('guide'),guest);
  act('return');
  assert.equal(status().line,'');
  move(home);act('return');
  assert.equal(status().line,fields.return);
  assert.equal(subject.step.pose,'jump');
  assert.deepEqual(events,['meet','refuse','interrupt','promise','kept','return']);
  act('leave');act('forget');
  assert.equal(status().line,fields.greeting);
  assert.equal(events.at(-1),'forget');
});

test('escorts follow an actual turn, catch up, wait on request and clear a one-time promise',()=>{
  const {player,guest,update,act,events,status}=rehearse({approach:'auto',forget:'once'});
  assert.deepEqual(events,['meet']);
  act('choose');act('leave');act('return');
  for(let i=0;i<180;i++){
    if(i<45)player.east+=.11;
    else if(i<90)player.north+=.11;
    update(1/30,i<90);
  }
  assert.ok(status().following);
  assert.ok(Math.abs(guest.east-player.east)<.1);
  assert.ok(distance(guest,player)>1.8&&distance(guest,player)<2.3);
  act('talk');act('wait');
  assert.equal(status().following,false);
  act('join');
  assert.equal(status().following,true);
  act('leave');
  assert.equal(status().kept,false);
  assert.equal(status().following,false);
  assert.deepEqual(events,['meet','promise','return','forget']);
});

test('forget rules and abandoning a task cannot unlock a saved line',()=>{
  for(const [forget,action] of [['interrupt','interrupt'],['offline','offline']]){
    const visit=rehearse({approach:'auto',forget});
    for(const id of ['choose','leave','return',action])visit.act(id);
    assert.equal(visit.status().kept,false);
    assert.equal(visit.status().following,false);
  }
  const v=rehearse({approach:'auto',task:'one'});
  v.act('choose');v.act('leave');v.act('abandon');v.act('return');
  assert.equal(v.status().line,fields.greeting);
  assert.equal(v.status().kept,false);
});

function make(s){
  const p=s.createProject({title:'In development',creator:'Private creator',media:'game',description:'Private about'});
  const {lead,jobs,goal,test}=workflows.get('characters');
  const {id}=s.workflows.save(p,{plan:{key:'characters',brief:'Private brief',lead,jobs,goal,test},request:randomUUID(),parent:null});
  const output=s.workflowOutputs.save(p,id,{request:randomUUID(),previous:0,sources:{},fields});
  const player=s.actors.save(p,{id:randomUUID(),data:{...defaultFigure,name:'Private traveller'},previous:null,design:null,workflow:null}).id;
  const visit=s.visits.save(p,id,output,{task:'one',player});
  const request={id:randomUUID(),previous:null,copied:null,title:'Private island',workflow:null,sources:[],
    data:{kind:landKind,land:originalLand,frame:{turn:-18,tilt:14,distance:225,clock:6},visit}};
  return {p,visit,player,id,output,request};
}

test('a saved meeting is pinned to its own project and the portable copy has only playable material',async t=>{
  const s=openStudio(':memory:');
  t.after(()=>s.close());
  const {p,visit,id,output,request,player}=make(s),q=make(s).p;
  const query=new URLSearchParams({visit});
  assert.throws(()=>s.landscapes.view(q,null,query),/visit/);
  assert.throws(()=>s.landscapes.save(q,request),/visit/);
  const saved=s.landscapes.save(p,request);
  for(const gap of ['normal','close','wide'])for(const after of ['jump','guard','greet'])
    s.visits.save(p,id,output,{after,gap});
  assert.ok(!s.visits.recent(p).some(row=>row.id===visit));
  const selection=s.landscapes.view(p,saved.id,new URLSearchParams());
  assert.equal(selection.meetings[0].id,visit);
  assert.equal(selection.visitId,visit);
  assert.equal(s.landscapes.view(p,null,query).playerId,player);
  await assert.rejects(walkHTML(saved.data),/visit/);
  const html=await walkHTML(saved.data,s.visits.open(p,visit));
  assert.match(html,/content="walkerrand"/u);
  assert.ok(html.includes(fields.greeting));
  for(const raw of [visit,player,p,id,output,fields.persona,fields.canon,'Private island','Private traveller'])
    assert.equal(html.includes(raw),false);
});

test('a phone can accept a visit, take back flight, return offline and see the same reply', {
  skip:!process.env.GAMEBRAIN_TEST_CHROMIUM,timeout:65000
},async t=>{
  const store=openStudio(':memory:'),key=randomUUID();
  const {p,visit,id,output,request}=make(store);
  const game=store.landscapes.save(p,request);
  const server=createStudioServer({store,accessKey:key,missionDispatch:false,runner:{}}).listen(0,'127.0.0.1');
  t.after(()=>{server.closeAllConnections();server.close();store.close();});
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const base=origin+'/studio/projects/'+p;
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:process.env.GAMEBRAIN_TEST_CHROMIUM,
    chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  await page.goto(base+'/workspace/'+id+'/output/'+output+'/meet?version='+visit);
  await page.locator('[data-visit-outside]').tap();
  await page.waitForSelector('[data-landscape]:not([inert])');
  assert.equal(await page.locator('[data-ls-visit]').inputValue(),visit);
  await page.locator('[data-ls-trip]').tap();
  const reply=key=>page.locator('[data-reply="'+key+'"]');
  const act=key=>reply(key).tap();
  const text=()=>page.locator('[data-partner-text]').innerText();
  await act('talk');
  assert.equal(await text(),fields.greeting);
  await page.locator('[data-tr-exit]').tap();
  const response=await page.request.get(base+'/landscape/'+game.id+'/play.html');
  assert.equal(response.status(),200);
  const content=await response.text();
  await page.goto('about:blank');
  await page.context().setOffline(true);
  await page.setContent(content);
  await act('talk');
  await act('choose');
  await act('leave');
  assert.equal(await reply('travel').innerText(),'Fly to beacon');
  // Interrupt before a slow touch driver can let the whole flight finish.
  // The next two flights use the real touch controls at their own speed.
  assert.ok(await reply('travel').evaluate(button=>{
    button.click();
    const moving=!!document.querySelector('[data-reply="cancel"]');
    document.querySelector('[data-tr-go="left"]').click();
    return moving;
  }));
  await reply('travel').waitFor({timeout:5000});
  await page.locator('[data-tr-go="left"]').tap();
  assert.equal(await reply('travel').innerText(),'Fly to beacon');
  await act('travel');
  await page.waitForFunction(()=>document.querySelector('[data-partner-panel]').textContent.includes('Promise kept.'));
  assert.equal(await reply('travel').innerText(),'Fly to partner');
  await act('travel');
  await act('return');
  assert.ok((await text()).includes(fields.return));
  assert.equal(await page.locator('[data-partner-name]').textContent(),fields.name);
  assert.equal(await page.locator('[data-partner-name] b').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.locator('[data-tr-reset]').tap();
  await act('talk');
  await page.waitForFunction(()=>!document.querySelector('[data-tr-map]').getClientRects().length);
  assert.equal(await text(),fields.greeting);
  assert.deepEqual(errors,[]);
});
