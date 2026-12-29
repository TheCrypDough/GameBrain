import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {readFile} from 'node:fs/promises';
import {encodePng} from '../src/png.mjs';
import {openStudio} from '../src/studio-store.mjs';
import {createStudioServer} from '../src/studio-server.mjs';
import {at,bounds,compact,empty,pose,spriteMap,timeline} from '../src/light-table/sequence.mjs';
import {pack,unpack} from '../src/light-table/file.mjs';
import {dimensions} from '../src/light-table/pictures.mjs';

const sample=()=>({...empty(),rows:[{...pose(0),hold:4},pose(1),{...pose(0),x:10}]});

test('a held exposure stays outside the model slots through a long shoot and an exact camera schedule',async()=>{
  const {poseAssignment}=await import('../src/cels/assignment.mjs');
  const {readMiniature}=await import('../src/light-table/role.mjs');
  const {paceLine}=await import('../src/light-table/held-pace.mjs');
  const {fitPictures}=await import('../src/light-table/spacing.mjs');
  const {cameraGuide}=await import('../src/light-table/registration.mjs');
  const approved={role:'animator',shape:'miniatureMotion'};
  for(const count of [2,4,12,13,48]){
    for(const step of [1,count]){
      const pace={fps:30,count,step,hold:240},shared=paceLine(pace);
      const task=poseAssignment({...approved,pace,shared});
      const schema=task.format({properties:{timing:{}},required:['timing']},true).properties.timing;
      assert.equal(schema.properties.open.maxItems,count-1);
      assert.equal(schema.properties.fps,undefined);
      const timing={open:Array(count-1).fill(15),...(count<=12&&{names:Array(count).fill('Hold the plank')})};
      const response=task.read({timing});
      assert.ok(response.timing.length<=240);
      const data=readMiniature(response.timing);
      assert.equal(data.poses[step-1].hold,240);
      assert.equal(data.fps,30);assert.equal(data.frames,240+15*(count-1));
      assert.equal(fitPictures({...data,pace},count+1),null);
      const guide=cameraGuide([{author:'A',label:'Exposure sheet',proposal:response.timing}],'A');
      assert.equal(guide.exposures[step-1].last,15*(step-1)+239);
      assert.throws(()=>task.read({timing:{...timing,open:[...timing.open,4]}}));
      assert.throws(()=>task.read({timing:{...timing,fps:12}}));
      assert.throws(()=>poseAssignment({...approved,pace,shared:'Different direction'}));
    }
  }
});

const fixture=red=>encodePng(1,1,Buffer.from([0,red,77,30,255]),4);
const picture=red=>({width:1,height:1,png:new Blob([fixture(red)]),note:'never export here'});

test('motion comparison uses visible pixels, real elapsed time and holds the shorter side',async()=>{
  const {motionRead,pixelChange,observation,comparePlans,position}=await import('../src/light-table/reading.mjs');
  assert.equal(pixelChange([20,1,2,0],[255,5,46,0]),0);
  assert.equal(pixelChange([20,1,2,255],[43,1,2,255]),0);
  assert.equal(pixelChange([20,1,2,255],[44,1,2,255]),1000);
  const a=[0,0,0,255],b=[225,0,0,255];
  const result=motionRead(3,i=>[a,a,b][i]);
  assert.deepEqual(result,{values:[0,1000],step:3,code:'3/1000'});
  for(const invalid of ['1/0','4/1','2/1001','2/-1',null])assert.throws(()=>observation(invalid,3));
  const state={plan:sample(),pictures:[1,2]};
  const poses=[{hold:2,note:'Turn'},{hold:5,note:'Wait'},{hold:10,note:'Look'}];
  const comparison=comparePlans(state,{fps:12,frames:17,poses});
  assert.equal(comparison.length,17/12);
  assert.equal(position(comparison.a,.5).finished,true);
  assert.equal(position(comparison.b,.5).row.index,1);
  assert.equal(position(comparison.b,7/12).row.index,2);
  assert.equal(position(comparison.a,1).frame,7);
  assert.deepEqual(state.plan,sample());
  assert.equal(comparePlans(state,{fps:12,poses:poses.concat(poses),frames:34}),null);
});

