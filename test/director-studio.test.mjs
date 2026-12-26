import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomUUID as uuid} from 'node:crypto';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {openStudio} from '../src/studio-store.mjs';
import {readSequence,locateNote,practice} from '../src/director/sequence.mjs';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {createStudioServer} from '../src/studio-server.mjs';

const original=await readFile(new URL('../fixtures/film/director/sequence.json',import.meta.url));
const expected=JSON.parse(await readFile(new URL('../fixtures/film/director/return.json',import.meta.url)));
const changed=edit=>{
  const value=JSON.parse(original);
  edit(value);
  return Buffer.from(JSON.stringify(value));
};
const status=code=>e=>e.status===code;
const project=(s,media='film')=>s.createProject({creator:'Private owner',title:'A hidden project',media,description:'Do not copy'});


async function host(t,disk=false){
  const root=await mkdtemp(join(tmpdir(),'gb-director-preview-'));
  const file=disk?join(root,'studio.sqlite'):':memory:';
  const s=openStudio(file),p=project(s),q=project(s,'game'),key=uuid();
  const server=createStudioServer({store:s,accessKey:key,runner:{}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();
    server.closeAllConnections();
    await done;
    s.close();
    await rm(root,{recursive:true,force:true});
  });
  const origin='http://127.0.0.1:'+server.address().port;
  const base='/studio/projects/'+p+'/content/director';
  let cookie='';
  const call=(path,fields,auth=true,from=origin)=>fetch(origin+path,{redirect:'manual',headers:{Origin:from,Cookie:auth?cookie:''},
    ...(fields?{method:'POST',body:fields instanceof FormData?fields:new URLSearchParams(fields)}:{})});
  cookie=(await call('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {s,p,q,root,file,base,origin,key,call};
}

test('the exact UTF-8 snapshot and source placement determine the note frame',async()=>{
  assert.deepEqual(await practice('r04'),original);
  const source=readSequence(original);
  assert.equal(source.sha256,expected.sha256);
  assert.deepEqual(source.shots.map(x=>[x.start,x.end]),[[0,48],[48,120],[120,156]]);
  assert.equal(locateNote(source,expected),127);
  const latest=readSequence(await practice('r05'));
  assert.equal(latest.shots[0].placement,expected.placement);
  assert.throws(()=>locateNote(latest,expected));
  assert.equal(locateNote(latest,{...expected,revision:'r05',sha256:latest.sha256}),7);
  for(const patch of [{placement:'plc_j4r'},{shot:'sh_p7d'},{offset:-1},{offset:36},{offset:1.1},{offset:'7'},
    {sha256:'0'.repeat(64)},{revision:'r05'}])assert.throws(()=>locateNote(source,{...expected,...patch}));
  const tiny=readSequence(changed(v=>v.placements.forEach(p=>p.frames=1)));
  assert.deepEqual(tiny.shots.map(x=>[x.startMs,x.endMs]),[[0,42],[42,83],[83,125]]);
  assert.equal(tiny.frames,3);
  assert.throws(()=>readSequence(Buffer.alloc(65537)),status(413));
  for(const bad of [Buffer.from(original.toString().replaceAll('\n','\r\n')),
    Buffer.from('\ufeff'+original),Buffer.from([0xff,0xfe]),Buffer.from('{}'),Buffer.from('null'),Buffer.from('[]'),Buffer.from('!'),
    Buffer.from(original.toString().replace('"revision":','"revi\\u0073ion":"r33","revision":')),
    Buffer.from(original.toString().replace('The lift','The \\ud800 lift')),
    ...[v=>v.placements=[],v=>v.placements.push(v.placements[0]),v=>v.placements[1].filename='private.jpg',
      v=>v.placements=Array.from({length:13},(_,i)=>({...v.placements[0],placement:'one_'+i})),
      v=>v.approved=true,v=>v.revision='../other',v=>v.format='portrait',v=>v.project=null,
      v=>v.fps.numerator=25,v=>v.fps.source='camera',v=>v.schema='director.sequence/2',
      v=>v.placements[0].frames=1.1,v=>v.placements[1].frames=1441,v=>v.placements[0].frames=0,
      v=>v.placements[0].title='t'.repeat(81),v=>v.placements[0].picture='p'.repeat(381),
      v=>v.placements[0].sound='s'.repeat(241),v=>v.placements[1].sound=null,
      v=>v.placements[1].picture='\0',v=>v.placements[1].shot='folder/name'].map(changed)])
    assert.throws(()=>readSequence(bad),status(400));
});

test('practice and upload respect sessions, reject extra fields and leave projects untouched',async t=>{
  const {s,p,q,base,call}=await host(t);
  const data=new FormData();
  data.append('sequence',new File([original],'no-source-name.json'));
  const page=await call(base+'/preview',data);
  assert.equal(page.status,200);
  assert.equal(page.headers.get('cache-control'),'no-store');
  const preview=await page.text();
  assert.doesNotMatch(preview,/no-source-name|data-dr-accept|data-dr-return/u);
  assert.match(preview,/data-dr-mark/u);
  assert.equal((await call(base+'/preview',data,false)).status,401);
  assert.equal((await call(base+'/preview',data,true,'https://other.invalid')).status,403);
  assert.equal((await call(base.replace(p,uuid())+'/r04')).status,404);
  assert.equal((await call(base.replace(p,q)+'/r05')).status,200);
  assert.equal((await call(base+'/r05?note=old')).status,400);
  data.append('private','no');
  assert.equal((await call(base+'/preview',data)).status,400);
  for(const path of ['/accept','/'+uuid()+'/note']){
    assert.equal((await call(base+path,{text:'test'})).status,404);
  }
  const lesson=await call(base+'/practice');
  assert.equal(lesson.status,200);
  assert.match(lesson.headers.get('content-disposition'),/^attachment/u);
  const html=await lesson.text();
  assert.ok(!html.includes(p));
  assert.doesNotMatch(html,/A hidden project|\/studio\/|Private owner|Do not copy/u);
  assert.deepEqual(s.storyboards.list(p),[]);
  assert.deepEqual(s.storyboards.list(q),[]);
  assert.deepEqual(s.missions.list(p,10),[]);
});

// Minimal synthetic receipt columns from the external Director host. The
// Studio under test must never create or update these tables itself.
async function linkedBoard({s,p,file}){
  const b=s.storyboards;
  const id=b.create(p,{requestId:uuid(),title:'A lift',format:'landscape',intent:'Choose a frame.'});
  const originalTake=readSequence(original);
  const ids=originalTake.shots.map(()=>uuid());
  originalTake.shots.forEach((x,i)=>b.update(p,id,'add',ids[i],{expected:String(i+1),
    title:x.title,picture:x.picture,notes:x.sound,stillId:'',videoId:''}));
  const take=b.get(p,id);
  assert.equal(s.directorTiming(p,take),undefined);
  const db=new DatabaseSync(file);
  const revision=take.version;
  db.exec(`CREATE TABLE director_bridge_project (source_project,project_id);
    CREATE TABLE director_bridge_sequence (board_id,source_project,source_sequence,board_token);
    CREATE TABLE director_bridge_snapshot (board_id,revision,sha256,native_version,source,version_token,review_token);
    CREATE TABLE director_bridge_placement (board_id,placement,shot,native_id);
    CREATE TABLE director_bridge_review (note,board_id,revision,brief_id,message)`);
  const n=expected;
  const insert=(table,...args)=>db.prepare('INSERT INTO '+table+' VALUES ('+args.map(()=>'?').join(',')+')').run(...args);
  insert('director_bridge_project',n.project,p);
  insert('director_bridge_sequence',id,n.project,n.sequence,n.storyboard);
  insert('director_bridge_snapshot',id,n.revision,n.sha256,revision,original.toString(),n.version,n.review);
  originalTake.shots.forEach((x,i)=>insert('director_bridge_placement',id,x.placement,x.shot,ids[i]));
  const brief=uuid();
  db.prepare('INSERT INTO project_brief(id,project_id,body,created_at) VALUES (?,?,?,?)').run(
    brief,p,`Director storyboard v${revision} · source frame 127 (zero-based)\n${n.text}`,new Date().toISOString());
  insert('director_bridge_review',n.note,id,n.revision,brief,JSON.stringify(n));
  b.update(p,id,'up',ids[2],{expected:String(revision)});
  b.update(p,id,'up',ids[2],{expected:String(revision+1)});
  const next=await practice('r05');
  insert('director_bridge_snapshot',id,'r05',readSequence(next).sha256,revision+2,next.toString(),'new_version','new_review');
  db.close();
  return {take,id,revision};
}

test('only an exact imported version and complete review receipt show a note, with no second writer',async t=>{
  const room=await host(t,true);
  const {s,p,q,base,call,file}=room;
  const {take,id,revision}=await linkedBoard(room);
  const db=new DatabaseSync(file);
  try{
    const schema=db.prepare('PRAGMA user_version').get().user_version;
    const before=db.prepare('PRAGMA data_version').get().data_version;
    const path=base.replace('/director','/storyboards/')+id+'/';
    const first=await (await call(path+revision)).text();
    assert.match(first,/data-dr-jump="127"/u);
    assert.ok(first.includes(expected.text));
    assert.ok(!first.includes(expected.review));
    assert.equal(s.directorTiming(q,take),undefined);
    const local=await (await call(path+(revision+1))).text();
    assert.ok(local.includes(path+revision+'#director-timing'));
    assert.doesNotMatch(local,/data-dr-jump|data-director-player/u);
    const newer=await (await call(path+(revision+2))).text();
    assert.match(newer,/Doors open · 7</u);
    assert.doesNotMatch(newer,/data-dr-jump/u);
    assert.equal(db.prepare('PRAGMA data_version').get().data_version,before);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version,schema);
    for(const patch of [{review:'other'},{version:'v80'},{shot:'no'},{offset:36},{offset:8},{note:'bogus'},
      {text:'wrong'},{placement:'plc_k8q'},{revision:'r05'},{project:'other'},{local:'secret'}]){
      db.prepare('UPDATE director_bridge_review SET message=?').run(JSON.stringify({...expected,...patch}));
      assert.deepEqual(s.directorTiming(p,take).notes,[]);
    }
    db.prepare('UPDATE director_bridge_review SET message=?').run(JSON.stringify(expected));
    db.prepare('UPDATE project_brief SET project_id=?').run(q);
    assert.deepEqual(s.directorTiming(p,take).notes,[]);
    db.prepare('UPDATE director_bridge_snapshot SET source=source||?').run(' ');
    assert.equal(s.directorTiming(p,take),undefined);
    db.prepare('UPDATE director_bridge_snapshot SET source=? WHERE revision=?').run(original.toString(),expected.revision);
    db.prepare('UPDATE director_bridge_placement SET native_id=? WHERE placement=?').run(uuid(),expected.placement);
    assert.equal(s.directorTiming(p,take),undefined);
    db.exec('DROP TABLE director_bridge_project');
    assert.equal((await call(path+revision)).status,200);
    assert.equal(s.directorTiming(p,take),undefined);
  }finally{db.close()}
});


const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('the two timing previews leave the note, playhead and focus intact on a phone and desktop',
  {skip:!browser,timeout:90000},async t=>{
    const {p,s,origin,base,key,root,call}=await host(t);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812}});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('request',r=>{if(!r.url().startsWith(origin+'/'))errors.push('external request')});
    await page.addInitScript(()=>{
      window.strikes=[];
      const start=OscillatorNode.prototype.start;
      OscillatorNode.prototype.start=function(at){
        if(this.frequency.value===1052)window.strikes.push(Math.round((at-this.context.currentTime)*24));
        return start.call(this,at);
      };
    });
    const el=q=>page.locator(q);
    const fit=async w=>{
      await page.setViewportSize({width:w,height:812});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),w);
    };
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+base.replace('/director','/storyboards'));
    await el('a[href$="/content/director"]').click();
    await el('[data-dr-example]').click();
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    assert.equal(s.storyboards.list(p).length,0);
    for(const width of [320,375,1280]){
      await fit(width);
      const r=await el('[data-dr-door]').boundingBox();
      assert.ok(r.y+r.height<=812,'The two timing controls should be visible at '+width);
      const bell=await el('[data-dr-try]').last().boundingBox();
      assert.ok(bell.y+bell.height<=812,'Both choices should be visible at '+width);
    }
    await fit(375);
    await el('[data-dr-door]').click();
    await el('[data-dr-mark]').click();
    const text=el('[data-dr-editor] textarea');
    await text.fill(expected.text);
    await el('.dr-listen summary').click();
    for(const i of [0,1]){
      const button=el('[data-dr-try]').nth(i);
      await button.click();
      await page.waitForFunction(()=>document.querySelector('[data-dr-result]').textContent==='Back at frame 127.');
      assert.equal(await button.evaluate(b=>document.activeElement===b),true);
      assert.equal(await text.inputValue(),expected.text);
      assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    }
    assert.deepEqual(await page.evaluate(()=>window.strikes),[12,19]);
    await el('[data-dr-frame]').press('ArrowRight');
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'7');
    await el('[data-dr-move]').click();
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'8');
    await el('[data-dr-door]').click();
    await el('[data-dr-move]').click();
    await el('[data-dr-cut]').click();
    await el('[data-dr-back]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:t=>window.copied=t}}));
    await el('[data-dr-copy]').click();
    assert.equal(await page.evaluate(()=>window.copied),expected.text);
    assert.deepEqual(s.storyboards.list(p),[]);
    await el('a[href$="/r05"]').click();
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'7');
    assert.equal(await el('[data-dr-jump]').count(),0);
    assert.equal(await text.inputValue(),'');
    const path=join(root,'practice.html');
    await writeFile(path,await (await call(base+'/practice')).text());
    page.removeAllListeners('request');
    page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push('offline network request')});
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(path).href);
    await el('[data-dr-door]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    await el('a[href="#r05"]').click();
    await el('[data-dr-door]').filter({hasText:'Doors open · 7'}).click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'7');
    await fit(320);
    assert.deepEqual(errors,[]);
  });

