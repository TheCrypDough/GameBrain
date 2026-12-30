import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {initial,pack,readLevel,unpack} from '../src/quest/track.mjs';
import {moment,replay,saveRun,readRun,actions} from '../src/quest/rules.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';
import {replies,cueAt,response,moods} from '../src/quest/replies.mjs';
import {replyPose} from '../src/quest/portrait.mjs';
import {defaultFigure,readFigure} from '../src/figure/recipe.mjs';
import {keysAt,poseAt} from '../src/figure/poses.mjs';

test('a reaction follows the committed choice, survives a play save and disappears at the pass',()=>{
  const d={...initial,acceptLine:'I can breathe again.',routeLine:'The tower waits.',inviteLine:'My prices have changed.',
    welcomeLine:'You’re family.',joinedLine:'Stay close.',firstFace:'grin',secondFace:'hurt',refusedFace:'surprise'};
  assert.equal(pack(initial).version,1);
  assert.equal(pack(d).version,3);
  assert.deepEqual(unpack(pack(d),d.title),d);
  assert.throws(()=>unpack({...pack(d),version:2}));
  assert.throws(()=>unpack({...pack(initial),version:3}));
  for(const invalid of [{offerFace:'__proto__'},{firstFace:null},{acceptedFace:[]},{routeLine:''},
    {inviteLine:'x'.repeat(161)},{joinedLine:'a\nb'},{otherFace:'grin'}]){
    assert.throws(()=>readLevel({...d,...invalid}));
  }
  const seen=new Set();
  function check(data,m,cue){
    assert.equal(cueAt(data,m),cue);
    if(!cue)return;
    seen.add(cue);
    const {role,words,key}=response(data,cue,m.hero);
    assert.equal(words,data[key]);
    assert.deepEqual(moment(data,m),{speaker:data[role],text:words});
  }
  const withMoves=(cue,...path)=>check(d,replay(d,path),cue);
  withMoves('offer');
  withMoves('refused','maker','decline');
  withMoves('accepted','maker','decline','accept');
  withMoves('invite','envoy','go3');
  withMoves('joined','maker','go1','gather','go3','recruit');
  withMoves('relic','maker','go1','gather','go2','craft','go4','unlock','go2','go0');
  const free={...d,favor:1};
  check(free,replay(free,['envoy','go3']),'welcome');
  assert.ok(actions(d,replay(d,['envoy','go3'])).find(x=>x.key==='recruit').label.includes('1 '+d.supply));
  for(const end of ['first','second']){
    const rows=rehearse(d,'maker',end,'decline');
    const moves=rows.slice(0,rows.findIndex(r=>r.key==='claim')).map(r=>r.key);
    const save=saveRun(d,moves);
    const home=replay(d,readRun(d,save));
    check(d,home,end);
    assert.equal(response(d,end).face,end==='first'?'grin':'hurt');
    assert.throws(()=>readRun({...d,firstFace:'smile'},save));
    check(d,rows.at(-1).after,'');
  }
  assert.deepEqual(seen,new Set(Object.keys(replies)));
});

test('each game expression performs its own valid studio pose at the final frame',()=>{
  const results=new Set();
  for(const look of Object.keys(moods)){
    const figure=readFigure(replyPose(defaultFigure,look));
    const keys=keysAt(figure.poses.still,96);
    const at=poseAt(keys,96,13);
    assert.deepEqual(at,poseAt(keys,96,14));
    assert.ok(poseAt(keys,96,0).every(i=>!i));
    results.add(JSON.stringify(at));
  }
  assert.equal(results.size,Object.keys(moods).length);
});

test('direct a reply on a phone, recognize the exact performance in play and keep it offline',
  {skip:!chrome,timeout:65000},async t=>{
    const {base,launch,s,p,cookie,tmp}=await stageHost(t);
    const page=await (await launch()).newPage({viewport:{width:375,height:812},hasTouch:true,
      reducedMotion:'reduce',acceptDownloads:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(12000);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    const q=k=>page.locator('[data-q-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
    const act=k=>q('action="'+k+'"').tap();
    const look=async k=>{
      await q(k).waitFor();
      return q(k).evaluate(canvas=>canvas.toDataURL());
    };
    await page.goto(base+'/levels?genre=quest');
    const line='I will remember that & <wait>.';
    await q('direct').locator('summary').tap();
    await q('cue').selectOption('refused');
    await q('expression').selectOption('grin');
    await q('spoken').fill(line);
    assert.equal(await q('field="refusal"').inputValue(),line);
    const chosen=await look('try-face');
    assert.ok(chosen.length>5000);
    await q('cue').selectOption('accepted');
    await q('expression').selectOption('resolve');
    await q('spoken').fill('Then bring it home.');
    assert.notEqual(await look('try-face'),chosen);
    assert.equal(await q('count').innerText(),'Turn 0');
    await act('maker');await act('decline');
    assert.equal(await q('line').innerText(),line);
    assert.equal(await look('face'),chosen);
    await act('accept');
    assert.equal(await look('face'),await look('try-face'));
    assert.equal(await q('line').innerText(),'Then bring it home.');
    await q('natural').tap();
    assert.equal(await q('count').innerText(),'Turn 3');
    assert.match(await q('line').innerText(),/Open Sunken/);
    await q('back').tap();
    assert.equal(await look('face'),chosen);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await lv('save').tap();await lv('html').waitFor();
    const saved=s.levels.open(p,page.url().split('/').at(-1));
    assert.equal(saved.data.refusedFace,'grin');
    assert.equal(saved.data.acceptLine,undefined);
    assert.equal(saved.data.acceptedFace,'resolve');
    const [download]=await Promise.all([page.waitForEvent('download'),lv('html').tap()]);
    const file=join(tmp,'replies.html');await download.saveAs(file);
    await lv('file').setInputFiles({name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack(initial)))});
    await q('direct').locator('summary').tap();
    await q('cue').selectOption('refused');
    assert.equal(await q('expression').inputValue(),'');
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);await act('maker');await act('decline');
    assert.equal(await q('face').getAttribute('aria-label'),'Break into a grin');
    assert.equal(await q('line').innerText(),line);
    assert.equal(await look('face'),chosen);
    await act('go1');assert.ok(await q('face').isHidden());
    await page.addInitScript(()=>{const orig=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(k,...args){return k.startsWith('webgl')?null:orig.call(this,k,...args);};});
    await page.reload();await act('maker');await act('decline');
    assert.equal(await q('line').innerText(),line);
    assert.ok(await q('face').isHidden());
    assert.deepEqual(errors,[]);
  });
