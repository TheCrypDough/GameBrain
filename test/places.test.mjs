import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash,randomUUID } from 'node:crypto';
import { createPlaceSearch } from '../src/places/search.mjs';
import { location,guideLinks,kml } from '../src/places/location.mjs';
import { encodePng } from '../src/png.mjs';

const picture=encodePng(108,72,Buffer.alloc(72*(108*3+1)));
const sha1=createHash('sha1').update(picture).digest('hex');
const photoName='File:Doorway, East hall.png';
const cdn='https://upload.wikimedia.org/wikipedia/commons/a/ab/Front.png';
const thumbnail='https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Front.png/330px-Front.png';
const file=()=>({pageid:131,index:2,title:photoName,ns:6,imageinfo:[{
  url:cdn+'?utm_content=download',thumburl:thumbnail+'?utm_content=thumb',
  descriptionurl:'https://commons.wikimedia.org/wiki/File:Doorway,_East_hall.png',mime:'image/png',
  size:picture.length,sha1,width:108,height:72,timestamp:'2025-09-20T10:00:00Z',
  extmetadata:{Artist:{value:'<a href="https://example.invalid/">A &amp; B</a>'},LicenseShortName:{value:'CC BY 4.0'},
    LicenseUrl:{value:'https://creativecommons.org/licenses/by/4.0/'},Restrictions:{value:'personality rights'}}
}]});
const coordinates={latitude:40.36,longitude:-73.498};
const claim=(globe='Q2',rank='normal',point=coordinates)=>({rank,mainsnak:{datavalue:{
  type:'globecoordinate',value:{...point,globe:'http://www.wikidata.org/entity/'+globe}}}});
