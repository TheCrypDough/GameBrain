import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {googleImageSpecialist} from '../src/google-image-runner.mjs';
import {lookBrief,mixGrade,startingLook,techniques,worlds,readLook} from '../src/look/profiles.mjs';
import {lookReviews} from '../src/look/crew.mjs';
import {productions} from '../src/look/passes.mjs';
import {lookPass,styleSeats,suggestedPass} from '../src/look/ensemble.mjs';
import {workflows} from '../src/workspace/workflows.mjs';
import {studioWorkReview} from '../src/creative-review.mjs';
import {findSpecialist,specialistNamed,specialistTeams,specialistConsultant} from '../src/specialist-roster.mjs';
import {studioLead} from '../src/lead-review.mjs';
import {reviewPart} from '../src/review-questions.mjs';
import {colorCube,gradePixels} from '../src/look/grade.mjs';

const project=(s,media)=>s.createProject({title:'Untitled',creator:'Team',description:'Compare lighting',media});
const proposal=()=>({...startingLook('anime'),name:'Paper lights',world:'future',direction:'Focus on the hand.'});
const first=()=>({action:'adopt',source:null,base:null,look:proposal()});

test('techniques, worlds and palette combinations make portable, bounded, original directions',()=>{
  const colors=new Uint8ClampedArray([0,255,120,30,112,82,67,0,77,211,54,255,13,0,124,170]);
  const results=new Set();
  for(const name of Object.keys(techniques)){
    const look={...startingLook(name),name};
    const output=gradePixels(colors,2,2,look);
    results.add([...output].join(','));
    assert.deepEqual(output.filter((v,i)=>i%4===3),colors.filter((v,i)=>i%4===3));
    for(const accent of Object.keys(techniques)){
      for(const world of Object.keys(worlds)){
        const mixed={...look,accent,mix:accent===name?0:50,world,direction:'a'.repeat(480),avoid:'x'.repeat(240),...mixGrade(name,accent,50)};
        assert.deepEqual(readLook(mixed),mixed);
        assert.ok(lookBrief(mixed).length<1800);
      }
    }
  }
  assert.equal(results.size,Object.keys(techniques).length);
  const plain=startingLook('custom');
  assert.deepEqual(gradePixels(colors,2,2,plain),colors);
  const table=colorCube(plain).trim().split('\n').slice(5);
  assert.equal(table.length,33**3);
  assert.equal(table[32],'1.000000 0.000000 0.000000');
  assert.equal(table.at(-1),'1.000000 1.000000 1.000000');
  assert.throws(()=>readLook({...proposal(),primary:['anime']}));
  assert.throws(()=>readLook({...proposal(),palette:['#ab']}));
});