test('film frames and game rectangles share exact exposure boundaries, even when a picture returns',()=>{
  const plan=sample(),t=timeline(plan,2);
  assert.equal(t.frames,8);
  assert.deepEqual([0,3,4,5,6,7,8].map(i=>at(t,i)?.index),[0,0,1,1,2,2,undefined]);
  const map=spriteMap(t,256);
  assert.deepEqual(map.poses[2],{x:0,y:144,w:256,h:144,start:6,end:8,hold:2});
  const cut=compact({...plan,rows:plan.rows.slice(1)},['a','b']);
  assert.deepEqual(cut.pictures,['b','a']);
  assert.equal(cut.plan.rows[0].source,0);
  assert.equal(cut.plan.rows[1].x,10);
  assert.deepEqual(bounds(100,80,100,100,pose(0),'contain'),[10,0,80,80]);
  assert.deepEqual(bounds(100,80,100,100,{...pose(0),x:-20},'cover'),[-20,-10,100,100]);
  for(const bad of [{fps:2.5},{screen:'constructor'},{fit:'bad'},{rows:[pose(1),pose(1)]},
    {rows:[pose(1),{...pose(0),zoom:999}]},{rows:Array(6).fill({...pose(0),hold:240})}]){
    assert.throws(()=>timeline({...plan,...bad},2));
  }
});

test('a take round trips without directory paths, unused fields or a partial payload',async()=>{
  const plan=sample(),original=pack({plan:{...plan,title:'hidden name'},pictures:[picture(10),picture(70)]});
  const {plan:next,pictures}=await unpack(original);
  assert.deepEqual(next,plan);
  assert.equal(pictures.length,2);
  assert.deepEqual(Buffer.from(await pictures[1].png.arrayBuffer()),fixture(70));
  assert.deepEqual(dimensions(await pictures[0].png.arrayBuffer(),true),[1,1]);
  assert.doesNotMatch(await original.text(),/hidden name|never export here/);
  for(const file of [new Blob(['broken']),original.slice(0,-1),new Blob([original,'extra'])])await assert.rejects(unpack(file));
  assert.throws(()=>pack({plan,pictures:[picture(1),{...picture(0),height:9000}]}));
});

test('extra shots divide holds without moving a named action or dropping a picture',async()=>{
  const {fitPictures}=await import('../src/light-table/spacing.mjs');
  const {readMiniature}=await import('../src/light-table/role.mjs');
  const proposal=readMiniature('24 fps | 1: Anticipate | 7: Roll | 3: Stop');
  assert.equal(fitPictures(proposal,2),null);
  assert.equal(fitPictures(proposal,12),null);
  for(let n=3;n<=11;n++){
    const fit=fitPictures(proposal,n);
    assert.equal(fit.length,n);
    let frames=0;
    for(const {hold,part,note} of fit){
      if(part===1)assert.equal(frames,{Anticipate:0,Roll:1,Stop:8}[note]);
      assert.ok(hold>=1);
      frames+=hold;
    }
    assert.equal(frames,11);
  }
  assert.throws(()=>readMiniature('12 fps | 1: Float'));
  assert.throws(()=>readMiniature('12 fps | '+'240: Hold | '.repeat(6)));
});

test('check the direction and camera clock without treating proposed timing as a creator decision',async()=>{
  const {direction,cameraGuide,reviewMove}=await import('../src/light-table/registration.mjs');
  const crew=(a,c)=>[{label:'Animation',fields:[{value:a}]},{label:'Camera',fields:[{value:c}]}];
  const brief='The prop moves left to right.';
  assert.equal(direction('Avoid left to right. Roll right-to-left.'),'right to left');
  assert.equal(direction('Left to right, then right to left.'),'');
  assert.equal(cameraGuide([{author:'Another person',label:'Exposure sheet',proposal:'24 fps | 5: Lift | 4: Drop'}],'Animator'),undefined);
  const a=reviewMove(brief,{frames:96},crew('Moves left.','Start at frame 8 moving left. End at frame 40.'));
  assert.equal(a.notes.length,3);
  assert.deepEqual(reviewMove(brief,{frames:96},crew('Moves left to right.','Start at frame 0. End at frame 95.')).notes,[]);
  assert.deepEqual(reviewMove(brief,{frames:96},crew('Do not travel left.','Frame 95.')).notes,[]);
});