const ok=(body)=>Response.json(body);
function provider(){
  const calls=[];
  const input={files:[file()],image:picture,claims:[claim()],time:1};
  const request=async(raw,options)=>{
    const u=new URL(raw),params=Object.fromEntries(u.searchParams);
    calls.push({url:u.href,params,options});
    if(input.override)return input.override(raw,options);
    if(u.href===cdn||u.href===thumbnail)return new Response(input.image,{headers:{'Content-Type':'image/png'}});
    if(u.hostname==='www.wikidata.org'){
      if(params.action==='wbgetclaims')return ok({claims:{P625:input.claims}});
      return ok({query:{pages:[{title:'Q23',entityterms:{label:['East Hall'],description:['Public hall']}}]}});
    }
    if(u.hostname==='commons.wikimedia.org')return ok({query:{pages:input.files}});
    throw new Error('Unexpected host.');
  };
  return {calls,input,request,search:createPlaceSearch({request,clock:()=>input.time})};
}
const place={...coordinates,name:'The Concourse',heading:82,pitch:-2,fov:62};
test('a point stays private until the creator opens a matching Google view or downloads their placemark',()=>{
  const site=location({...place,name:'Hall & <East>'});
  const links=guideLinks(site);
  const earth=new URL(links.earth),street=new URL(links.street);
  assert.equal(earth.hostname,'earth.google.com');
  assert.match(decodeURIComponent(earth.pathname),/40\.36.*-73\.498/);
  assert.equal(street.hostname,'www.google.com');
  assert.equal(street.searchParams.get('heading'),'82');
  assert.equal(street.searchParams.get('viewpoint'),'40.3600000,-73.4980000');
  const data=kml(site);
  assert.match(data,/<coordinates>-73\.498,40\.36,0<\/coordinates>/);
  assert.match(data,/Hall &amp; &lt;East&gt;/);
  assert.doesNotMatch(data,/NetworkLink|https:\/\/www\.google/);
  for(const patch of [{latitude:''},{latitude:91},{longitude:-181},{heading:400},{pitch:-87},{fov:'9'},{name:'\0'}])
    assert.throws(()=>location({...place,...patch}));
});
test('public lookup filters by coordinates and resolves just the chosen Earth point',async()=>{
  const {search,calls,input}=provider();
  assert.equal(calls.length,0);
  const results=await search.lookup('a','East Hall');
  assert.match(calls[0].params.gsrsearch,/haswbstatement:P625/);
  assert.equal(results[0].name,'East Hall');
  const token=results[0].token;
  await assert.rejects(search.resolve('b',token),/again/);
  assert.equal(calls.length,1);
  input.claims=[claim('Q2','deprecated'),claim('Q405'),claim('Q2','preferred')];
  const entry=await search.resolve('a',token);
  assert.equal(entry.latitude,40.36);
  assert.equal(entry.qid,'Q23');
  assert.equal(calls[1].params.entity,'Q23');
  assert.equal(calls[1].params.property,'P625');
  input.claims=[claim('Q405')];
  await assert.rejects(search.resolve('a',token),/Earth/);
  assert.equal(search.point('a',entry.token).qid,'Q23');
  input.time+=60*60*1000;
  assert.throws(()=>search.point('a',entry.token),/again/);
});
test('nearby sends only location and radius. Keyword search sends only the words. Images keep reviewed credit and license',async()=>{
  const {search,calls}=provider();
  const [hit]=await search.photos('a',place,{mode:'near',radius:'350',words:'private draft'});
  const {params,options}=calls[0];
  assert.equal(params.ggscoord,'40.36|-73.498');
  assert.equal(params.ggsnamespace,'6');
  assert.equal(params.ggsradius,'350');
  assert.ok(!JSON.stringify(params).includes('private'));
  assert.equal(options.redirect,'error');
  assert.equal(options.credentials,'omit');
  assert.match(options.headers['User-Agent'],/github/);
  assert.equal(hit.artist,'A & B');
  assert.equal(hit.license,'CC BY 4.0');
  assert.equal(hit.restrictions,'personality rights');
  assert.equal(hit.importable,true);
  assert.doesNotMatch(JSON.stringify(hit),/thumb\.wikimedia|upload\.wikimedia/);
  await assert.rejects(search.preview('a2',hit.token),/again/);
  assert.deepEqual((await search.preview('a',hit.token)).bytes,picture);
  assert.equal(calls[1].url,thumbnail);
  const data=await search.collect('a',hit.token);
  assert.deepEqual(data.bytes,picture);
  assert.equal(calls[2].params.pageids,'131');
  assert.equal(calls[3].url,cdn);
  await search.photos('a',place,{mode:'words',words:'East hall interior'});
  assert.equal(calls[4].params.gsrsearch,'East hall interior');
  assert.equal(calls[4].params.gsrnamespace,'6');
  assert.doesNotMatch(JSON.stringify(calls[4].params),/40\.36/);
});
test('malformed origins, stale credit, a changed original, missing terms and overlarge searches fail closed',async()=>{
  for(const invalid of ['http://upload.wikimedia.org/wikipedia/commons/a/ab/Front.png',
    'https://upload.wikimedia.org.evil.invalid/front.jpg','https://guest@upload.wikimedia.org/wikipedia/commons/a/ab/Front.png',
    'https://localhost/a.jpg',cdn.replace('/commons/','/elsewhere/')]){
    const {search,input,calls}=provider();
    input.files[0].imageinfo[0].url=invalid;
    const results=await search.photos('a',place,{mode:'near',radius:100});
    assert.equal(results.filter(v=>v.importable).length,0);
    assert.equal(calls.length,1);
  }
  const {search,input,calls}=provider();
  await assert.rejects(search.photos('a',place,{mode:'near',radius:2000000}));
  assert.equal(calls.length,0);
  const [hit]=await search.photos('a',place,{mode:'near',radius:'100'});
  const info=input.files[0].imageinfo[0];
  info.extmetadata.Artist.value='A';
  await assert.rejects(search.collect('a',hit.token),/changed/);
  assert.equal(calls.length,2);
  input.files=[file()];
  input.image=Buffer.from(picture);input.image[99]^=1;
  await assert.rejects(search.collect('a',hit.token),/changed/);
  input.files[0].imageinfo[0].extmetadata={};
  const [unknown]=await search.photos('a',place,{mode:'words',words:'Hall'});
  assert.equal(unknown.importable,false);
  await assert.rejects(search.collect('a',unknown.token));
});

