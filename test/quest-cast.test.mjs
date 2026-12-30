import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {execFile} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buffer} from 'node:stream/consumers';
import {promisify} from 'node:util';
import yauzl from 'yauzl';
import {stageHost,chrome} from './fixtures/stage-host.mjs';
import {defaultFigure} from '../src/figure/recipe.mjs';
import {readPiece,pieceFor} from '../src/figure/stage.mjs';
import {initial,pack,places} from '../src/quest/track.mjs';
import {questMark} from '../src/quest/film.mjs';
import {questPlayers,travelerArt} from '../src/quest/cast.mjs';

const make=(s,p,name,fabric,previous=null)=>s.actors.save(p,{id:uuid(),design:null,previous,workflow:null,
  data:{...defaultFigure,name,fabric,body:'compact',suit:'mariner',motion:'guard',travel:true}});
const draft=cast=>({id:uuid(),previous:null,copied:null,workflow:null,sources:[],data:initial,questCast:cast});
function troupe(s,p){
  return {...roster(s,p),keeper:make(s,p,'Private keeper','#d12759').id};
}
function roster(s,p){
  const maker=make(s,p,'Private lead','#2091b4');
  const envoy=make(s,p,'Private envoy','#aa1b23');
  const ally=make(s,p,'Private ally','#0c6e49');
  return {maker:maker.id,envoy:envoy.id,ally:ally.id};
}

test('RPG casting resolves exact takes in one project, including earlier pages, forks and removal',async t=>{
  const {s,p,other,send,base}=await stageHost(t);
  const cast=roster(s,p),level=s.levels.save(p,draft(cast));
  const next=make(s,p,'New wardrobe','#000100',cast.maker);
  const alien=make(s,other,'Not here','#aaaaaa');
  assert.deepEqual(s.levels.open(p,level.id).questCast,cast);
  const outfit=travelerArt(s.actors,p,level.questCast);
  assert.deepEqual([outfit.maker.name,outfit.maker.motion,outfit.maker.fabric],['Traveler','walk','#2091b4']);
  assert.equal(outfit.maker.travel,false);
  for(const value of [{...cast,ally:alien.id},{...cast,maker:next.data},{...cast,foo:true},[next.id],{}]){
    assert.throws(()=>s.levels.save(p,draft(value)));
  }
  assert.throws(()=>s.levels.save(other,draft(cast)));
  assert.throws(()=>s.levels.save(p,draft({...cast,keeper:alien.id})));
  assert.throws(()=>s.levels.save(p,draft({...cast,keeper:false})));
  const host=s.levels.save(p,draft({...cast,keeper:next.id}));
  for(const prior of [cast,null]){
    assert.throws(()=>s.levels.save(p,{...draft(prior),copied:host.id}),/Review the keeper/);
  }
  assert.deepEqual(s.levels.save(p,{...draft({...cast,keeper:null}),copied:host.id}).questCast,cast);
  const {questCast,...stale}=draft(cast);
  for(const key of ['previous','copied']){
    assert.throws(()=>s.levels.save(p,{...stale,[key]:level.id}),/Review the quest cast/);
  }
  const fork=s.levels.save(p,{...draft({...cast,maker:next.id}),copied:level.id});
  assert.equal(fork.questCast.maker,next.id);
  assert.ok(!s.levels.save(p,{...draft(null),previous:level.id}).questCast);
  for(let i=0;i<20;i++)make(s,p,'Additional '+i,'#888888');
  const first=questPlayers(s.actors,p,'start',cast);
  assert.ok(first.options.find(a=>a.id===cast.maker));
  const older=await (await send(base+'/levels?questPlayers='+first.before)).json();
  assert.ok(older.options.find(a=>a.id===cast.maker));
  assert.ok(!JSON.stringify(older).includes(alien.id));
  assert.equal((await send(base+'/levels?questPlayers=-1')).status,400);
  assert.equal((await send(base+'/film-stage?level='+level.id+'&role=constructor')).status,404);
});

test('street framing respects stage bounds at every stop on central and edge maps',()=>{
  for(const points of [initial.points,[[2,2],[18,2],[2,10],[18,10],[10,2],[10,10],[10,6]]]){
    for(const pair of [false,true])for(const i of places.keys()){
      const frame=questMark({...initial,points},i,pair);
      const piece={...pieceFor(uuid()),...frame};
      assert.deepEqual(readPiece(piece),piece);
      assert.ok(frame.height>430);
    }
  }
});

