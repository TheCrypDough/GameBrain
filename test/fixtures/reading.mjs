import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtemp,rm,mkdir} from 'node:fs/promises';
import {createWebBuilds} from '../../src/web-build.mjs';
import {studio} from './scene-studio.mjs';
import {nextMorning} from './story-crossing.mjs';
import {borrowedHour,tideMarks} from '../../src/story-lab/borrowed-hour.mjs';

export const phrase='The harbor clock had room for just one more hour.';
export const response={moment:'handoff',reaction:'surprise',observation:'I expected the other boat. <a> & "secret"'};

export async function reading(t,{intercept,initialize,runner={},marks=tideMarks,branches=f=>f}={}){
  let now=Date.now();
  const root=await mkdtemp(join(tmpdir(),'gb-first-reader-'));
  const home=join(root,'host');
  let host;
  try{
    await mkdir(home);
    const webBuilds=createWebBuilds({storageDirectory:join(home,'web-builds')});
    const file=initialize&&join(home,'studio.sqlite');
    if(initialize)initialize(file);
    host=await studio(t,{runner,webBuilds:intercept?intercept(webBuilds):webBuilds,screeningClock:()=>now},file);
  }finally{
    // Node runs after hooks in registration order. Close SQLite first.
    t.after(()=>rm(root,{recursive:true,force:true,maxRetries:3}));
  }
  const {p,store,lab,approve,send,base}=host;
  const later=nextMorning(host);
  const revision=uuid(),decision=uuid();
  const before='Private preface. ';
  store.manuscript.save(p,{id:revision,parent:null,title:'Private chapter',body:before+phrase+' Private coda.'});
  store.manuscript.decide(p,{id:decision,revision,action:'approve',prior:null});
  const first=lab.save(p,{id:uuid(),parent:null,scene:borrowedHour,fact:null,
    passage:{decision,start:before.length,end:before.length+phrase.length}},marks);
  const fields={...branches(later.fields),review:approve(first)};
  const passage=store.storyPaths.plan(p,first.id,fields).reading.token;
  const make=async options=>{
    const res=await send(base+'/'+first.id+'/paths',{...fields,...options});
    assert.equal(res.status,303);
    return res.headers.get('location');
  };
  const play=await make({intent:'reading',passage}),id=play.split('/').at(-2);
  const desk=play.replace(/play$/u,'first-reader');
  const guest=(action,token,fields={},path='/first-reader')=>send(path,{action,token,...fields},false);
  async function invite(){
    const res=await send(desk,{intent:'invite'});
    assert.equal(res.status,303);
    assert.equal(res.headers.get('location'),desk);
    const html=await (await send(desk)).text();
    const token=html.match(/\/first-reader#([\w-]{32})"/u)?.[1];
    assert.ok(token);
    return token;
  }
  async function start(){
    const res=await guest('start',await invite());
    assert.equal(res.status,200);
    return res.json();
  }
  const withdraw=()=>store.manuscript.decide(p,{id:uuid(),revision,action:'withdraw',prior:decision});
  const list=()=>store.firstReaders.list(p,id);
  return {...host,root,home,make,play,id,first,desk,fields,decision,passage,later,guest,invite,start,withdraw,list,
    expire:()=>{now+=15*60_000}};
}
