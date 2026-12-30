import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {createWebBuilds} from '../src/web-build.mjs';
import {scenery} from '../src/levels/scenery.mjs';
import {stageModel} from '../src/figure/stage-glb.mjs';
import {coverage,pieceFor,readStage} from '../src/figure/stage.mjs';
import {levelStart} from '../src/levels/pitch.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {expectedShape} from '../src/workspace/deliverable.mjs';
import {roomRoute} from '../src/workspace/production-route.mjs';
import {initial,options,pack,unpack,readLevel} from '../src/quest/track.mjs';
import {arrival} from '../src/quest/arrival.mjs';
import {actions,moment,turn,saveRun,readRun,replay} from '../src/quest/rules.mjs';
import {rehearse} from '../src/quest/rehearse.mjs';
import {earlierQuest,questShapes,questSetting} from '../src/quest/roles.mjs';

test('quest versions reject unreachable places, invalid links and duplicate choices',()=>{
  const wire=pack(initial);
  assert.deepEqual(unpack(wire,initial.title),initial);
  for(const invalid of [{theme:'No'},{extra:true},{town:initial.camp},{second:initial.first},{maker:' '},
    {keeper:'A\nB'},{yield:'1'},{roads:['01']},{roads:[...initial.roads,'01']},{roads:[...initial.roads,'50']},
    {points:initial.points.slice(1)},{points:[[5,3],...initial.points.slice(1)]},{points:[[19,5],...initial.points.slice(1)]}]){
    assert.throws(()=>readLevel({...initial,...invalid}));
  }
  assert.throws(()=>unpack({...wire,level:{...wire.level,title:'hidden'}}));
  const idea=levelStart({body:'A cozy RPG quest in a snowy valley. No neon.'},'game');
  assert.deepEqual([idea.genre,idea.data.theme,idea.data.gateXP],['quest','Snow',3]);
});

test('earlier writing jobs retain their fields while a new Producer room passes both player choices',()=>{
  for(const [role,job] of Object.entries(earlierQuest)){
    assert.match(expectedShape('quest',role,job),/^craft-/);
    const current=workflows.get('quest').jobs.find(([key])=>key===role)[1];
    assert.equal(expectedShape('quest',role,current),questShapes[role]);
  }
  const route=jobs=>roomRoute([{key:'@game-writer'},{key:'quest',plan:{jobs}},{key:'@progression-designer'}]);
  assert.deepEqual(route(Object.entries(earlierQuest)).answers,['paths','completion']);
  assert.deepEqual(route(workflows.get('quest').jobs).answers,['first','second']);
  assert.equal(questSetting('questChoice','xpA','6'),null);
  assert.equal(questSetting('questPay','xpA','10'),null);
  assert.deepEqual(questSetting('questPay','xpA','4'),{control:'xpA',value:4});
  assert.deepEqual(questSetting('questChoice','first','Save the bridge.'),{control:'first',value:'Save the bridge.'});
});

test('both classes can recover from a refusal, reach both endings and never collect twice',()=>{
  for(const hero of ['maker','envoy'])for(const end of ['first','second']){
    for(const cost of options.cost[1])for(const favor of options.favor[1])for(const gateXP of options.gateXP[1]){
      const data=readLevel({...initial,cost,favor,yield:1,xpB:4,gateXP});
      const trace=rehearse(data,hero,end,hero==='maker'?'decline':'skip');
      const paid=trace.find(step=>step.key==='claim').after,done=trace.at(-1).after;
      const back=turn(data,turn(data,paid,'go1'),'go0');
      assert.equal(back.xp,paid.xp);
      assert.throws(()=>turn(data,back,'claim'));
      assert.equal(moment(data,back).text,end==='first'?data.aLine:data.bLine);
      assert.equal(done.finished,true);
      assert.equal(done.end,end);
      assert.ok(done.xp>=gateXP);
      assert.equal(moment(data,done).text,end==='first'?data.echoA:data.echoB);
      assert.deepEqual(actions(data,done),[]);
    }
  }
  const refused=replay(initial,['envoy','decline']);
  assert.equal(moment(initial,refused).text,initial.refusal);
  assert.equal(turn(initial,refused,'accept').pledge,'accepted');
});

test('play progress reconstructs exact facts from turns, even after refusal and reentry',()=>{
  const moves=rehearse(initial,'maker','first','decline').map(row=>row.key);
  const before=moves.indexOf('first'),file=saveRun(initial,moves.slice(0,before));
  const at=replay(initial,readRun(initial,JSON.parse(JSON.stringify(file))));
  const reordered=Object.fromEntries(Object.entries(file.quest.level).reverse());
  assert.deepEqual(readRun(initial,{...file,quest:{...file.quest,level:reordered}}),file.moves);
  assert.equal(at.pledge,'refused');
  assert.equal(turn(initial,at,'second').end,'second');
  for(const invalid of [{xp:30},{moves:[...moves,'claim']},{moves:['maker','go6']},
    {moves:['envoy','go3','recruit']},{moves:['maker','go2','craft']},{moves:Array(2049).fill('hero')}])
    assert.throws(()=>readRun(initial,{...file,...invalid}));
  assert.throws(()=>readRun({...initial,gateXP:5},file));
});