test('opening a return keeps the exact frame and only reuses the matching link supplied by Director',
  {skip:!browser,timeout:40000},async t=>{
    const room=await host(t,true);
    const {origin,base,key}=room;
    const {take,id,revision}=await linkedBoard(room);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:375,height:812}});
    page.setDefaultTimeout(7000);
    const el=q=>page.locator(q);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    const path=origin+base.replace('/director','/storyboards/')+id+'/'+revision+'#director-timing';
    await page.goto(path);
    await el('[data-dr-jump="127"]').click();
    assert.equal(await el('[data-dr-frame]').inputValue(),'127');
    const link='http://127.0.0.1:3902/#gamebrain/'+expected.sha256+'/'+expected.placement;
    const anchor='#shot-'+take.shots[2].id;
    await el(anchor).evaluate(node=>{
      const a=document.createElement('a');
      a.dataset.directorReview='';
      node.prepend(a);
    });
    for(const url of [link+'x',link.replace(expected.sha256,'aaa'),link.replace('127.0.0.1','other.invalid'),link]){
      await el(anchor+' a[data-director-review]').evaluate((a,url)=>a.href=url,url);
      await el('[data-dr-cut]').click();
      if(await el('[data-dr-mark]').isVisible())await el('[data-dr-mark]').click();
      else await el('[data-dr-move]').click();
      await el('[data-dr-door]').click();
      await el('[data-dr-move]').click();
      assert.equal(await el('[data-dr-return]').getAttribute('href'),url===link?url:null);
    }
    await el('[data-dr-next]').click();
    assert.equal(await el('[data-dr-anchor]').textContent(),'Frame 127 · Shot 3 · Offset 7');
    await el('[data-dr-shot]').first().click();
    await el('[data-dr-move]').click();
    assert.equal(await el('[data-dr-return]').getAttribute('href'),null);
  });

