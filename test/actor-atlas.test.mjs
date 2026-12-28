import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {once} from 'node:events';
import {mkdtemp,mkdir,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {createLibraryFiles} from '../src/library-files.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {backupStudio,restoreStudioBackup} from '../src/studio-recovery.mjs';
import {defaultFigure,moves} from '../src/figure/recipe.mjs';
import {directions,framesForAtlas,initialAtlas,planAtlas,readAtlas} from '../src/figure/atlas.mjs';

test('the sprite plan names playable rows, retains timing and rejects arbitrary sources',()=>{
  const initial=planAtlas(defaultFigure,initialAtlas);
  assert.deepEqual(initial.states.map(s=>s.name),Object.keys(moves));
  assert.deepEqual(initial.states.map(s=>s.loop),[true,true,true,false,false,false]);
  assert.deepEqual(initial.states.map(s=>s.first),[1,9,17,25,33,41]);
  const turns=planAtlas({...defaultFigure,tempo:150},{...initialAtlas,view:'turns',move:'run',size:64,pitch:'top'});
  assert.deepEqual([turns.width,turns.height,turns.states.at(-1).last],[512,512,64]);
  assert.deepEqual(turns.states.map(s=>s.name),Object.keys(directions).map(d=>'run_'+d));
  assert.ok(turns.states.every(s=>s.speed===15&&s.loop));
  assert.ok(turns.pivotY<initial.pivotY);
  assert.deepEqual(readAtlas({...initialAtlas,move:'guard'}),initialAtlas);
  for(const data of [null,'png',[],{...initialAtlas,size:'128'},{...initialAtlas,size:1024},
    {...initialAtlas,look:'toString'},{...initialAtlas,source:'private'},{...initialAtlas,pitch:'__proto__'}]){
    assert.throws(()=>readAtlas(data),/Select/);
  }
});

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('a private actor makes an editable transparent sheet with timing, retries, revisions and relocated recovery',
  {skip:!browser,timeout:95000},async t=>{
  const tmp=await mkdtemp(join(tmpdir(),'gb-sprites-'));
  let app,close;
  t.after(async()=>{
    try{await app?.close();}finally{
      close?.();
      await rm(tmp,{recursive:true,force:true,maxRetries:3});
    }
  });
  const dir=join(tmp,'source'),to=join(tmp,'copy'),archive=join(tmp,'archive'),file=join(dir,'studio.sqlite');
  await mkdir(dir);
  openStudio(file).close();
  const prior=new DatabaseSync(file);
  prior.exec('DROP TABLE stage_choice; DROP TABLE stage_assignment; DROP TABLE performance_scene; DROP TABLE encounter_clip; DROP TABLE encounter_focus; DROP TABLE encounter_replay; DROP TABLE figure_atlas; PRAGMA user_version=188;');
  prior.close();
  const storageDirectory=join(dir,'library'),libraryFiles=createLibraryFiles({storageDirectory});
  const filmPrinter=createFilmPrinter({browser,scratchRoot:join(tmp,'print'),enabled:true});
  const s=openStudio(file),key=randomUUID();
  close=()=>s.close();
  const server=createStudioServer({store:s,accessKey:key,libraryFiles,filmPrinter,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');
  close=()=>{server.closeAllConnections();server.close();s.close();close=null;};
  const create=media=>s.createProject({title:'Private world',creator:'Studio',description:'Saved poses',media});
  const p=create('film'),q=create('game');
  const data={...defaultFigure,name:'Private name',power:125,body:'line',motion:'guard',travel:true};
  const take=s.actors.save(p,{id:randomUUID(),data,design:null,workflow:null,previous:null});
  const origin='http://127.0.0.1:'+server.address().port;
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0],[name,value]=cookie.split('=');
  const base=origin+'/studio/projects/'+p,url=base+'/actors/'+take.id+'/sprites';
  const post=(d,target=url,from=origin)=>fetch(target,{method:'POST',redirect:'manual',headers:{cookie,origin:from,accept:'application/json'},
    body:new URLSearchParams({data:JSON.stringify(d)})});
  assert.equal((await post(initialAtlas,url.replace(p,q))).status,404);
  assert.equal((await post(initialAtlas,url,'https://example.org')).status,403);
  assert.equal((await post({...initialAtlas,figure:data})).status,400);
  const {chromium}=await import('playwright-core');
  app=await chromium.launch({executablePath:browser,chromiumSandbox:true,args:['--enable-unsafe-swiftshader']});
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.context().addCookies([{url:origin,name,value}]);
  page.setDefaultTimeout(22000);
  await page.goto(url.slice(0,-8));
  await page.locator('[data-ac-sprites]').tap();
  const at=k=>page.locator('[data-atlas-'+k+']');
  await at('png').waitFor();
  assert.equal(await at('row').inputValue(),'5');
  await at('row').selectOption('2');
  await at('time').fill('4');
  const change=(field,value)=>at('field="'+field+'"').selectOption(value);
  await change('look','pixel');
  await change('pitch','top');
  await at('png').waitFor();
  assert.equal(await at('row').inputValue(),'2');
  assert.equal(await at('time').inputValue(),'4');
  await change('view','turns');
  await change('size','64');
  await at('json').waitFor();
  assert.equal(await at('field="move"').inputValue(),'run');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const [download]=await Promise.all([page.waitForEvent('download'),at('json').tap()]);
  const plan=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(JSON.stringify(plan).includes(data.name),false);
  assert.deepEqual(plan,planAtlas(data,{...initialAtlas,view:'turns',move:'run',pitch:'top',look:'pixel',size:64}));
  await at('tiles').tap();
  await at('matte').tap();
  const cells=await at('sheet').evaluate(canvas=>{
    const ctx=canvas.getContext('2d');
    return Array.from({length:64},(_,i)=>{
      const pixels=ctx.getImageData(i%8*64,Math.floor(i/8)*64,64,64).data;
      let count=0;
      for(let n=0;n<4096;n++)if(pixels[4*n+3]){
        if(n<64||n>=4032||n%64===0||n%64===63)return -1;
        count++;
      }
      return count;
    });
  });
  assert.ok(cells.every(n=>n>50),cells.join(','));
  await at('keep').tap();
  await page.waitForURL(base+'/content/frames/*',{timeout:50000});
  const sheets=s.library.sheets;
  const [item]=sheets.spriteSheets(p,take.id);
  assert.equal(page.url(),base+'/content/frames/'+item.sheet);
  const saved=sheets.open(p,item.sheet);
  assert.deepEqual(saved.sheet.plan.states,framesForAtlas(plan));
  assert.equal(saved.sheet.plan.pivotY,plan.pivotY);
  assert.ok(saved.file.pinned);
  await libraryFiles.verify(saved.file);
  const bytes=await readFile(join(storageDirectory,saved.file.id));
  assert.deepEqual([bytes.readUInt32BE(16),bytes.readUInt32BE(20),bytes[25]],[512,512,6]);
  assert.equal(sheets.actorForSheet(q,item.sheet),null);
  assert.equal(sheets.spriteSource(q,take.id,item.options),null);
  s.library.unpin(p,saved.file.id);
  assert.equal((await (await post(item.options)).json()).id,item.sheet);
  assert.equal(sheets.list(p).length,1);
  assert.equal(sheets.open(p,item.sheet).file.pinned,1);
  const next=sheets.save(p,{...saved.sheet.plan,id:randomUUID(),parent:item.sheet,media:saved.sheet.media,
    states:saved.sheet.plan.states.map(state=>({...state,speed:11}))});
  await page.goto(base+'/content/frames/'+next.id);
  await page.getByRole('link',{name:/Source performance/}).tap();
  await page.waitForURL(url);
  assert.deepEqual(errors,[]);
  await page.close();close();
  await backupStudio(dir,archive);
  await restoreStudioBackup(archive,to);
  const copy=openStudio(join(to,'studio.sqlite'));
  try{
    const kept=copy.library.sheets.open(p,next.id);
    assert.equal(copy.library.sheets.actorForSheet(p,kept.family),take.id);
    assert.deepEqual(kept.sheet.plan.states,next.sheet.plan.states);
    await createLibraryFiles({storageDirectory:join(to,'library')}).verify(kept.file);
  }finally{copy.close();}
});