test('an upgrade, a separate saved look and a relocated backup preserve the creator’s project choice',async t=>{
  const root=await mkdtemp(join(tmpdir(),'gb-look-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const from=join(root,'source'),to=join(root,'destination'),archive=join(root,'backup'),path=join(from,'studio.sqlite');
  await mkdir(join(from,'library'),{recursive:true});
  const old=openStudio(path),p=project(old,'film'),other=project(old,'game');old.close();
  const prior=new DatabaseSync(path);
  prior.exec('DROP TABLE project_look_assignment; DROP TABLE project_look_choice; DROP TABLE project_look; PRAGMA user_version=171;');prior.close();
  const studio=openStudio(path);
  const {looks}=studio;
  assert.equal(looks.current(p),null);
  const one=looks.save(p,first());
  const two=looks.save(p,{action:'save',source:one.active.id,base:one.base,look:{...proposal(),name:'Ink'}});
  assert.equal(two.selected.version,2);
  assert.deepEqual(two.active,one.active);
  assert.throws(()=>looks.save(other,{...first(),source:one.active.id}),{status:404});
  assert.throws(()=>looks.save(p,first()),{status:409});
  const choose={action:'choose',source:two.selected.id,base:two.base};
  const three=looks.save(p,choose);
  assert.throws(()=>looks.save(p,choose),{status:409});
  assert.equal(three.active.source,one.active.id);
  studio.close();
  assert.equal((await backupStudio(from,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    assert.deepEqual(copy.looks.current(p),two.selected);
    assert.deepEqual(copy.looks.open(p,two.selected.source),one.active);
    assert.equal(copy.looks.current(other),null);
    assert.equal(copy.looks.save(p,{action:'choose',source:null,base:three.base}).active,null);
    assert.equal(copy.looks.page(p).rows.length,2);
  }finally{copy.close();}
});

async function host(t){
  const state=await mkdtemp(join(tmpdir(),'gb-look-host-'));
  const s=openStudio(':memory:'),p=project(s,'game'),q=project(s,'film'),key=randomUUID();
  const libraryFiles=createLibraryFiles({storageDirectory:state});
  s.missions.saveScope(p,{workspace:state,mode:'mission',agentIds:[googleImageSpecialist.id],actions:['build']});
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,missionDispatch:false,
    runner:{validateTask(){},localTextConfigured:true,googleImageReady:()=>true}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{server.closeAllConnections();server.close();s.close();await rm(state,{recursive:true,force:true,maxRetries:3});});
  const origin='http://127.0.0.1:'+server.address().port;
  let cookie='';
  const send=(path,body,from=origin)=>fetch(origin+path,{redirect:'manual',
    headers:{cookie,origin:from,accept:'application/json'},...(body?{method:'POST',body:new URLSearchParams(body)}:{})});
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,cookie,origin,send,state,path:'/studio/projects/'+p+'/look'};
}
test('only signed-in same-origin creators can choose a validated look on a project',async t=>{
  const {path,origin,send,q}=await host(t);
  assert.equal((await fetch(origin+path,{redirect:'manual'})).status,303);
  const submit=body=>({data:JSON.stringify(body)});
  assert.equal((await send(path,submit(first()),'https://example.org')).status,403);
  for(const patch of [{name:' '},{mix:51},{primary:'__proto__'},{direction:'x'.repeat(481)},
    {grade:{...proposal().grade,ink:500}},{world:null},{ref:'private'},{asset:randomUUID()}]){
    assert.equal((await send(path,submit({...first(),look:{...proposal(),...patch}}))).status,400);
  }
  const res=await send(path,submit(first()));
  assert.equal(res.status,200);
  const {active}=await res.json();
  assert.equal(active.version,1);
  assert.equal((await send(path+'/'+active.id)).status,200);
  assert.equal((await send('/studio/projects/'+q+'/look/'+active.id)).status,404);
  assert.doesNotMatch(await (await send('/')).text(),/Paper lights/);
  assert.equal((await send(path,submit(first()))).status,409);
});

test('every department can start a bounded, version-specific handoff without disclosing private direction',async t=>{
  const {s,p,q}=await host(t);
  const leads=new Set();
  const look={...proposal(),primary:'cinema',accent:'realism',mix:42,name:'Quiet staging',
    world:'future',direction:'z'.repeat(480),avoid:'q'.repeat(240)};
  const firstLook=s.looks.save(p,{...first(),look});
  s.looks.save(p,{...first(),base:firstLook.base});
  for(const [name,pass] of Object.entries(productions)){
    const subject='look'+name+'.'+firstLook.active.id;
    const review=studioWorkReview(s,p,subject);
    assert.throws(()=>studioWorkReview(s,q,subject),{status:404});
    assert.equal(review.version,1);
    assert.equal(review.lead,pass.lead);
    leads.add(pass.lead);
    assert.ok(review.crew.length>=2&&review.crew.length<=6);
    assert.equal(new Set([review.lead,...review.crew]).size,review.crew.length+1);
    assert.ok(review.question.length<=1600&&review.direction.length<=1600,name+' '+review.question.length+' '+review.direction.length);
    assert.match(review.question,/Live action/);
    assert.doesNotMatch(review.question,/zzz|qqq|Quiet staging|Untitled|Paper lights/);
    assert.ok(review.direction.includes(look.direction)&&review.direction.includes(look.avoid));
    for(const id of review.crew){
      assert.equal(reviewPart(review,review.question,id).ask,review.parts.asks[id]);
      assert.ok(reviewPart(review,review.direction,id).shared.includes(look.direction));
    }
  }
  for(const team of specialistTeams)assert.ok(leads.has(team.lead.id));
});

test('the Producer keeps earlier records while coordination has its own assignments and guide',async t=>{
  const {s,p,state}=await host(t);
  const producer=specialistNamed('Producer'),coordinator=specialistNamed('Production Coordinator');
  assert.equal(specialistNamed('Producer / Coordinator'),producer);
  assert.equal(producer.id,'producer-coordinator');
  assert.notEqual(producer,coordinator);
  const firstLook=s.looks.save(p,first());
  const scopeId=s.missions.saveScope(p,{workspace:state,mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id]});
  for(const phase of ['schedule','adaptation','cel','portrait','spatial','ongoing','languages']){
    const subject='look'+phase+'.'+firstLook.active.id,draft=studioWorkReview(s,p,subject);
    const mission=s.missions.draftCanvasQuestion(p,{kind:'direct',scopeId,requestId:randomUUID(),
      roleIds:draft.crew,handoffLead:draft.lead,studioWork:subject,reviewDraft:draft,question:draft.question},()=>{});
    const {tasks}=s.missions.details(p,mission);
    const members=tasks.map(t=>findSpecialist(JSON.parse(t.input).specialistWork.roleId));
    assert.deepEqual(members.map(r=>r.id),[draft.lead,...draft.crew]);
    if(phase==='schedule'){
      assert.equal(members[0],producer);
      assert.equal(members.at(-1),coordinator);
    }
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('adjust a private frame, save, export, reopen and explicitly add the brief to artwork',{skip:!browser,timeout:35000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))errors.push(r.url());
    if(r.method()==='POST')posts.push(r.postData());
  });
  page.setDefaultTimeout(5500);
  const el=k=>page.locator('[data-'+k+']');
  const fits=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.goto(origin+path);
  await el('primary').selectOption('anime');
  await el('world').selectOption('future');
  await el('accent').selectOption('gouache');
  await el('mix').fill('18');
  await fits();
  const capture=()=>el('display').evaluate(c=>c.toDataURL());
  await el('before').click();
  const original=await capture();
  await el('after').click();
  assert.notEqual(await capture(),original);
  const open=async data=>el('file').setInputFiles({name:'private-frame.png',mimeType:'image/png',buffer:Buffer.from(data.split(',')[1],'base64')});
  await open(original);
  await page.getByText(/Local image · 960/).waitFor();
  await page.locator('[data-pane=grade]').click();
  await page.locator('[data-grade=ink]').fill('88');
  await page.locator('[data-pane=brief]').click();
  await el('name').fill('Ink & fire');
  await el('direction').fill('Keep the face visible.');
  assert.equal(posts.length,0);
  await el('use').click();
  await page.waitForURL(origin+path+'/*');
  const current=s.looks.current(p);
  assert.equal(current.look.grade.ink,88);
  assert.equal(current.look.world,'future');
  assert.equal(posts.length,1);
  assert.doesNotMatch(posts.join(''),/private-frame|data%3A|base64/);
  await page.setViewportSize({width:1280,height:820});
  await page.getByText('Export or import').click();
  const output=async kind=>{
    const [file]=await Promise.all([page.waitForEvent('download'),el(kind).click()]);
    return readFile(await file.path());
  };
  assert.equal((await output('png')).readUInt32BE(16),960);
  const recipe=await output('recipe');
  assert.deepEqual(JSON.parse(recipe).look,current.look);
  await fits();
  await page.reload();
  assert.equal(await el('name').inputValue(),'Ink & fire');
  await page.locator('[data-pane=brief]').click();
  await el('generate').click();
  const prompt=page.locator('textarea[name=prompt]');
  await prompt.fill('The first landing.');
  await page.getByRole('button',{name:'Add project look'}).click();
  assert.equal(await prompt.inputValue(),'The first landing.\n\n'+lookBrief(current.look));
  assert.equal(posts.length,1);
  assert.deepEqual(errors,[]);
});