const godot=process.env.GAMEBRAIN_TEST_GODOT;
test('an offline game and editable Godot models share appearance without private performance records',
  {timeout:75000},async t=>{
    const {s,p,send,tmp,base}=await stageHost(t);
    const cast=troupe(s,p);
    const level=s.levels.save(p,draft(cast));
    const response=await send(base+'/levels/'+level.id+'/course.zip');
    assert.equal(response.status,200);
    const zip=await yauzl.fromBufferPromise(Buffer.from(await response.arrayBuffer()),{strictFileNames:true});
    try{
      for await(const item of zip.eachEntry()){
        const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(item));
        for(const token of [p,level.id,...Object.values(cast),'Private lead','Private ally','Private envoy','Private keeper']){
          assert.equal(bytes.includes(token),false,item.fileName);
        }
        const file=join(tmp,item.fileName);
        await mkdir(dirname(file),{recursive:true});await writeFile(file,bytes);
      }
    }finally{zip.close();}
    const html=await readFile(join(tmp,'index.html'),'utf8');
    assert.ok(html.includes('#2091b4')&&html.includes('#0c6e49')&&html.includes('#d12759'));
    assert.deepEqual(JSON.parse(await readFile(join(tmp,'level.json'),'utf8')),pack(initial));
    const root=join(tmp,'godot'),profile=JSON.parse(await readFile(join(root,'course.json'),'utf8'));
    assert.deepEqual(profile.cast,['maker','envoy','ally','keeper']);
    for(const role of profile.cast){
      const bytes=await readFile(join(root,role+'.glb'));
      assert.equal(bytes.readUInt32LE(0),0x46546c67);
      assert.ok(bytes.includes('still')&&bytes.includes('run'));
    }
    await t.test('Godot keeps the host in town as the hero recruits a companion and rewinds',{skip:!godot},async()=>{
      const invoke=async args=>{
        const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',root,...args],
          {windowsHide:true,timeout:24000});
        assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|ERROR:/u);
        return stdout;
      };
      await invoke(['--import']);
      await writeFile(join(root,'CastTest.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("play")

func play() -> void:
    var game = load("res://Quest.tscn").instantiate()
    root.add_child(game)
    await process_frame
    var hud = game.get_node("HUD/Panel")
    var host = hud.portrait
    if host == null or not host.visible or host.mood != "doubt" or host.targets.size() != 16:
        print("Missing face ",host, " ",host.targets.size() if host else -1)
        quit(6)
        return
    hud.steady.button_pressed = true
    var players: Dictionary = game.cast_members
    if players.size() != 4 or not players.keeper.model.visible:
        quit(1)
        return
    var town: Vector3 = players.keeper.carrier.position
    var screen = game.get_node("Camera").unproject_position(town)
    assert(not hud.labels[0].get_global_rect().has_point(screen))
    game.advance("maker")
    if not players.maker.model.visible or players.envoy.model.visible or players.ally.model.visible:
        quit(2)
        return
    for step in ["go1","gather","go3","recruit"]:
        game.advance(step)
    var friend = hud.portrait
    if friend == null or friend.mood != "grin" or friend.is_processing():
        quit(7)
        return
    var active := 0
    for row in friend.targets:
        var actual: float = row[0].get_blend_shape_value(row[1])
        assert(is_equal_approx(actual,row[2]))
        if actual > 0:
            active += 1
    assert(active == 6)
    if not players.ally.model.visible or game.get_node("Traveler").visible:
        quit(3)
        return
    if not players.keeper.model.visible or players.keeper.carrier.position != town or players.keeper.animation.assigned_animation != "still":
        quit(5)
        return
    game.seek(0)
    game.advance("envoy")
    if not players.envoy.model.visible or players.maker.model.visible or players.ally.model.visible:
        quit(4)
        return
    print("Cast restored")
    quit()
`);
      assert.match(await invoke(['--script','CastTest.gd']),/Cast restored/);
    });
  });

test('cast a game on a phone, reopen the pinned edition, then film those performers on that set',
  {skip:!chrome,timeout:72000},async t=>{
    const {base,launch,s,p,cookie,tmp,send}=await stageHost(t);
    const cast=troupe(s,p);
    const page=await (await launch()).newPage({viewport:{width:375,height:812},hasTouch:true,acceptDownloads:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(13000);
    const [name,value]=cookie.split('=');
    await page.context().addCookies([{name,value,url:new URL(base).origin}]);
    const q=k=>page.locator('[data-q-'+k+']'),lv=k=>page.locator('[data-lv-'+k+']');
    const choose=role=>q('cast="'+role+'"');
    await page.goto(base+'/levels?genre=quest');
    await q('casting').locator('summary').tap();
    for(const [role,id] of Object.entries(cast))await choose(role).selectOption(id);
    await q('restore-cast').tap();
    assert.equal(await choose('maker').inputValue(),'');
    for(const [role,id] of Object.entries(cast))await choose(role).selectOption(id);
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-q-portrait]')].every(c=>
      c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(v=>v)));
    await q('view').tap();await q('journey').waitFor();
    await q('action="maker"').tap();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await lv('save').tap();
    await lv('pin').waitFor();
    await page.locator('[data-lv-game]:not([inert])').waitFor();
    const saved=page.url(),id=saved.split('/').at(-1);
    assert.deepEqual(s.levels.open(p,id).questCast,cast);
    const other=make(s,p,'New lead','#010100',cast.maker);
    await q('casting').locator('summary').tap();
    await q('refresh').tap();
    await q('cast-status').filter({hasText:'available'}).waitFor();
    assert.equal(await choose('maker').inputValue(),cast.maker);
    await choose('maker').selectOption(other.id);
    assert.ok(await lv('set').isHidden());
    await q('restore-cast').tap();
    await lv('pin').tap();
    await lv('stop').selectOption('tower');
    const film=lv('film-as="maker"');
    assert.match(await lv('film-as="keeper"').getAttribute('href'),/stop=tower&role=keeper/);
    assert.match(await film.getAttribute('href'),/stop=tower/);
    const [download]=await Promise.all([page.waitForEvent('download'),lv('html').tap()]);
    const file=join(tmp,'player.html');await download.saveAs(file);
    const output=await readFile(file,'utf8');
    assert.ok(!output.includes(other.id)&&!output.includes(other.data.fabric));
    assert.equal((await send(base+'/film-stage?level='+id+'&stop=unknown')).status,404);
    await film.tap();
    await page.locator('[data-film-stage]:not([inert])').waitFor();
    await page.locator('[data-fs-missing]').waitFor({state:'hidden'});
    assert.equal(await page.locator('[data-fs-partner]').inputValue(),cast.ally);
    await page.locator('[data-fs-save]').tap();
    await page.waitForURL(url=>url.pathname.includes('/actors/'+cast.maker+'/stage/'));
    const scene=s.filmStage.open(p,cast.maker,page.url().split('/').at(-1));
    assert.deepEqual(scene.cast.map(take=>take.id),[cast.maker,cast.ally]);
    assert.equal(scene.plan.piece.version,s.library.levelSets.source(p,id).version);
    const placement=questMark(initial,5,true);
    for(const [k,v] of Object.entries(placement))assert.equal(scene.plan.piece[k],v);
    await page.goto(base+'/film-stage?level='+id+'&role=keeper&stop=town');
    await page.locator('[data-film-stage]:not([inert])').waitFor();
    assert.equal(await page.locator('[data-fs-partner]').inputValue(),cast.maker);
    await page.locator('[data-fs-save]').tap();
    await page.waitForURL(url=>url.pathname.includes('/actors/'+cast.keeper+'/stage/'));
    const encounter=s.filmStage.open(p,cast.keeper,page.url().split('/').at(-1));
    assert.deepEqual(encounter.cast.map(take=>take.id),[cast.keeper,cast.maker]);
    await page.context().setOffline(true);
    await page.goto(pathToFileURL(file).href);
    await q('view').tap();await q('journey').waitFor();
    await q('action="maker"').tap();
    await q('camera').tap();
    assert.equal(await page.locator('[data-q-cast]').count(),0);
    assert.ok((await q('bag').innerText()).includes(initial.maker));
    assert.deepEqual(errors,[]);
  });
