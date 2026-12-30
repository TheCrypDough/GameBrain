import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {chromium} from 'playwright-core';
import {firstAction} from '../src/cels/study.mjs';
import {layout} from '../src/patrol/track.mjs';
import * as patrol from '../src/patrol/physics.mjs';
import {replayInputs} from '../src/production/level-input.mjs';
import {pictureFor} from '../src/production/picture.mjs';
import {studio} from './fixtures/scene-studio.mjs';
import {firstOutput} from '../src/production/plan.mjs';
import {fromPiece} from '../src/production/starters.mjs';

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;

test('a silent scene preserves both performances without dialogue, sound or personal notes',()=>{
  const beat={speaker:'nod',listener:'lean',offset:5,lag:3,span:24,power:80};
  const plan={title:'Private title',shots:[],a:{},b:{},sound:{a2:{version:'private',at:11,beat}},balance:'a',
    cues:[{text:'Private line'}],site:{id:'private',clock:0},style:{look:'Private look',step:1}};
  const cast=['Private A','Private B'].map(name=>({data:{name}}));
  const picture=pictureFor({filmStage:{open:()=>({cast,plan})}},{kind:'scene',project:'test'});
  assert.doesNotMatch(JSON.stringify(picture),/private|sound|cues|balance/iu);
  assert.deepEqual(picture.plan.acting,{
    a:[{move:'nod',peak:16,span:24,power:.8}],b:[{move:'lean',peak:19,span:24,power:.8}]
  });
  assert.equal(plan.sound.a2.beat,beat);
});

async function pictures(t){
  const {store,p,other,send,origin,accessKey}=await studio(t);
  const {production,cels,filmStage,levels}=store;
  const {work}=production;
  const plan=production.save(p,{id:uuid(),parent:null,vision:'Private story notes.',
    outputs:[{...firstOutput('game'),name:'The lookout',action:'Two friends at a plaza. Two shots. A 6 second anime scene.'},
      {...firstOutput('film'),name:'Private film'}]});
  const [piece,otherPiece]=plan.outputs;
  const latest=()=>work.list(p,piece.id).rows[0];
  const drawing=(title,fps,hold)=>{
    const clip=firstAction(fromPiece(store,p,piece.id,'cels'));
    clip.name=title;clip.fps=fps;
    clip.poses=clip.poses.slice(0,4);
    for(const pose of clip.poses){pose.hold=hold;pose.note='Private dialogue';}
    work.keep(p,'drawing',{production:piece.id,previous:null,workflow:null,id:uuid(),clip},
      (body,token)=>cels.save(p,body,token));
    return latest();
  };
  const scene=(title,light)=>{
    const {plan,a,b}=fromPiece(store,p,piece.id,'stage');
    plan.title=title;
    if(light)plan.light=light;
    const preview=b?{a,b}:{a};
    work.keep(p,'scene',{production:piece.id,id:uuid(),partner:b?'stand-in':null,preview,plan},
      (body,token)=>filmStage.firstScene(p,null,body,token));
    return latest();
  };
  const level=(genre,settings={})=>{
    const {data}=fromPiece(store,p,piece.id,'levels',genre);
    data.title='Private level';
    Object.assign(data,settings);
    work.keep(p,'level',{production:piece.id,previous:null,workflow:null,id:uuid(),copied:null,sources:[],data},
      (body,token)=>levels.save(p,body,token));
    return latest();
  };
  const path='/studio/projects/'+p+'/production/'+plan.id+'/'+piece.id;
  const link=(a,b)=>origin+path+'?compare='+a.id+'&with='+b.id+'#compare-saves';
  return {store,p,other,work,piece,otherPiece,path,link,send,origin,accessKey,scene,level,drawing};
}

test('picture previews only expose the linked visual version within the selected plan',async t=>{
  const {p,other,work,piece,otherPiece,path,send,drawing,scene,level}=await pictures(t);
  const rows=[drawing('Private pose',12,3),scene('Private scene'),level('quest'),level('life')];
  for(const row of rows){
    const url=path+'/picture?work='+row.id;
    const response=await send(url);
    assert.equal(response.status,200);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const data=await response.json();
    assert.equal(data.kind,row.kind);
    assert.doesNotMatch(JSON.stringify(data),/private|dialogue|Studio lead|Studio partner|Studio guest/i);
    if(data.plan)assert.ok(!['sound','cues','balance','title'].some(key=>Object.hasOwn(data.plan,key)));
    assert.equal((await send(url.replace(piece.id,otherPiece.id))).status,404);
    assert.equal((await send(url.replace(p,other))).status,404);
    assert.equal((await send(url+'&work='+row.id)).status,400);
    assert.notEqual((await send(url,undefined,false)).status,200);
    assert.equal((await send(path+'/picture?work='+row.versionId)).status,404);
  }
  assert.deepEqual(work.list(p,piece.id).rows,rows.reverse());
});