test('the combined team follows the two weighted techniques and the world on that version',()=>{
  const variants=Object.keys(techniques);
  for(const primary of variants){
    const base=startingLook(primary);
    assert.equal(styleSeats(base).length,1);
    assert.ok(lookPass(suggestedPass(base),base).jobs.some(([id])=>id===styleSeats(base)[0].role));
    for(const accent of variants)for(const world of Object.keys(worlds)){
      const look={...base,accent,world,mix:accent===primary?0:50,direction:'D'.repeat(480),avoid:'V'.repeat(240)};
      const seats=styleSeats(look);
      const entry={version:7,id:'test',look};
      const review=lookReviews.lookblend.view({looks:{open:()=>entry}},'p','test');
      assert.equal(seats.length,1+Number(primary!==accent)+Number(world!=='free'));
      if(seats.length>1)assert.equal(suggestedPass(look),'blend');
      assert.equal(review.version,7);
      assert.ok(review.question.length<=1600&&review.direction.length<=1600,primary+'/'+accent+'/'+world);
      assert.ok(review.direction.includes(look.direction)&&review.direction.includes(look.avoid));
      assert.doesNotMatch(review.question,/DDDDDD|VVVVVV/);
      assert.equal(review.crew.length,seats.length+2);
      assert.equal(new Set([review.lead,...review.crew]).size,review.crew.length+1);
      for(const {part,role,key} of seats){
        assert.ok(workflows.get(key).jobs.some(([id])=>id===role),key);
        assert.ok(reviewPart(review,review.question,role).ask.includes(part));
        assert.ok(reviewPart(review,review.direction,role).shared.includes(look.avoid));
      }
    }
  }
});