test('the exported miniature follows the roads and leaves out story text',async()=>{
  const source={...initial,title:'Private project',keeper:'Sensitive keeper'};
  const {bytes,placement}=scenery({genre:'quest',data:source});
  for(const text of [source.title,source.keeper,source.refusal,source.bLine])assert.ok(!bytes.includes(text));
  const model=await stageModel(bytes);
  assert.equal(model.count,0);
  const stage=coverage(false);stage.piece={...pieceFor(randomUUID()),...placement};
  assert.deepEqual(readStage(stage,false).piece,stage.piece);
  assert.ok(!bytes.equals(scenery({genre:'quest',data:{...initial,roads:initial.roads.slice(1)}}).bytes));
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('edit and play a mobile quest, take over at the choice, save and resume offline, review the private build',
  {skip:!browser,timeout:70000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-quest-'));
  t.after(()=>rm(tmp,{recursive:true,force:true,maxRetries:3}));
  const storageDirectory=join(tmp,'web-builds'),webBuilds=createWebBuilds({storageDirectory});
  const s=openStudio(':memory:'),key=randomUUID();
  const server=createStudioServer({store:s,accessKey:key,webBuilds,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  t.after(()=>{server.closeAllConnections();server.close();s.close();});
  const create=()=>s.createProject({title:'Private game',creator:'Studio',description:'Internal request',media:'game'});
  const p=create();
  const path=origin+'/studio/projects/'+p+'/levels';
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  t.after(()=>app.close());
  const page=await app.newPage({acceptDownloads:true,hasTouch:true,viewport:{width:375,height:812}});
  page.setDefaultTimeout(17000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{name,value,url:origin}]);
  const at=k=>page.locator('[data-lv-'+k+']');
  const q=k=>page.locator('[data-q-'+k+']');
  const action=k=>q('action="'+k+'"').tap();
  await page.goto(path);
  await page.getByRole('link',{name:'New RPG quest'}).tap();
  await page.locator('.gb-coach').tap();
  await page.locator('dialog[open] .gb-tip').filter({hasText:'decline the offer'}).waitFor();
  await page.keyboard.press('Escape');
  await at('name').fill('Unreleased notes on the quest');
  await q('field="theme"').selectOption('Harvest');
  await page.getByText('Places & roads',{exact:true}).tap();
  await q('marker').selectOption('0');
  await q('x').fill('5');
  await q('roads').getByRole('checkbox').last().check();
  await page.getByText('People & choices',{exact:true}).tap();
  const text='Go north <script>window.private=true</script>';
  await q('field="bLine"').fill(text);
  await page.getByText('Check both endings',{exact:true}).tap();
  await q('test').tap();
  assert.equal(await q('results').locator('details').count(),4);
  await q('results').locator('summary').last().tap();
  await q('results').getByText('Play from decision').last().tap();
  await action('first');await q('branch').tap();
  await action('second');
  await action('go3');await action('go0');
  assert.equal(await q('line').innerText(),text);
  await action('claim');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await at('save').tap();await at('html').waitFor();
  await q('xp').filter({hasText:'8 XP'}).waitFor();
  const saved=page.url(),take=s.levels.open(p,saved.split('/').at(-1));
  assert.equal(take.data.points[0][0],5);
  assert.ok(take.data.roads.includes('06'));
  await page.getByText('Journal & play saves',{exact:true}).tap();
  const [progress]=await Promise.all([page.waitForEvent('download'),q('save').tap()]);
  const run=join(tmp,'run.json');await progress.saveAs(run);
  const [download]=await Promise.all([page.waitForEvent('download'),at('html').tap()]);
  const file=join(tmp,'quest.html');await download.saveAs(file);
  const source=await readFile(file,'utf8');
  for(const text of [take.id,p,key,take.data.title,'/studio/projects/','<script>window.private=true'])assert.ok(!source.includes(text));
  await page.goto(pathToFileURL(file).href);
  await page.context().setOffline(true);
  await page.reload();
  await page.getByText('Journal & play saves',{exact:true}).tap();
  await q('upload').setInputFiles(run);
  await q('message').filter({hasText:'Restored turn'}).waitFor();
  assert.equal(await q('line').innerText(),text);
  await action('go6');await action('leave');
  assert.equal(await q('line').innerText(),initial.echoB);
  await page.context().setOffline(false);
  await page.goto(saved);
  await at('build').locator('button').tap();await at('canvas').waitFor();
  const rid=s.levels.built(p,take.id);
  const {build}=s.revisionWebBuild(p,rid);
  assert.equal(await readFile(join(storageDirectory,build.id,'index.html'),'utf8'),source);
  assert.throws(()=>s.publish(p,rid),/acceptance/);
  await at('canvas').tap();
  const player=page.frameLocator('iframe.web-player');
  await player.locator('[data-q-action="maker"]').tap();
  await player.locator('[data-q-action="decline"]').tap();
  assert.equal(await player.locator('[data-q-line]').innerText(),initial.refusal);
  await page.close();
  assert.deepEqual(errors,[]);
});

test('arrival cues wait for their quest condition and never change what the player can do',()=>{
  const before=(steps)=>arrival(initial,replay(initial,['maker',...steps]));
  for(const to of [1,2,3]){
    assert.ok(before(['go'+to]));
    assert.equal(before(['go'+to,'go0','go'+to]),null);
  }
  const team=['go1','gather','go3','recruit'];
  assert.equal(before(['go3','go4']),null);
  assert.equal(before([...team,'go4']),'arrive-vault');
  assert.equal(before(['go3','go5']),null);
  assert.equal(before(['go3','go0']),null);
  assert.equal(before(['go3','go6']),null);
  const choice=[...team,'go4','guide','go5'];
  assert.equal(before(choice),'arrive-tower');
  const home=[...choice,'second','go3','go0'];
  assert.equal(before(home),'arrive-town');
  assert.equal(before([...home,'claim','go3','go6']),'arrive-gate');
  assert.equal(before([...home,'claim','go3','go0']),null);
  assert.equal(before([...home,'claim','go3','go5']),null);
});
