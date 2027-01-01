import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {studio} from './fixtures/scene-studio.mjs';
import {openStudio,studioSchemaVersion} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {png} from '../src/frames/pixels.mjs';
import {initial} from '../src/levels/track.mjs';
import {first,readDesign,width,height} from '../src/titles/model.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const pixels=Buffer.alloc(width*height*4,255);
const privateTitle='Gale & Moon <script>throw 42</script>';
const card={...first,title:privateTitle};
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
async function sandbox(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-title-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  return dir;
}
async function host(t){
  const dir=await sandbox(t);
  const ctx=await studio(t,{libraryFiles:createLibraryFiles({storageDirectory:dir})});
  const {store,p,origin,accessKey}=ctx;
  const root='/studio/projects/'+p,path=root+'/titles';
  const cookie=(await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},redirect:'manual',
    body:new URLSearchParams({key:accessKey})})).headers.get('set-cookie').split(';')[0];
  function post(data,frame=pixels){
    const body=new FormData();
    body.set('data',JSON.stringify(data));
    body.set('frame',new Blob([frame],{type:'application/octet-stream'}),'private-original.txt');
    return fetch(origin+path,{method:'POST',body,headers:{origin,cookie,accept:'application/json'},redirect:'manual'});
  }
  const level=store.levels.save(p,{id:uuid(),previous:null,copied:null,workflow:null,data:initial,sources:[]});
  return {...ctx,dir,root,path,post,level};
}

test('the design carries only title settings and rejects malformed input',()=>{
  assert.deepEqual(readDesign({...card,title:'  '+privateTitle,notes:'secret',help:'test'}),card);
  for(const changes of [{kind:'clip'},{kind:'game'},{image:'bad'},{image:{}},{kind:'film',target:[]},
    {target:uuid()},{title:'  '},{title:'a\nb'},{title:'too'.repeat(25)},{theme:{toString:null}},
    {align:'constructor'},{strength:0},{zoom:220.1},{y:-1},{credit:'\u202e'},{line:'\ud800'}]){
    assert.equal(readDesign({...card,...changes}),null);
  }
});

test('a private title versions exact pixels and saved play, retries safely and links back to missing pins',async t=>{
  const {store,dir,path,send,p,other,level,post}=await host(t);
  assert.ok([302,303,401].includes((await send(path,null,false)).status));
  assert.equal((await send(path+'?level='+level.id+'&level='+level.id)).status,400);
  assert.equal((await send(path+'?level='+level.id+'&movie='+uuid())).status,400);
  const data={id:uuid(),parent:null,design:card};
  assert.equal((await post(data,Buffer.alloc(31))).status,400);
  assert.equal((await post({...data,design:{...card,image:uuid()}})).ok,false);
  assert.equal((await post(data)).status,201);
  const a=store.titles.open(p,data.id);
  assert.equal((await post(data)).status,201);
  assert.equal((await post(data,Buffer.alloc(pixels.length))).status,409);
  assert.equal((await post({...data,design:{...card,title:'changed'}})).status,409);
  assert.deepEqual(await readdir(dir),[a.picture.id]);
  assert.deepEqual(await readFile(join(dir,a.picture.id)),png({width,height},pixels));
  assert.equal((await send(path+'/'+a.id+'/start.html')).status,400);
  assert.equal((await send(path.replace(p,other)+'/'+a.id)).status,404);
  const next={id:uuid(),parent:a.id,design:{...card,image:a.picture.id,kind:'game',target:level.id,
    title:'Night',help:'Jump',credit:'Stars & <script>throw 1</script>'}};
  assert.equal((await post(next)).status,201);
  const b=store.titles.open(p,next.id);
  assert.equal(b.number,2);
  assert.equal(b.parent,a.id);
  assert.equal(store.titles.open(p,a.id).design.title,privateTitle);
  const saved=path+'/'+b.id,exported=saved+'/start.html';
  const file=await send(exported);
  assert.equal(file.status,200);
  const html=await file.text();
  assert.match(html,/Stars &amp; &lt;script&gt;/u);
  for(const secret of [p,a.id,a.picture.id,b.id,b.picture.id,level.id,'Private book','private-original','<script>throw'])
    assert.equal(html.includes(secret),false,secret);
  store.library.unpin(p,a.picture.id);
  assert.equal((await send(exported)).status,409);
  assert.ok((await (await send(saved)).text()).includes('#version-'+a.picture.id));
  store.library.pin(p,a.picture.asset,a.picture.id);
  assert.equal(await (await send(exported)).text(),html);
  store.library.unpin(p,b.picture.id);
  assert.equal((await send(exported)).status,409);
  store.library.pin(p,b.picture.asset,b.picture.id);
  await writeFile(join(dir,b.picture.id),'wrong');
  assert.equal((await send(exported)).ok,false);
});