test('a blend stays on the source look after changing the project direction',async t=>{
  const {s,p,q}=await host(t);
  const look={...proposal(),accent:'cutout',mix:30};
  const firstLook=s.looks.save(p,{...first(),look});
  const subject='lookblend.'+firstLook.active.id;
  const review=studioWorkReview(s,p,subject);
  assert.deepEqual(review.crew.slice(0,3),['anime-episode-director','paper-cutout-animator','futurist-designer']);
  assert.ok(review.question.includes('Anime · 70% / Paper cutout · 30%'));
  assert.ok(!review.question.includes(look.direction));
  assert.ok(review.link.endsWith('#blend'));
  assert.throws(()=>studioWorkReview(s,q,subject),{status:404});
  s.looks.save(p,{...first(),base:firstLook.base,look:{...startingLook('pixel'),name:'New choice'}});
  assert.deepEqual(studioWorkReview(s,p,subject),review);
  assert.equal(s.missions.list(p,10).length,0);
});

test('a phone creator chooses a look crew and drafts the ordered discussion on its own version',
  {skip:!browser,timeout:35000},async t=>{
  const {s,p,cookie,origin,path,state}=await host(t);
  const firstLook=s.looks.save(p,{...first(),look:{...proposal(),direction:'<script>Private direction</script>'}});
  s.missions.saveScope(p,{workspace:state,mode:'mission',actions:['plan'],agentIds:[studioLead.id,specialistConsultant.id]});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  const [name,value]=cookie.split('=');
  await ui.context().addCookies([{name,value,url:origin}]);
  ui.setDefaultTimeout(6000);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  const el=k=>ui.locator('[data-'+k+']');
  await ui.goto(origin+path);
  await ui.locator('[data-pane=crew]').tap();
  assert.equal(await el('crew-title').innerText(),lookPass('blend',proposal()).goal);
  assert.equal(await el('artists').locator('div').count(),2);
  assert.equal(await el('artists').locator('a').first().getAttribute('href'),path.replace(/\/look$/u,'')+'/team/anime-episode-director');
  assert.equal(await el('artists').locator('a').last().getAttribute('target'),'_blank');
  assert.ok((await el('handoff').getAttribute('href')).endsWith('lookblend.'+firstLook.active.id));
  assert.ok(!await el('crew-seats').isVisible());
  await el('team-count').tap();
  assert.equal(await el('crew-seats').locator('li').count(),5);
  const to=await el('handoff').getAttribute('href');
  await ui.goto(origin+path+'/'+firstLook.active.id+'#blend');
  assert.ok(await el('artists').isVisible());
  assert.equal(await el('handoff').getAttribute('href'),to);
  assert.equal(await el('production').inputValue(),'blend');
  assert.equal(s.missions.list(p,10).length,0);
  await el('production').selectOption('creature');
  assert.ok(await el('artists').isHidden());
  const subject='lookcreature.'+firstLook.active.id;
  const draft=studioWorkReview(s,p,subject);
  assert.ok((await el('handoff').getAttribute('href')).endsWith(subject));
  assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth),375);
  const [print]=await Promise.all([ui.waitForEvent('download'),el('sheet').tap()]);
  const text=await readFile(await print.path(),'utf8');
  assert.match(text,/&lt;script&gt;Private direction/);
  assert.doesNotMatch(text,/<script|\/studio\/projects|href=/);
  await el('handoff').tap();
  await el('reference-crew').tap();
  const dialog=ui.getByRole('dialog');
  assert.equal(await dialog.locator('select[data-lead]').inputValue(),draft.lead);
  assert.equal(await ui.locator('#lc-text').inputValue(),draft.question);
  await dialog.locator('[data-apply]').tap();
  assert.equal(s.missions.list(p,5).length,0);
  const written=ui.waitForResponse(r=>r.request().method()==='POST');
  await el('send').tap();
  assert.equal((await written).status(),201);
  const [mission]=s.missions.list(p,5);
  assert.equal(mission.state,'draft');
  const tasks=s.missions.details(p,mission.id).tasks;
  assert.deepEqual(tasks.map(task=>JSON.parse(task.input).specialistWork.roleId),[draft.lead,...draft.crew]);
  for(const task of tasks){
    assert.ok(JSON.parse(task.input).reviewOnly);
    assert.doesNotMatch(task.input,/Private direction|Paper lights|Untitled|Compare lighting/);
  }
  assert.deepEqual(errors,[]);
});

