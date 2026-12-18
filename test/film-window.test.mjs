import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filmPlayerBody, playableFilmPlayer } from '../src/playable-film.mjs';

// Load the same HTML and script as the film package. Drive only media time,
// page visibility and the interval queue. This lets a click fall between
// timer notifications without sleeping or racing a real decoder.
const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;

async function studio(t,mode='after') {
  const { chromium }=await import('playwright-core');
  const driver=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>driver.close());
  const page=await driver.newPage({viewport:{width:375,height:812},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const film={opening:'a',scenes:[
    {id:'a',label:'The crossing',clip:'a',timing:{mode,seconds:2,next:'c'},
      choices:[{label:'Turn',next:'b'},{label:'Look ahead',next:'c'}]},
    {id:'b',label:'A second set',clip:'b',choices:[]},
    {id:'c',label:'The window',clip:'c',choices:[]}
  ]};
  const shell='https://player.invalid/';
  const url=shell+'screen-assets/window.html';
  await page.route('**/*',route=>{
    const dest=route.request().url();
    if (dest===shell) return route.fulfill({contentType:'text/html',body:'<iframe src="/screen-assets/window.html"></iframe>'});
    if (dest===url) return route.fulfill({contentType:'text/html',body:filmPlayerBody(film,'/player.js')});
    if (dest===shell+'player.js') return route.fulfill({contentType:'text/javascript',body:playableFilmPlayer});
    return route.abort();
  });
  await page.goto(shell);
  const frame=page.frames().find(f=>f.url()===url);
  assert.ok(frame);
  await page.evaluate(()=>{
    window.paths=[];
    addEventListener('message',e=>{if(e.data?.type==='gamebrain:film-path')window.paths.push(e.data.key);});
  });
  await frame.evaluate(()=>{
    const v=document.querySelector('video');
    const state=window.probe={now:0,ended:false,position:0,hidden:false,clips:[],timers:[],active:[]};
    Object.defineProperties(v,{
      duration:{value:5},currentTime:{get:()=>state.position},ended:{get:()=>state.ended},
      src:{set:url=>{state.clips.push(url);state.position=0;state.ended=false;}},
      play:{value:async()=>{}}
    });
    Object.defineProperty(document,'hidden',{get:()=>state.hidden});
    performance.now=()=>state.now;
    window.setInterval=job=>{state.timers.push(job);state.active.push(true);return state.timers.length;};
    window.clearInterval=id=>{if(id)state.active[id-1]=false;};
    state.event=type=>v.dispatchEvent(new Event(type));
    state.end=()=>{state.position=5;state.ended=true;state.event('ended');};
    state.visit=()=>{
      const start=document.getElementById('start-film');
      if (start.hidden) {state.end();state.buttons()[0].click();}
      else start.click();
      state.event('playing');
    };
    state.buttons=()=>[...document.querySelectorAll('#decision button')];
    state.hold=()=>{state.visit();state.end();};
    state.move=()=>{state.visit();state.position=4;state.event('timeupdate');};
    state.visible=flag=>{state.hidden=!flag;document.dispatchEvent(new Event('visibilitychange'));};
    state.more=()=>document.getElementById('untimed').click();
  });
  const reset=()=>frame.evaluate(()=>{
    const p=window.probe;
    p.clips.length=0;p.now=0;
    if(p.hidden)p.visible(true);
    if(document.getElementById('untimed').checked)p.more();
  });
  return {page,frame,reset,errors};
}

test('held choices close at the deadline, independent of the interval callback order',{skip:!browser},async t=>{
  const {page,frame,reset,errors}=await studio(t);
  const expected=[];
  for(const at of [1999,2000,2001,2099]) for(const order of ['click','timer']) for(const pick of ['b','c']) {
    await reset();
    const clips=await frame.evaluate(({at,order,pick})=>{
      const p=window.probe;p.hold();
      const fire=p.timers.at(-1),[turn,ahead]=p.buttons();
      p.now=at;
      if(order==='timer')fire();
      (pick==='b'?turn:ahead).click();
      if(order==='click')fire();
      if(at===2099){
        // A duplicate click and queued timer must stay with this visit.
        turn.click();ahead.click();fire();
      }
      p.event('playing');p.event('playing');
      return p.clips;
    },{at,order,pick});
    assert.deepEqual(clips,['a',at<2000?pick:'c'],at+' ms, '+order+' first, '+pick);
    expected.push(at<2000?'a-'+pick:'a-c-wait');
  }
  await page.waitForFunction(n=>window.paths.length>=n,expected.length);
  assert.deepEqual(await page.evaluate(()=>window.paths),expected);
  assert.deepEqual(errors,[]);
});

test('unlimited time, a resumed hold and a new visit ignore cancelled timers',{skip:!browser},async t=>{
  const {frame,errors}=await studio(t);
  const result=await frame.evaluate(()=>{
    const p=window.probe;p.hold();
    const original=p.timers.at(-1),[turn]=p.buttons();
    p.visible(false);p.now=2500;original();turn.click();
    const hidden=[...p.clips];
    p.visible(true);original();p.now=3000;
    const resumed=p.timers.at(-1);
    p.more();p.now=8000;resumed();original();
    const unlimited=[...p.clips];
    turn.click();p.event('playing');p.end();p.more();
    p.buttons()[0].click();p.event('playing');p.end();
    turn.click();resumed();original();
    const current=[...p.clips];
    p.now=10000;p.timers.at(-1)();
    return {hidden,unlimited,current,final:p.clips};
  });
  assert.deepEqual(result,{hidden:['a'],unlimited:['a'],current:['a','b','a'],final:['a','b','a','c']});
  assert.deepEqual(errors,[]);
});

test('moving choices keep the last valid intent while the ended event is pending',{skip:!browser},async t=>{
  const {frame,page,errors}=await studio(t,'during');
  const got=await frame.evaluate(()=>{
    const p=window.probe;p.move();
    const [turn,ahead]=p.buttons();
    p.position=4.999;turn.click();
    p.position=5;ahead.click();p.end();p.event('playing');p.end();
    p.buttons()[0].click();p.event('playing');
    p.position=4;p.event('timeupdate');turn.click();
    p.position=5;p.buttons()[0].click();p.end();p.event('playing');
    return p.clips;
  });
  assert.deepEqual(got,['a','b','a','c']);
  await page.waitForFunction(()=>window.paths.length>=2);
  assert.deepEqual(await page.evaluate(()=>window.paths),['a-b','a-c-wait']);
  assert.deepEqual(errors,[]);
});
