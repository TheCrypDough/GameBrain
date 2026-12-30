import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {studio} from './fixtures/scene-studio.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {colorPanel} from '../src/levels/color.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const choice=(looks,p,base=null,style='anime')=>{
  const look={...startingLook(style),name:'Private look',direction:'Hidden instruction',avoid:'Hidden exclusion'};
  return looks.save(p,{action:'adopt',look,source:null,base});
};
const level=(data,patch)=>({id:uuid(),previous:null,copied:null,workflow:null,sources:[],data,...patch});

test('six game types can keep, fork and remove an exact project look without private direction',async t=>{
  const {p,other,store:{levels,looks}}=await studio(t);
  const adopted=choice(looks,p);
  const color={id:adopted.active.id,mix:68};
  const wrong=choice(looks,other);
  const data=levelKind('scroll').initial;
  for(const bad of [false,undefined,{...color,id:wrong.active.id},{...color,mix:100.1},{...color,mix:0},
    {...color,mix:'20'},{...color,direction:'Invent a grade'}]){
    assert.throws(()=>levels.save(p,level(data,{color:bad})));
  }
  const rows=[];
  for(const genre of ['scroll','stealth','shooter','quest','life','voxel']){
    const first=levels.save(p,level(levelKind(genre).initial,{color}));
    assert.equal(first.color.mix,68);
    assert.equal(first.color.version,1);
    rows.push(first);
  }
  choice(looks,p,adopted.base,'cartoon');
  for(const row of rows){
    const take=levels.open(p,row.id);
    assert.equal(take.color.id,color.id);
    assert.deepEqual(take.color.palette,adopted.active.look.palette);
    assert.ok(!Object.hasOwn(take.data,'color'));
    const surface=colorPanel({playerColor:take.color},true);
    assert.ok(surface.includes('id="lv-tones"'));
    for(const hidden of ['Private look','Hidden',p,color.id,'data-gain'])assert.ok(!surface.includes(hidden));
    assert.throws(()=>levels.save(p,level(row.data,{previous:row.id})),/Review the level colors/);
    const fork=levels.save(p,level(row.data,{copied:row.id,color}));
    assert.deepEqual(fork.color,take.color);
    const plain=levels.save(p,level(row.data,{previous:row.id,color:null}));
    assert.ok(!plain.color);
    assert.equal(levels.open(p,row.id).color.id,color.id);
  }
});

test('compare a grade in play and offline, and keep the chosen version on an older level',
  {skip:!browser,timeout:45000},async t=>{
  const {p,store,origin,accessKey,base}=await studio(t);
  const adopted=choice(store.looks,p);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(8000);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,130));});
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const levels=origin+base.replace('story-lab','levels');
  const lv=k=>page.locator('[data-lv-'+k+']');
  const shot=()=>lv('screen').screenshot();
  await page.goto(levels);
  const first=await shot();
  assert.equal(await lv('color').inputValue(),'');
  await lv('color').selectOption('project');
  await lv('color-mix').fill('88');
  assert.ok(await page.locator('[data-color-changed]').isVisible());
  const after=await shot();
  const transfer=await page.locator('#lv-tones').innerHTML();
  assert.ok(!first.equals(after));
  await lv('tones').uncheck();
  assert.ok(first.equals(await shot()));
  await lv('save').click();
  await page.waitForURL(levels+'/*');
  const saved=store.levels.open(p,page.url().split('/').at(-1));
  assert.equal(saved.color.mix,88);
  choice(store.looks,p,adopted.base,'cartoon');
  await page.reload();
  assert.equal(await lv('color').inputValue(),'saved');
  assert.ok(await lv('tones').isChecked());
  assert.equal(await lv('color-mix').inputValue(),'88');
  // The saved version adds controls above the canvas. Compare the exact transfer
  // independently of the fractional position at which the browser paints it.
  assert.equal(await page.locator('#lv-tones').innerHTML(),transfer);
  const kept=await shot();
  await lv('tones').uncheck();
  assert.ok(!kept.equals(await shot()));
  await lv('tones').check();
  await page.setViewportSize({width:360,height:810});
  assert.ok(await lv('color-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await lv('start').click();await lv('tones').uncheck();
  assert.ok(await lv('input').isVisible());
  await lv('back').click();
  const [download]=await Promise.all([page.waitForEvent('download'),lv('html').click()]);
  const out=await mkdtemp(join(tmpdir(),'gb-level-color-'));
  t.after(()=>rm(out,{recursive:true,force:true,maxRetries:3}));
  const file=join(out,'level.html');
  await download.saveAs(file);
  const html=await readFile(file,'utf8');
  for(const hidden of ['Private look','Hidden instruction','Hidden exclusion',saved.color.id,p])assert.ok(!html.includes(hidden));
  const offline=await app.newPage({viewport:{width:1040,height:800}});
  offline.on('pageerror',e=>issues.push(e.message));
  offline.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,130));});
  await offline.goto(pathToFileURL(file).href);
  const before=offline.locator('[data-lv-tones]');
  await before.waitFor({timeout:4000});
  assert.ok(await before.isChecked());
  const screen=offline.locator('[data-lv-screen]');
  const colored=await screen.screenshot();
  await before.uncheck();
  assert.ok(!colored.equals(await screen.screenshot()));
  assert.deepEqual(issues,[]);
});