test('derive repeatable five-stop palettes in brightness order from visible source pixels',async()=>{
  const {frameColors,pixelAt}=await import('../src/look/frame-colors.mjs');
  const data=new Uint8ClampedArray([250,0,200,0,250,250,250,255,130,150,170,255,
    24,70,120,255,0,4,0,255,255,184,103,255]);
  const image={data,width:3,height:2};
  assert.deepEqual(frameColors(image),frameColors(image));
  for(const row of Object.values(frameColors(image)))
    assert.deepEqual(row,['#000400','#184678','#8296aa','#ffb867','#fafafa']);
  assert.equal(pixelAt(image,2,1),'#ffb867');
  assert.equal(pixelAt(image,0,0),null);
  assert.equal(pixelAt(image,-1,0),null);
  assert.equal(frameColors({data:data.slice(0,4)}),null);
  assert.deepEqual(frameColors({data:data.slice(0,8)}).scene,Array(5).fill('#fafafa'));
});

test('match a reference locally, audition its colors and offer only the values to the art team',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,cookie,origin,path}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[],posts=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))errors.push(r.url().slice(0,94));
    if(r.method()==='POST')posts.push(r.postData());
  });
  page.setDefaultTimeout(6400);
  const at=k=>page.locator('[data-'+k+']'),ref=at('lp-sample'),dialog=at('palette-dialog');
  const trigger=at('find-colors');
  await page.goto(origin+path);
  await at('primary').selectOption('anime');
  const thumbnail=page.locator('[data-preset=anime] canvas');
  const pixels=c=>c.evaluate(el=>el.toDataURL());
  const first=await pixels(thumbnail);
  const swatch=n=>at('lp-stop="'+n+'"');
  const original=await at('swatch="2"').inputValue();
  await trigger.tap();
  await at('lp-route="shade"').tap();
  await at('lp-cancel').tap();
  assert.equal(await at('swatch="2"').inputValue(),original);
  const colorbar=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');canvas.width=300;canvas.height=400;
    const ctx=canvas.getContext('2d');
    for(const [i,color] of ['#100932','#235889','#b13a63','#f2a058','#fff4c2'].entries()){
      ctx.fillStyle=color;ctx.fillRect(0,i*80,300,80);
    }
    return canvas.toDataURL();
  });
  const image={name:'Private-reference-017.png',mimeType:'image/png',buffer:Buffer.from(colorbar.split(',')[1],'base64')};
  await trigger.tap();
  await at('lp-file').setInputFiles(image);
  await page.getByText('Reference',{exact:true}).waitFor();
  assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await swatch(2).tap();await ref.focus();await ref.press('Shift+ArrowRight');await ref.press('Enter');
  assert.equal(await swatch(2).locator('b').textContent(),'#b13a63');
  await swatch(1).tap();await ref.tap({position:{x:15,y:15}});
  assert.equal(await swatch(1).locator('b').textContent(),'#100932');
  await at('lp-undo').tap();
  assert.equal(await swatch(1).locator('b').textContent(),'#235889');
  await at('lp-route="accent"').tap();
  assert.ok(await swatch(2).locator('small').isVisible());
  await at('lp-compare').click();
  assert.ok(await at('lp-take').isDisabled());
  await at('lp-compare').click();
  await at('lp-mix').fill('73');
  await at('lp-take').click();
  assert.equal(await at('grade="tint"').inputValue(),'73');
  assert.equal(await at('swatch="2"').inputValue(),'#b13a63');
  await at('file').setInputFiles(image);
  await page.getByText(/Local image · 300/).waitFor();
  assert.notEqual(await pixels(thumbnail),first);
  await page.setViewportSize({width:1240,height:855});
  await at('direction').evaluate(e=>{e.value='Unshared instruction';e.dispatchEvent(new Event('input'));});
  await at('lk-ask').locator('summary').first().click();
  const brief=page.locator('[data-lk-brief] [name=brief]');
  await brief.fill('Separate the figures from the sky.');
  await at('lk-colors').click();await at('lk-colors').click();
  const text=await brief.inputValue();
  assert.equal(text.split('#b13a63').length,2);
  assert.ok(text.startsWith('Separate the figures'));
  assert.equal(posts.length,0);
  await page.locator('[data-lk-brief] [type=submit]').click();
  await at('lk-open').waitFor();
  const plan=s.workflows.open(p,(await at('lk-open').getAttribute('href')).split('/').at(-1)).plan;
  assert.equal(plan.brief,text);
  assert.equal(plan.jobs.length,5);
  assert.equal(s.looks.current(p),null);
  await at('use').click();await page.waitForURL(origin+path+'/*');
  const saved=s.looks.current(p);
  assert.equal(saved.look.palette[2],'#b13a63');
  assert.equal(saved.look.grade.tint,73);
  assert.equal(posts.length,2);
  assert.doesNotMatch(posts[0],/Unshared/);
  assert.doesNotMatch(posts.join(''),/Private-reference-017|data%3A|base64/);
  assert.deepEqual(errors,[]);
});