test('compare motion by time or progress and inspect six maps on a phone',{skip:!chrome,timeout:60000},async t=>{
  const {p,work,piece,link,origin,accessKey,scene,level,drawing}=await pictures(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(10000);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const el=s=>ui.locator(s),at=k=>el('[data-view-'+k+']');
  const labels=()=>at('label').allTextContents();
  const slide=async(k,n)=>at(k).evaluate((node,n)=>{node.value=n;node.dispatchEvent(new Event('input'));},n);
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  async function compare(a,b){
    await ui.goto(link(a,b));
    await ui.waitForFunction(()=>document.querySelectorAll('[data-view-frame][data-ready]').length===2||
      !!document.querySelector('[data-view-status]')?.textContent);
    assert.equal(await at('status').textContent(),'');
    assert.equal(await el('.pp-screens a').first().getAttribute('href'),a.href);
    assert.equal(await el('.pp-screens a').last().getAttribute('href'),b.href);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  const first=drawing('Start',8,2),second=drawing('Longer',12,6);
  await compare(first,second);
  assert.equal(await at('scrub').getAttribute('max'),'23');
  await slide('scrub',12);
  assert.deepEqual(await labels(),['Pose 4 of 4 · Frame 8 / 8','Pose 3 of 4 · Frame 13 / 24']);
  await at('progress').check();
  assert.deepEqual(await labels(),['Pose 3 of 4 · Frame 5 / 8','Pose 3 of 4 · Frame 13 / 24']);
  await el('[data-side="1"]').tap();
  assert.equal(await at('frame').first().isVisible(),false);
  await el('[data-view-step="1"]').tap();
  await el('[data-side="both"]').tap();
  assert.equal(await at('scrub').inputValue(),'13');
  await slide('scrub',23);
  assert.match((await labels())[0],/8 \/ 8$/);
  await at('play').tap();
  await ui.waitForFunction(()=>Number(document.querySelector('[data-view-scrub]').value)<23);
  await el('#compare-saves>summary').tap();
  await ui.waitForFunction(()=>document.querySelector('[data-view-play]').textContent==='Play');
  const day=scene('First light'),night=scene('Amber','amber');
  await compare(day,night);
  await slide('scrub',90);
  assert.match((await labels())[0],/Shot 2 of 2 · Frame 91/);
  assert.ok(await el('canvas[role=img]').first().evaluate(c=>c.toDataURL().length>4000));
  await el('#compare-saves').evaluate(n=>n.scrollIntoView({block:'start'}));
  await ui.waitForFunction(()=>{
    const floating=document.querySelector('.gb-coach:not([data-dock=off])');
    if(!floating)return true;
    const a=floating.getBoundingClientRect(),b=document.querySelector('[data-views]').getBoundingClientRect();
    return a.bottom<=b.top||a.top>=b.bottom||a.right<=b.left||a.left>=b.right;
  });
  await el('[data-side="split"]').tap();
  await slide('wipe',35);
  await at('expand').tap();
  await el('dialog[open] [data-view-scrub]').waitFor();
  assert.equal(await at('scrub').inputValue(),'90');
  assert.ok(await el('.pp-monitor').first().evaluate(n=>{
    const r=n.getBoundingClientRect(),b=document.querySelectorAll('.pp-monitor')[1].getBoundingClientRect();
    return r.x===b.x&&r.y===b.y&&r.width===b.width&&r.height===b.height&&getComputedStyle(n).clipPath.includes('65%');
  }));
  await ui.keyboard.press('Escape');
  await el('details>[data-views]').waitFor();
  assert.equal(await at('scrub').inputValue(),'90');
  assert.equal(await at('wipe').inputValue(),'35');
  assert.ok(await at('expand').evaluate(n=>document.activeElement===n));
  await compare(level('shooter'),level('stealth'));
  assert.deepEqual(await labels(),['Arena layout','Patrol routes']);
  assert.equal(await at('time').isVisible(),false);
  await compare(level('quest'),level('voxel'));
  assert.deepEqual(await labels(),['Quest map','Island from above']);
  await compare(level('life'),level('scroll'));
  await slide('column',40);
  assert.deepEqual(await labels(),['Starting rooms','Tiles 41–64']);
  await ui.route('**/picture?work='+second.id,r=>r.abort());
  await ui.goto(link(first,second));
  await at('time').waitFor();
  assert.match((await labels())[1],/unavailable/);
  assert.equal(await at('scrub').getAttribute('max'),'7');
  assert.equal(work.list(p,piece.id).rows.length,10);
  assert.deepEqual(errors,[]);
});

test('trial links resolve only eligible controls on a specific pair, source and active piece',async t=>{
  const {p,piece,work,send,otherPiece,level,drawing}=await pictures(t);
  const before=level('quest',{theme:'Neon',first:'Trust the captain'});
  const now=level('quest',{theme:'Harvest',first:'Hide the key'});
  const token=[piece.id,before.id,now.id,'theme'].join('.');
  const url=now.href+'?trySetting='+token;
  assert.equal((await send(url)).status,200);
  for(const link of [url+'&trySetting='+token,url+'&idea=1',url.replace('theme','first'),
    url.replace('theme','__proto__'),url.replace(piece.id,otherPiece.id),url.replace(now.href,before.href),
    url.replace(before.id,level('scroll').id),url.replace(before.id,drawing('Look',10,4).id)]){
    assert.ok([400,404].includes((await send(link)).status),link);
  }
  const {alternatives}=work.pair(p,piece.id,before.id,now.id);
  assert.deepEqual(alternatives.map(o=>[o.label,o.was,o.now]),[['Landscape','Neon','Harvest']]);
  assert.doesNotMatch(JSON.stringify(alternatives),/captain|the key/iu);
});

test('one chosen change previews in the actual editor and keeps both originals on save',{skip:!chrome,timeout:80000},async t=>{
  const {store,p,work,piece,link,origin,accessKey,scene,level,drawing}=await pictures(t);
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(9000);
  const errors=[],el=s=>ui.locator(s);
  ui.on('pageerror',e=>errors.push(e.message));
  const ledger=()=>work.list(p,piece.id).rows;
  await ui.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  async function start(a,b,key){
    await ui.goto(link(a,b));
    const field=el('[data-try-form] select');
    await field.selectOption([piece.id,a.id,b.id,key].join('.'));
    const total=ledger().length;
    if(key==='pace'){
      await el('#record > summary').tap();
      const observed=el('#record [name=observed]');
      await observed.fill('Keep this unfinished report here.');
      const pending=ui.context().waitForEvent('page',{timeout:9000});
      await el('[data-choice-ask]').tap();
      const other=await pending;
      await other.waitForURL(u=>u.searchParams.get('studioWork')?.endsWith('.pace'));
      assert.equal(await other.evaluate(()=>window.opener),null);
      await other.close();
      assert.equal(await observed.inputValue(),'Keep this unfinished report here.');
      await observed.fill('');
    }
    await el('[data-try-preview]').tap();
    await ui.waitForURL(u=>u.searchParams.get('trial')==='1'&&u.searchParams.get('decision')===key);
    await ui.waitForFunction(()=>document.querySelectorAll('[data-ready][data-view-frame]').length===2||
      !!document.querySelector('[data-view-status]')?.textContent);
    assert.equal(await el('[data-view-status]').textContent(),'',key);
    assert.equal(await el('.pp-screens b').first().textContent(),'Trial');
    const sources=await el('[data-view-frame]').evaluateAll(nodes=>nodes.map(n=>n.dataset.viewFrame));
    assert.ok(sources.every(src=>src.endsWith('work='+b.id)));
    assert.equal(await field.inputValue(),[piece.id,a.id,b.id,key].join('.'));
    const scrub=el('[data-view-scrub]');
    const jump=n=>scrub.evaluate((r,n)=>{r.value=n;r.dispatchEvent(new Event('input'));},n);
    await jump(60);
    const texts=()=>el('[data-view-label]').allTextContents();
    const labels=await texts();
    const different=()=>el('.pp-screens canvas').evaluateAll(nodes=>nodes[0].toDataURL()!==nodes[1].toDataURL());
    if(['pace','light','theme','fov','biome'].includes(key))assert.ok(await different(),key);
    if(key==='hold-2')assert.deepEqual(labels,['Pose 4 of 4 · Frame 18 / 18','Pose 4 of 4 · Frame 20 / 20']);
    await jump(0);await jump(60);
    assert.deepEqual(await texts(),labels);
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(b.kind==='level'){
      const drills=el('[data-view-route]');
      if(await drills.isEnabled()){
        await drills.selectOption({index:1});
        assert.equal(await scrub.inputValue(),'0');
      }
      await jump(1000);
      assert.equal(await el('[data-view-status]').textContent(),'',key);
    }
    assert.equal(ledger().length,total);
    await el('[data-try-form] button').tap();
    await ui.waitForURL(u=>u.pathname===b.href&&u.searchParams.has('trySetting'));
    await el('[data-try-change]').waitFor();
    assert.equal(await el('[data-try-change] a').getAttribute('href'),link(a,b).slice(origin.length));
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  async function keep(selector){
    const [now,before]=ledger();
    await el(selector).tap();
    await ui.waitForURL(u=>!u.searchParams.has('trySetting')&&u.pathname!==now.href);
    const [change,two,one]=ledger();
    assert.equal(change.href,new URL(ui.url()).pathname);
    assert.deepEqual([two,one],[now,before]);
    return change;
  }
  const initial=drawing('Slow reveal',8,3),last=drawing('New ink',24,5);
  await start(initial,last,'hold-2');
  const saved=await keep('[data-cel="save"]');
  const original=store.cels.open(p,last.versionId).clip;
  const revised=store.cels.open(p,saved.versionId).clip;
  assert.deepEqual(revised.poses.map(row=>row.hold),[5,5,3,5]);
  original.poses[2].hold=3;
  assert.deepEqual(revised,original);
  const sunset=scene('Last light','amber'),blue=scene('Pier at night','frost');
  await start(sunset,blue,'light');
  const sceneChange=await keep('[data-fs-save]');
  const read=r=>store.filmStage.open(p,r.href.split('/').at(-3),r.versionId);
  assert.equal(read(blue).plan.light,'frost');
  assert.deepEqual(read(sceneChange).plan,{...read(blue).plan,light:'amber'});
  assert.deepEqual(read(sceneChange).cast,read(blue).cast);
  for(const [genre,key,old,value] of [
    ['scroll','theme','Moonrise','Rainforest'],['stealth','pace',1,2],['shooter','fov',55,85],
    ['life','home','Loft','Garden'],['quest','theme','Snow','Verdant'],['voxel','biome','Valley','Snow']
  ]){
    const a=level(genre,{[key]:old,title:'Before'}),b=level(genre,{[key]:value,title:'Newest'});
    await start(a,b,key);
    const item=await keep('[data-lv-save]');
    const base=store.levels.open(p,b.versionId).data;
    assert.equal(base[key],value);
    assert.deepEqual(store.levels.open(p,item.versionId).data,{...base,[key]:old});
  }
  assert.equal(ledger().length,24);
  assert.equal(store.missions.list(p,1).length,0);
  assert.deepEqual(errors,[]);
});

test('the same fixed inputs preserve the new floor plan and can be replayed backwards',async t=>{
  const {p,path,store,piece,work,send,level}=await pictures(t);
  const a=level('stealth',{pace:1,route:'Gallery'}),b=level('stealth',{pace:2,route:'Hangar'});
  const url=path+'?compare='+a.id+'&with='+b.id+'&decision=pace&trial=1';
  const {alternatives}=work.pair(p,piece.id,a.id,b.id);
  const option=alternatives.find(o=>o.id==='pace');
  const {data}=store.levels.open(p,b.versionId);
  const world=layout(data),trial={...data,[option.key]:option.was};
  assert.equal(trial.route,'Hangar');
  const at=replayInputs(patrol,'stealth',trial,world,0),original=replayInputs(patrol,'stealth',data,world,0);
  const location=r=>r.guards.map(g=>[g.x,g.y]);
  const point=location(at(60));
  assert.notDeepEqual(location(original(60)),point);
  at(180);at(0);
  assert.deepEqual(location(at(60)),point);
  const page=await send(url);
  assert.equal(page.status,200);
  const text=await page.text();
  assert.equal(text.split('/picture?work='+b.id).length,3);
  assert.ok(!text.includes('/picture?work='+a.id));
  for(const bad of [url+'&trial=1',url.replace('&decision=pace',''),url.replace('pace','title'),url.replace('trial=1','trial=2')])
    assert.ok([400,404].includes((await send(bad)).status),bad);
});