async function host(t){
  const s=openStudio(':memory:'),key=randomUUID();
  const p=s.createProject({media:'film',title:'Light study',description:'One movement',creator:'Studio'});
  const server=createStudioServer({store:s,accessKey:key,missionDispatch:false}).listen(0,'127.0.0.1');
  await once(server,'listening');t.after(()=>{server.closeAllConnections();server.close();s.close()});
  const origin='http://127.0.0.1:'+server.address().port;
  const url=origin+'/studio/projects/'+p+'/content/frames/animate';
  assert.notEqual((await fetch(url,{redirect:'manual'})).status,200);
  const login=await fetch(origin+'/studio/sign-in',{redirect:'manual',method:'POST',headers:{origin},body:new URLSearchParams({key})});
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const res=await fetch(url,{headers:{cookie}});
  assert.match(await res.text(),/data-light-table/);
  assert.equal((await fetch(url+'?source=x',{headers:{cookie},redirect:'manual'})).ok,false);
  return {s,p,origin,url,cookie};
}

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('prepare a mixed batch on a phone, retime, align, reopen and export without sending the images',
  {skip:!browser,timeout:45000},async t=>{
  const {s,p,origin,url,cookie}=await host(t);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
  page.setDefaultTimeout(8000);
  const [name,value]=cookie.split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const errors=[],sent=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(req.method()!=='GET'||!req.url().startsWith(origin+'/'))sent.push(req.url())});
  await page.goto(url);
  const $=key=>page.locator('[data-'+key+']');
  const file=(n,red)=>({name:'confidential-'+n+'.png',mimeType:'image/png',buffer:fixture(red)});
  const change=async(key,n)=>{await $(key).fill(String(n));await $(key).blur()};
  const download=async key=>{
    const [file]=await Promise.all([page.waitForEvent('download'),$(key).click()]);
    return readFile(await file.path());
  };
  await $('files').setInputFiles([file(10,0),file(1,255),file(2,128)]);
  await $('poses').getByRole('button').nth(2).waitFor();
  assert.equal(await $('screen-view').evaluate(c=>c.getContext('2d').getImageData(640,360,1,1).data[0]),255);
  await change('hold',7);await $('next').click();await $('copy').click();
  await $('left').click();await $('remove').click();await $('undo').click();
  await $('ghost').check();await $('grid').check();
  await page.getByText('Align this picture').click();
  await change('x',-10);
  await $('screen').selectOption('tall');
  await $('fps').fill('0');await $('fps').blur();
  assert.equal(await $('fps').inputValue(),'24');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const stable=await download('save'),kept=await unpack(new Blob([stable]));
  assert.equal(kept.plan.rows[1].x,-10);
  assert.deepEqual(kept.plan.rows.map(r=>r.hold),[7,2,2,2]);
  assert.equal(kept.pictures.length,3);
  assert.doesNotMatch(stable.toString(),/confidential/);
  await page.reload();
  await $('open').setInputFiles({name:'take.gbframes',mimeType:'application/octet-stream',buffer:stable});
  await $('poses').getByRole('button').nth(3).waitFor();
  assert.equal(await $('screen').inputValue(),'tall');
  await $('files').setInputFiles([file(4,0),{...file(5,0),buffer:Buffer.from('bad')}]);
  await page.waitForSelector('[data-status][data-error]');
  assert.equal(await $('poses').getByRole('button').count(),4);
  // Step the actual animation clock between two held poses, without
  // depending on machine speed or the display refresh rate.
  assert.deepEqual(await page.evaluate(()=>{
    const real=window.requestAnimationFrame;
    const now=performance.now();
    let tick;
    try{
      window.requestAnimationFrame=f=>{tick=f;return 0};
      document.querySelector('[data-play]').click();
      tick(now+425);
      const label=()=>document.querySelector('[data-selection]').textContent;
      const current=label();
      document.querySelector('[data-next]').click();
      return [current,label()];
    }finally{window.requestAnimationFrame=real}
  }),['Pose 3 of 4','Pose 4 of 4']);
  await $('poses').getByRole('button').first().click();
  await $('loop').uncheck();await $('play').click();
  await page.waitForFunction(()=>document.querySelector('[data-time]').textContent==='Frame 12 / 12');
  const map=JSON.parse(await download('timing'));
  assert.equal(map.frames,13);
  assert.equal(map.poses[1].start,7);
  assert.deepEqual(dimensions(Uint8Array.from(await download('sheet')).buffer,true),[map.width,map.height]);
  assert.deepEqual(dimensions(Uint8Array.from(await download('still')).buffer,true),[720,1280]);
  assert.deepEqual(errors,[]);assert.deepEqual(sent,[]);
  assert.equal(s.library.projectAssets(p).length,0);
});