test('play, loop and slow a graded clip, pause for a detailed frame and keep every byte local',
  {skip:!browser||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:40000},async t=>{
  const {state,cookie,origin,path}=await host(t);
  const {execFileSync}=await import('node:child_process');
  const clip=join(state,'private-motion.webm');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','testsrc2=size=960x540:rate=24:duration=2.5',
    '-c:v','libvpx','-threads','2','-deadline','realtime','-an',clip],{windowsHide:true,timeout:15000});
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:320,height:646}});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if(r.method()!=='GET'||!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))errors.push(r.url().slice(0,94));
  });
  page.setDefaultTimeout(6500);
  const at=k=>page.locator('[data-'+k+']');
  const jump=async target=>{
    await at('seek').fill(String(target));
    await page.waitForFunction(t=>{
      const video=document.querySelector('[data-clip]');
      return !document.querySelector('[data-png]').disabled&&Math.abs(video.currentTime-t)<.01;
    },target);
  };
  await page.goto(origin+path);
  await at('file').setInputFiles(clip);
  await page.getByText(/Local clip · 960/).waitFor();
  await at('lk-window').locator('summary').click();
  await at('lk-out').click();
  assert.match(await at('lk-motion-note').textContent(),/0.1 seconds/);
  await jump(.36);await at('lk-in').click();
  await jump(1.23);await at('lk-out').click();
  assert.equal(await at('lk-region').textContent(),'0.36 s – 1.23 s');
  assert.ok(await at('lk-loop').isChecked());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await at('lk-speed').selectOption('0.5');
  await at('wipe').fill('55');
  await at('clip').evaluate(v=>{
    v.dataset.returns='0';
    v.addEventListener('seeked',()=>{ if(v.currentTime<.6)v.dataset.returns=String(+v.dataset.returns+1); });
  });
  await at('lk-play').click();
  await page.getByText(/Muted · Fast preview · 640/).waitFor();
  assert.ok(await at('png').isDisabled());
  assert.ok(await at('clip').evaluate(v=>v.muted&&!v.paused&&v.playbackRate===.5));
  await page.waitForFunction(()=>{
    const v=document.querySelector('[data-clip]');
    return +v.dataset.returns>=2&&v.currentTime>.47&&v.currentTime<1.02;
  });
  assert.equal(await at('wipe').inputValue(),'55');
  await at('find-colors').click();
  await at('palette-dialog').waitFor();
  assert.ok(await at('clip').evaluate(v=>v.paused));
  assert.equal(await at('display').evaluate(c=>c.width),960);
  assert.ok(await at('png').isEnabled());
  await at('lp-cancel').click();
  await at('lk-clear-loop').click();
  assert.ok(!await at('lk-loop').isChecked());
  await at('lk-speed').selectOption('1');
  await jump(2.19);await at('lk-play').click();
  await page.waitForFunction(()=>document.querySelector('[data-clip]').ended&&
    !document.querySelector('[data-png]').disabled);
  assert.equal(await at('lk-play').textContent(),'Play look');
  await at('lk-play').click();
  await page.getByText(/Muted · Fast preview/).waitFor();
  await at('source').selectOption('');
  await page.getByText(/Light study ·/).waitFor();
  assert.ok(await at('lk-motion').isHidden());
  assert.ok(await at('clip').evaluate(v=>v.paused&&!v.hasAttribute('src')));
  assert.deepEqual(errors,[]);
});