import { mkdtemp,readFile,readdir,rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { createLibraryFiles } from '../src/library-files.mjs';
import { photoWorker } from '../src/splats/photo-worker.mjs';
const makeProject=(store,media)=>store.createProject({media,creator:'Studio',title:'Crossing',description:'The last train'});
async function host(t){
  const dir=await mkdtemp(join(tmpdir(),'gb-places-')),folder=join(dir,'files');
  const db=join(dir,'studio.sqlite'),store=openStudio(db);
  const {search,calls,input}=provider();
  const libraryFiles=createLibraryFiles({storageDirectory:folder}),accessKey=randomUUID();
  const server=createStudioServer({store,libraryFiles,accessKey,placeSearch:search,photoWorker:photoWorker()??(()=>{}),
    runner:{},missionDispatch:false}).listen(0,'127.0.0.1');
  t.after(async()=>{
    const done=once(server,'close');
    server.close();server.closeAllConnections();
    await done;store.close();
    await rm(dir,{recursive:true,force:true,maxRetries:4});
  });
  await once(server,'listening');
  const origin='http://127.0.0.1:'+server.address().port;
  const p=makeProject(store,'game'),base='/studio/projects/'+p+'/places';
  const send=(path,data,cookie='',from=origin)=>fetch(origin+path,{redirect:'manual',headers:{cookie,Origin:from},
    ...(data!=null&&{method:'POST',body:data instanceof FormData?data:new URLSearchParams(data)})});
  const login=await send('/studio/sign-in',{key:accessKey});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  return {dir,folder,store,p,base,cookie,origin,accessKey,send,request:(path,fields)=>send(path,fields,cookie),calls,input};
}
const view={role:'door',note:'Seen from the square',cleared:'yes'};
function pack(){
  const form=new FormData();
  for(const [k,v] of Object.entries({...view,title:'The doorway',credit:'Studio',rights:'Own work'}))form.append(k,v);
  form.append('photos',new File([picture],'private-home-name.png'));
  return form;
}
test('a finding stays with a private place. Clear one image and preserve its metadata on export',async t=>{
  const {p,base,request,send,calls,cookie,folder,store}=await host(t);
  const a={words:'East Hall'};
  assert.equal((await send(base+'/lookup',a)).status,401);
  assert.equal((await send(base+'/lookup',a,cookie,'https://example.invalid')).status,403);
  assert.equal((await request(base+'/lookup',{...a,url:'local'})).status,400);
  assert.equal(calls.length,0);
  const [item]=await (await request(base+'/lookup',a)).json();
  const found=await (await request(base+'/point',{token:item.token})).json();
  const input={...place,token:found.token};
  assert.equal((await request(base,{...input,longitude:2})).status,409);
  const saved=await request(base,input),path=saved.headers.get('location');
  assert.equal(saved.status,303);
  assert.equal((await request(base,input)).headers.get('location'),path);
  const id=path.split('/').at(-1);
  assert.equal(store.library.places.open(p,id).source.qid,'Q23');
  const other=makeProject(store,'film');
  assert.equal((await request(path.replace(p,other))).status,404);
  assert.equal((await request(base.replace(p,other),input)).status,409);
  const page=await (await request(path)).text();
  assert.match(page,/Google Earth/);
  assert.match(page,/Street View/);
  assert.match(await (await request(path+'/place.kml')).text(),/<name>The Concourse/);
  assert.equal(calls.length,2);
  const [hit]=await (await request(path+'/search',{mode:'near',radius:'350',words:''})).json();
  const image=path+'/thumbnail/'+hit.token;
  assert.notEqual((await send(image)).status,200);
  assert.deepEqual(Buffer.from(await (await request(image)).arrayBuffer()),picture);
  const body={role:'door',note:'Outside looking in',token:hit.token,terms:'Private tests only',credit:'A & B'};
  assert.equal((await request(path+'/collect',body)).status,400);
  const elsewhere=(await request(base,{...place,name:'Second place',token:''})).headers.get('location');
  const fields={...body,cleared:'yes'};
  assert.equal((await request(elsewhere+'/collect',fields)).status,409);
  assert.equal(calls.length,4);
  const version=await (await request(path+'/collect',fields)).json();
  assert.ok(version.key);
  assert.deepEqual(await (await request(path+'/collect',fields)).json(),version);
  assert.deepEqual(await readdir(folder),[version.key]);
  const imagePath=join(folder,version.key);
  assert.deepEqual(await readFile(imagePath),picture);
  const record=await (await request(path+'/sources.json')).json();
  assert.equal(record.site.name,'The Concourse');
  const [entry]=record.pictures;
  assert.equal(entry.version,version.key);
  assert.equal(entry.review.sha1,sha1);
  assert.match(entry.source,/https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  assert.match(entry.rights,/CC BY 4\.0/);
  assert.doesNotMatch(JSON.stringify(record),/utm_content|upload\.wikimedia|thumb\.wikimedia/);
  const before=store.library.places.pictures(p,id)[0];
  const change={role:'inside',note:'Through the hallway',id:before.id,revision:before.revision};
  assert.equal((await request(path+'/label',change)).status,303);
  assert.equal((await request(path+'/label',{...change,note:'lost edit'})).status,409);
  const after=store.library.places.pictures(p,id)[0];
  assert.equal(after.role,'inside');
  assert.equal(after.sha256,before.sha256);
  assert.notEqual(after.revision,before.revision);
});
test('own pictures are atomic and private. Pinned versions are project specific',async t=>{
  const {base,request,store,p,folder,calls}=await host(t);
  const path=(await request(base,{...place,token:''})).headers.get('location');
  const post=path+'/upload';
  const no=pack();no.delete('cleared');
  assert.equal((await request(post,no)).status,400);
  const bad=pack();bad.append('photos',new File(['a'],'a.png'));
  assert.equal((await request(post,bad)).status,400);
  const invalid=pack();
  const big=Buffer.from(picture);big.writeUInt32BE(1800000,16);
  invalid.set('photos',new File([big],'big.png'));
  assert.equal((await request(post,invalid)).status,400);
  const two=pack();two.append('photos',new File([picture],'second.png'));
  assert.equal((await request(post,two)).status,303);
  assert.equal((await request(post,two)).status,303);
  assert.equal((await readdir(folder)).length,2);
  const [pin]=store.library.places.pictures(p,path.split('/').at(-1));
  const next=(await request(base,{...place,name:'Two',token:''})).headers.get('location');
  const other=makeProject(store,'film');
  const third=(await request(base.replace(p,other),{...place,token:''})).headers.get('location');
  const attach={pin:pin.version,...view};
  assert.equal((await request(third+'/pin',attach)).status,409);
  assert.equal((await request(next+'/pin',attach)).status,303);
  assert.equal((await readdir(folder)).length,2);
  const page=await (await request(next)).text();
  assert.doesNotMatch(page,/private-home-name/);
  assert.ok(page.includes('/splats?photo='+pin.version));
  assert.equal(calls.length,0);
});
test('schema 139 migrates an existing game with no place records',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'gb-place-db-'));
  t.after(()=>rm(dir,{recursive:true,force:true,maxRetries:4}));
  const path=join(dir,'studio.sqlite');
  const a=openStudio(path),p=makeProject(a,'game');
  a.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE place_caption; DROP TABLE place_picture; DROP TABLE studio_place; PRAGMA user_version=139;');
  db.close();
  const b=openStudio(path);
  const id=b.library.places.add(p,place);
  assert.deepEqual(b.library.places.pictures(p,id),[]);
  b.close();
  const c=openStudio(path);
  assert.equal(c.library.places.list(p)[0].name,'The Concourse');
  c.close();
  const read=new DatabaseSync(path);
  try{assert.equal(read.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion);}
  finally{read.close();}
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('touch search, exact place, Commons review, fresh camera inputs and manual scout transfer',
 {skip:!chrome,timeout:84000},async t=>{
  const {origin,accessKey,base,input,calls}=await host(t);
  const {chromium}=await import('playwright-core');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
  page.setDefaultTimeout(12000);
  const faults=[];
  page.on('pageerror',e=>faults.push(e.message));
  await page.route('**/*',r=>{
    if(new URL(r.request().url()).origin===origin)return r.continue();
    faults.push('outgoing request');return r.abort();
  });
  const by=q=>page.locator('[data-places] '+q);
  const fit=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),375);
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.request.post(origin+'/studio/sign-in',{headers:{origin},form:{key:accessKey}});
  await page.goto(origin+base);
  await fit();
  assert.equal(calls.length,0);
  await by('[data-lookup] input').fill('East Hall');
  await button('Find places').tap();
  await by('[data-matches] button').first().tap();
  await by('[data-site-form] [name=latitude]').waitFor();
  assert.equal(await by('[name=latitude]').inputValue(),'40.36');
  await button('Save private place').tap();
  await page.waitForURL('**/places/*');
  await fit();
  const url=page.url();
  for(const host of ['earth.google','www.google']){
    const l=by('a[href*="'+host+'"]').first();
    assert.equal(await l.getAttribute('target'),'_blank');
    assert.equal(await l.getAttribute('rel'),'noreferrer');
  }
  assert.equal(calls.length,2);
  await button('Find nearby').tap();
  await by('[data-results] .pl-photo').waitFor();
  await page.waitForFunction(()=>document.querySelector('[data-results] img')?.naturalWidth>0);
  await by('[data-results] summary').tap();
  await fit();
  const review=by('[data-collect]');
  assert.equal(await review.locator('[name=credit]').inputValue(),'A & B');
  await review.locator('[name=role]').selectOption('door');
  await review.locator('[name=terms]').fill('Private project, review attribution for release');
  await review.locator('[name=cleared]').check();
  await button('Keep original').tap();
  await by('#pictures article').waitFor();
  await by('.pl-kept').waitFor();
  assert.match(await by('.pl-progress').innerText(),/Doorway\s*1/);
  assert.equal(await by('[data-results] article').count(),1);
  await fit();
  const external=calls.length;
  await page.reload();
  await by('#pictures article').waitFor();
  assert.equal(calls.length,external);
  await by('a[href*="splats?photo="]').first().tap();
  await page.waitForURL('**/splats?photo=*');
  const form=page.locator('[data-photo-form]');
  await form.waitFor();
  assert.equal(await form.locator('[name=credit]').inputValue(),'A & B');
  assert.equal(await form.locator('[name=pin]').inputValue(),new URL(page.url()).searchParams.get('photo'));
  await fit();
  if(process.env.GAMEBRAIN_TEST_PHOTO==='1'){
    await form.locator('[name=clear]').check();
    await form.locator('button').tap();
    await page.locator('[data-made-photo]').waitFor({timeout:65000});
  }
  await page.goto(url);
  input.override=()=>ok({error:{code:'cirrussearch-too-busy-error'}});
  await by('[data-keywords] input').fill('East Hall interior');
  await button('Search photos').tap();
  await page.waitForFunction(()=>document.querySelector('[data-search-state]')?.textContent.includes('retry'));
  assert.ok(await by('[data-fallback]').isVisible());
  assert.equal(await by('#pictures article').count(),1);
  await page.goto(origin+base+'#scout=29.01,-48.25,216,17,60');
  await by('[data-site-form]').waitFor();
  assert.equal(await by('[name=heading]').inputValue(),'216');
  assert.equal(await by('[name=longitude]').inputValue(),'-48.25');
  assert.equal(new URL(page.url()).hash,'');
  assert.deepEqual(faults,[]);
});