test('an uploaded cue list stays readable without example art or sound, even on one-frame shots',
  {skip:!browser,timeout:55000},async t=>{
    const {p,s,origin,base,key}=await host(t);
    const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
    t.after(()=>app.close());
    const page=await app.newPage({viewport:{width:320,height:812}});
    page.setDefaultTimeout(7000);
    const el=q=>page.locator(q);
    await page.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
    await page.goto(origin+base);
    const bytes=changed(v=>{
      v.format='9:16';
      v.placements.forEach(x=>x.frames=1);
      v.placements[0].title='X'.repeat(80);
      v.placements[1].sound='🎙 <a>Pause & listen</a>';
    });
    await el('input[name=sequence]').setInputFiles({name:'private-words.json',mimeType:'application/json',buffer:bytes});
    await el('form[action$="/preview"] button').click();
    await el('[data-dr-play]:enabled').waitFor();
    assert.equal(await el('[data-dr-audio],.dr-lift').count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
    const sizes=await el('[data-dr-title]').evaluate(h=>[h.getBoundingClientRect().bottom,h.closest('.dr-screen').getBoundingClientRect().bottom]);
    assert.ok(sizes[0]<=sizes[1]);
    await el('[data-dr-next]').click();
    assert.ok((await el('[data-dr-sound]').textContent()).includes('<a>Pause & listen</a>'));
    assert.equal(await el('[data-dr-sound] a').count(),0);
    assert.deepEqual(s.storyboards.list(p),[]);
    await el('[data-dr-play]').click();
    await page.waitForFunction(()=>document.querySelector('[data-dr-play]').textContent==='Replay');
    assert.equal(await el('[data-dr-frame]').inputValue(),'2');
    await el('[data-dr-mark]').click();
    assert.equal(await el('[data-dr-editor]').getAttribute('data-offset'),'0');
  });