test('an offline schema 262 upgrade and relocated restore reopen the same title and picture',async t=>{
  const dir=await sandbox(t);
  const source=join(dir,'source'),db=join(source,'studio.sqlite'),archive=join(dir,'archive'),copy=join(dir,'copy');
  await mkdir(join(source,'library'),{recursive:true});
  const s=openStudio(db),p=s.createProject({media:'film',title:'Private project',creator:'Author',description:'Private'});
  s.close();
  const old=new DatabaseSync(db);
  old.exec('DROP TABLE opening_title; PRAGMA user_version=262');old.close();
  const fresh=openStudio(db),data={id:uuid(),parent:null,design:card};
  const bytes=png({width,height},pixels);
  const file={id:uuid(),filename:'title-card.png',kind:'image',preview:'image/png',size:bytes.length,sha256:sha(bytes)};
  try{
    fresh.titles.keep(p,data,file,fresh.titles.validate(p,data).source);
    await writeFile(join(source,'library',file.id),bytes);
  }finally{fresh.close();}
  assert.equal((await backupStudio(source,archive)).schema,studioSchemaVersion);
  await restoreStudioBackup(archive,copy);
  const restored=openStudio(join(copy,'studio.sqlite'));
  try{
    const row=restored.titles.open(p,data.id);
    assert.equal(row.design.title,privateTitle);
    assert.deepEqual(await createLibraryFiles({storageDirectory:join(copy,'library')}).readImage(row.picture),bytes);
  }finally{restored.close();}
});

async function device(t,ctx){
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const ui=await app.newPage({viewport:{width:320,height:812},hasTouch:true});
  ui.setDefaultTimeout(12500);
  const errors=[];
  ui.on('pageerror',e=>errors.push(e.message));
  ui.on('request',r=>{
    if(!/^(?:blob:|file:|data:)/u.test(r.url())&&(!r.url().startsWith(ctx.origin)||ui.url().startsWith('file:')))
      errors.push(r.url());
  });
  await ui.request.post(ctx.origin+'/studio/sign-in',{form:{key:ctx.accessKey},headers:{origin:ctx.origin}});
  const ot=k=>ui.locator('[data-ot-'+k+']');
  async function save(){
    const before=ui.url();
    await ot('save').tap();
    await ui.waitForURL(url=>url.href!==before);
    await ui.locator('[data-ot-form]:not([inert])').waitFor();
    await ot('export').waitFor();
    assert.equal(await ui.evaluate(()=>document.body.scrollWidth),320);
    return ctx.store.titles.open(ctx.p,ui.url().split('/').at(-1));
  }
  async function play(){
    const [dl]=await Promise.all([ui.waitForEvent('download'),ot('export').locator('a[download]').first().click()]);
    const file=join(ctx.dir,'start.html');
    await dl.saveAs(file);
    await ui.goto(pathToFileURL(file).href);
    await ui.locator('#op-start').waitFor();
  }
  return {ui,ot,save,play,errors};
}
test('phone edit, saved pixels, changed credits and offline level launch with a touch return',
  {skip:!browser,timeout:60000},async t=>{
    const ctx=await host(t);
    const {ui,ot,save,play,errors}=await device(t,ctx);
    await ui.goto(ctx.origin+ctx.path+'?level='+ctx.level.id);
    await ui.fill('[name=title]','After the Tide');
    await ui.locator('#ot-t1').tap();
    await ui.locator('[value=tide]').tap();
    await ui.selectOption('[name=align]','left');
    await ot('play').tap();
    assert.equal(await ui.evaluate(()=>document.activeElement.name),'target');
    await ui.fill('[name=help]','Use the arrows.');
    const a=await save();
    await ui.locator('#ot-t2').tap();
    await ui.fill('[name=credit]',privateTitle);
    assert.equal(await ot('export').isVisible(),false);
    const b=await save();
    assert.equal(b.parent,a.id);
    assert.equal(b.picture.sha256,a.picture.sha256);
    assert.equal(a.design.credit,'');
    await play();
    assert.equal(await ui.locator('#op-level').isVisible(),false);
    await ui.getByText('Credits',{exact:true}).tap();
    await ui.getByText(privateTitle,{exact:true}).waitFor();
    await ui.locator('#op-start').tap();
    await ui.locator('#op-level').waitFor();
    await ui.locator('.op-return summary').tap();
    await ui.locator('#op-again').tap();
    await ui.locator('#op-start').waitFor();
    assert.deepEqual(errors,[]);
  });

test('a film opening starts and returns offline and rejects an unpinned or modified movie',
  {skip:!(browser&&process.env.GAMEBRAIN_TEST_FFMPEG),timeout:60000},async t=>{
    const ctx=await host(t),{store,p,dir}=ctx;
    const {ui,save,play,errors}=await device(t,ctx);
    const id=uuid(),file=join(dir,id);
    await promisify(execFile)('ffmpeg',['-nostdin','-v','error','-f','lavfi','-i','testsrc2=size=320x180:rate=24:duration=3',
      '-an','-c:v','libx264','-f','mp4',file]);
    const bytes=await readFile(file);
    const {assetId}=store.library.save(null,{title:'Unreleased reel',label:'Latest',credit:'Author',rights:'Private'},
      {id,filename:'private.mp4',kind:'video',preview:'video/mp4',size:bytes.length,sha256:sha(bytes)});
    store.library.pin(p,assetId,id);
    await ui.goto(ctx.origin+ctx.path+'?movie='+id);
    await ui.fill('[name=title]','Dawn');
    const saved=await save();
    await play();
    await ui.locator('#op-start').tap();
    await ui.waitForFunction(()=>document.querySelector('video').currentTime>.15);
    await ui.locator('.op-film button').tap();
    await ui.locator('#op-start').waitFor();
    assert.deepEqual(errors,[]);
    const path=ctx.path+'/'+saved.id+'/start.html';
    store.library.unpin(p,id);
    assert.equal((await ctx.send(path)).status,409);
    store.library.pin(p,assetId,id);
    await writeFile(file,Buffer.alloc(bytes.length));
    assert.equal((await ctx.send(path)).ok,false);
  });