test('export only the marked shot with a clean grade, optional sound and no file or track labels',
  {skip:!browser||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:50000},async t=>{
  const {cookie,origin,path,state}=await host(t);
  const {execFileSync}=await import('node:child_process');
  const run=(file,...args)=>execFileSync(file,['-v','error',...args],{timeout:12000,windowsHide:true});
  const clip=join(state,'private-shoot.webm');
  run('ffmpeg','-f','lavfi','-i','color=red:size=384x216:rate=24:duration=2',
    '-f','lavfi','-i','anoisesrc=color=pink:duration=2:sample_rate=48000:seed=72',
    '-vf','drawbox=x=0:y=0:w=iw:h=ih:color=yellow:t=fill:enable=between(t\\,0.5\\,1.49)',
    '-metadata','title=private-take','-metadata:s:a:0','title=private-voice','-metadata:s:v:0','title=private-picture',
    '-c:v','libvpx','-threads','2','-deadline','realtime','-c:a','libopus',clip);
  const info=file=>JSON.parse(run('ffprobe','-count_frames','-show_streams','-show_format','-of','json',file));
  assert.match(JSON.stringify(info(clip)),/private-voice/);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812}});
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{url:origin,name,value}]);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  await page.context().route('**/*',route=>{
    const request=route.request();
    if(request.method()!=='GET'||!request.url().startsWith(origin)&&!request.url().startsWith('blob:'))
      issues.push(request.url().slice(0,80));
    return route.continue();
  });
  const at=k=>page.locator('[data-'+k+']');
  page.setDefaultTimeout(9000);
  await page.goto(origin+path);
  await at('file').setInputFiles(clip);
  await page.getByText(/Local clip · 384/).waitFor();
  await at('before').click();
  assert.ok(await at('display').evaluate(c=>c.getContext('2d').getImageData(30,36,1,1).data[0]>188));
  await at('lk-window').locator('summary').click();
  for(const [frame,key] of [['0.60','lk-in'],['1.40','lk-out']]){
    await at('seek').fill(frame);
    await page.waitForFunction(t=>!document.querySelector('[data-png]').disabled&&
      Math.abs(document.querySelector('[data-clip]').currentTime-t)<.01,Number(frame));
    await at(key).click();
  }
  await at('lk-speed').selectOption('0.25');
  await at('pane="grade"').click();
  for(const key of ['color','tint','warmth','glow','ink','grain','contrast','light','bands'])
    await at('grade="'+key+'"').fill('0');
  await at('lx-export').click();
  assert.equal(await at('lx-range').textContent(),'0.60 – 1.40 s · 0.80 seconds');
  assert.ok(!await at('lx-audio').isChecked());
  await at('lx-format').selectOption('webm');
  await at('lx-render').click();
  await at('lx-cancel').click();
  assert.match(await at('lx-status').textContent(),/canceled/);
  for(const sound of [false,true]){
    if(sound)await at('lx-audio').check();
    assert.ok(await at('lx-link').isHidden());
    await at('lx-render').click();
    await at('lx-progress').waitFor({state:'hidden',timeout:18000});
    assert.match(await at('lx-status').textContent(),sound?/With sound/:/Silent/);
    assert.ok(await at('lx-box').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const [download]=await Promise.all([page.waitForEvent('download'),at('lx-link').click()]);
    assert.equal(download.suggestedFilename(),'gamebrain-graded.webm');
    const out=join(state,'shot-'+sound+'.webm');
    await download.saveAs(out);
    const record=info(out);
    assert.doesNotMatch(JSON.stringify(record),/private-/);
    assert.ok(Math.abs(Number(record.format.duration)-.8)<.09);
    assert.equal(record.streams.filter(s=>s.codec_type==='audio').length,Number(sound));
    const video=record.streams.find(s=>s.codec_type==='video');
    assert.ok(Number(video.nb_read_frames)>=18&&Number(video.nb_read_frames)<=21);
    assert.deepEqual([video.width,video.height],[384,216]);
    const sample=run('ffmpeg','-i',out,'-vf','scale=2:2','-an','-f','rawvideo','-pix_fmt','rgb24','-');
    // Yellow grades to a light neutral. Red handles and ungraded pixels must stay out.
    for(const v of sample)assert.ok(v>202&&v<250,v);
    if(sound){
      const pcm=run('ffmpeg','-i',out,'-vn','-f','s16le','-');
      assert.ok(pcm.length>66000&&pcm.some(v=>v>0));
    }
  }
  await at('lx-close').click();
  await at('lx-export').click();
  assert.ok(!await at('lx-audio').isChecked());
  assert.ok(await at('lx-link').isHidden());
  assert.deepEqual(issues,[]);
});
