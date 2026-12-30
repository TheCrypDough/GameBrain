import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {join} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {coverage,pieceFor,shot} from '../src/figure/stage.mjs';
import {createFilmPrinter} from '../src/film-print/printer.mjs';
import {questMark} from '../src/quest/film.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {levelFootage} from '../src/levels/events.mjs';
import {levelReturn,onLocation} from '../src/levels/film-return.mjs';

const fresh=(s,p,genre='quest')=>s.levels.save(p,{id:uuid(),workflow:null,copied:null,previous:null,
  sources:[],data:levelKind(genre).initial});

test('only an exact street placement suggests a moment, every Level Studio set offers the right actions',async t=>{
  const {s,p}=await stageHost(t);
  for(const genre of ['scroll','shooter','stealth','voxel','life','quest']){
    const level=fresh(s,p,genre),piece=pieceFor(uuid()),record={cast:[{}],plan:{piece}};
    if(genre==='quest')Object.assign(piece,questMark(level.data,2,false));
    const result=levelReturn(s,p,record,level.id);
    assert.deepEqual(result.events.map(row=>row[0]),levelFootage(genre==='quest'?'questroads':genre).map(row=>row[0]));
    if(genre==='quest'){
      assert.equal(result.event,'arrive-shop');
      piece.x+=2;
      assert.equal(levelReturn(s,p,record,level.id).event,null);
    }else assert.ok(!result.event);
  }
});

test('film a real location and take it back through two private revisions and offline playback',
  {skip:!chrome||!process.env.GAMEBRAIN_TEST_FFMPEG,timeout:115000},async t=>{
    const {s,send,base:url,launch,cookie,tmp,other}=await stageHost(t,tmp=>({
      filmPrinter:createFilmPrinter({browser:chrome,scratchRoot:join(tmp,'print'),enabled:true})
    }));
    const p=s.createProject({title:'Private crossing',creator:'Studio',description:'Two visits',media:'game'});
    const base=new URL(url).origin+'/studio/projects/'+p;
    const level=fresh(s,p),second=fresh(s,p);
    const {id:version}=await (await send(base+'/levels/'+level.id+'/set',{level:level.id})).json();
    const plan=coverage(true);
    plan.shots=[{...shot('stage',24),focus:'deep',lens:28,move:'fixed'}];
    plan.piece={...pieceFor(version),...questMark(level.data,5,true)};
    const {id,take}=s.filmStage.firstScene(p,null,{plan,partner:'stand-in',id:uuid()});
    const stage=base+'/actors/'+take+'/stage/'+id;
    const page=await (await launch()).newPage({viewport:{width:375,height:812},isMobile:true,hasTouch:true});
    const [name,value]=cookie.split('='),errors=[];
    await page.context().addCookies([{name,value,url:new URL(url).origin}]);
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(11500);
    const fs=key=>page.locator('[data-fs-'+key+']'),input=k=>page.locator('[name='+k+']');
    const ready=async()=>{
      await page.goto(stage);
      await page.locator('[data-film-stage]:not([inert])').waitFor();
      await fs('missing').waitFor({state:'hidden'});
    };
    const place=async()=>{
      await fs('use-film').tap();
      await page.locator('[data-from-set]').waitFor();
    };
    const save=async label=>{
      await page.locator('[data-cinematics] [name=label]').fill(label);
      await page.locator('[data-cinematics] button.action').tap();
      await page.waitForURL(/canvas\?revision=/u);
      return new URL(page.url()).searchParams.get('revision');
    };
    await ready();
    assert.ok(await fs('game').isHidden());
    await fs('render').tap();
    await fs('use-film').waitFor({timeout:65000});
    const film=s.filmStage.find(p,take,id);
    assert.equal(await fs('moment').inputValue(),'arrive-tower');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(s.levels.built(p,level.id),null);
    await place();
    const revisionId=s.levels.built(p,level.id);
    const link=new URL(page.url()),query=link.searchParams;
    assert.ok(link.pathname.endsWith('/'+revisionId+'/cinematics'));
    assert.equal(await input('when0').inputValue(),'arrive-tower');
    assert.equal(await input('clip0').inputValue(),film.id);
    assert.equal(await input('video').inputValue(),film.id);
    assert.equal(await input('a').inputValue(),'arrive-tower');
    assert.notEqual(await input('b').inputValue(),'arrive-tower');
    assert.equal(s.levels.cuts(p,level.id).length,0);
    const cut=await save('At the tower');
    assert.equal(s.levels.cuts(p,level.id)[0].id,cut);
    assert.equal(s.levels.cuts(other,level.id).length,0);
    await ready();
    assert.equal(await fs('version').inputValue(),cut);
    await place();
    assert.match(await page.locator('[data-from-set]').innerText(),/already plays/);
    assert.equal(await input('clip1').count(),0);
    await ready();
    await fs('moment').selectOption('arrive-camp');
    await place();
    assert.equal(await input('when0').inputValue(),'arrive-tower');
    assert.equal(await input('when1').inputValue(),'arrive-camp');
    assert.equal(await input('clip1').inputValue(),film.id);
    const both=await save('Keep the tower');
    const events=key=>s.revisionWebBuild(p,key).build.cinematic.cues.map(c=>c.event);
    assert.deepEqual(events(cut),['arrive-tower']);
    assert.deepEqual(events(both),['arrive-tower','arrive-camp']);
    const context={store:s,p,revisionId,source:{kind:'level',events:new Map(levelFootage('quest'))}};
    const legacy=onLocation(context,query);
    assert.equal(legacy.label,null);
    assert.equal(legacy.rows[0].event,'');
    context.source.events=new Map(levelFootage('questroads'));
    const prior=levelFootage('quest').map(([event])=>({event,versionId:uuid()}));
    const full=onLocation({...context,previous:{cues:prior}},query);
    assert.equal(full.full,true);
    assert.deepEqual(full.rows,prior);
    const swap=onLocation({...context,previous:{cues:[{event:'arrive-tower',versionId:uuid()}]}},query);
    assert.equal(swap.replace,'arrive-tower');
    assert.equal(swap.rows.length,1);
    const otherRevision=(await (await send(base+'/levels/'+second.id+'/build',{label:'Same map'})).json()).id;
    assert.equal((await send(link.href.replace(revisionId,otherRevision))).status,409);
    for(const k of ['movie','shot','onSet','moment']){
      const bad=new URL(link);
      bad.searchParams.set(k,uuid());
      assert.equal((await send(bad)).status,409);
    }
    const file=join(tmp,'game.html');
    const response=await send(base+'/revisions/'+both+'/play/export?format=html');
    assert.equal(response.status,200);
    const offline=await response.text();
    for(const token of [id,p,take,level.id,version,film.id,'Private crossing'])assert.ok(!offline.includes(token));
    await writeFile(file,offline);
    s.library.unpin(p,film.id);
    assert.equal((await send(link)).status,409);
    await page.goto('about:blank');
    await page.context().setOffline(true);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.goto(pathToFileURL(file).href);
    const q=k=>page.locator('[data-q-'+k+']');
    for(const step of ['envoy','go3'])await q('action="'+step+'"').tap();
    const movie=page.locator('#gb-cinematic[data-gb-event="arrive-camp"]');
    await movie.waitFor();
    await movie.locator('video').evaluate(video=>video.play());
    await movie.waitFor({state:'detached'});
    await q('action="go1"').tap();
    assert.ok(await q('action="gather"').isVisible());
    assert.deepEqual(errors,[]);
  });
