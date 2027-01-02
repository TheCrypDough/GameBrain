import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID as uuid} from 'node:crypto';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {studio} from './fixtures/scene-studio.mjs';
import {startingLook} from '../src/look/profiles.mjs';
import {levelKind} from '../src/levels/kinds.mjs';
import {colorPanel} from '../src/levels/color.mjs';

const browser=process.env.GAMEBRAIN_TEST_CHROMIUM;
const choice=(looks,p,base=null,style='anime')=>{
  const look={...startingLook(style),name:'Private look',direction:'Hidden instruction',avoid:'Hidden exclusion'};
  return looks.save(p,{action:'adopt',look,source:null,base});
};
const level=(data,patch)=>({id:uuid(),previous:null,copied:null,workflow:null,sources:[],data,...patch});

test('six game types can keep, fork and remove an exact project look without private direction',async t=>{
  const {p,other,store:{levels,looks}}=await studio(t);
  const adopted=choice(looks,p);
  const color={id:adopted.active.id,mix:68};
  const wrong=choice(looks,other);
  const data=levelKind('scroll').initial;
  for(const bad of [false,undefined,{...color,id:wrong.active.id},{...color,mix:100.1},{...color,mix:0},
    {...color,mix:'20'},{...color,direction:'Invent a grade'}]){
    assert.throws(()=>levels.save(p,level(data,{color:bad})));
  }
  const rows=[];
  for(const genre of ['scroll','stealth','shooter','quest','life','voxel']){
    const first=levels.save(p,level(levelKind(genre).initial,{color}));
    assert.equal(first.color.mix,68);
    assert.equal(first.color.version,1);
    rows.push(first);
  }
  choice(looks,p,adopted.base,'cartoon');
  for(const row of rows){
    const take=levels.open(p,row.id);
    assert.equal(take.color.id,color.id);
    assert.deepEqual(take.color.palette,adopted.active.look.palette);
    assert.ok(!Object.hasOwn(take.data,'color'));
    const surface=colorPanel({playerColor:take.color},true);
    assert.ok(surface.includes('id="lv-tones"'));
    for(const hidden of ['Private look','Hidden',p,color.id,'data-gain'])assert.ok(!surface.includes(hidden));
    assert.throws(()=>levels.save(p,level(row.data,{previous:row.id})),/Review the level colors/);
    const fork=levels.save(p,level(row.data,{copied:row.id,color}));
    assert.deepEqual(fork.color,take.color);
    const plain=levels.save(p,level(row.data,{previous:row.id,color:null}));
    assert.ok(!plain.color);
    assert.equal(levels.open(p,row.id).color.id,color.id);
  }
});

test('compare a grade in play and offline, and keep the chosen version on an older level',
  {skip:!browser,timeout:45000},async t=>{
  const {p,store,origin,accessKey,base}=await studio(t);
  const adopted=choice(store.looks,p);
  const {chromium}=await import('playwright-core');
  const app=await chromium.launch({executablePath:browser,chromiumSandbox:true});
  t.after(()=>app.close());
  const page=await app.newPage({viewport:{width:1280,height:850}});
  page.setDefaultTimeout(8000);
  const issues=[];
  page.on('pageerror',e=>issues.push(e.message));
  page.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,130));});
  const login=await fetch(origin+'/studio/sign-in',{method:'POST',headers:{origin},body:new URLSearchParams({key:accessKey}),redirect:'manual'});
  const [name,value]=login.headers.get('set-cookie').split(';')[0].split('=');
  await page.context().addCookies([{name,value,url:origin}]);
  const levels=origin+base.replace('story-lab','levels');
  const lv=k=>page.locator('[data-lv-'+k+']');
  const shot=()=>lv('screen').screenshot();
  await page.goto(levels);
  const first=await shot();
  assert.equal(await lv('color').inputValue(),'');
  await lv('color').selectOption('project');
  await lv('color-mix').fill('88');
  assert.ok(await page.locator('[data-color-changed]').isVisible());
  const after=await shot();
  const transfer=await page.locator('#lv-tones').innerHTML();
  assert.ok(!first.equals(after));
  await lv('tones').uncheck();
  assert.ok(first.equals(await shot()));
  await lv('save').click();
  await page.waitForURL(levels+'/*');
  const saved=store.levels.open(p,page.url().split('/').at(-1));
  assert.equal(saved.color.mix,88);
  choice(store.looks,p,adopted.base,'cartoon');
  await page.reload();
  assert.equal(await lv('color').inputValue(),'saved');
  assert.ok(await lv('tones').isChecked());
  assert.equal(await lv('color-mix').inputValue(),'88');
  // The saved version adds controls above the canvas. Compare the exact transfer
  // independently of the fractional position at which the browser paints it.
  assert.equal(await page.locator('#lv-tones').innerHTML(),transfer);
  const kept=await shot();
  await lv('tones').uncheck();
  assert.ok(!kept.equals(await shot()));
  await lv('tones').check();
  await page.setViewportSize({width:360,height:810});
  assert.ok(await lv('color-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  await lv('start').click();await lv('tones').uncheck();
  assert.ok(await lv('input').isVisible());
  await lv('back').click();
  const [download]=await Promise.all([page.waitForEvent('download'),lv('html').click()]);
  const out=await mkdtemp(join(tmpdir(),'gb-level-color-'));
  t.after(()=>rm(out,{recursive:true,force:true,maxRetries:3}));
  const file=join(out,'level.html');
  await download.saveAs(file);
  const html=await readFile(file,'utf8');
  for(const hidden of ['Private look','Hidden instruction','Hidden exclusion',saved.color.id,p])assert.ok(!html.includes(hidden));
  const offline=await app.newPage({viewport:{width:1040,height:800}});
  offline.on('pageerror',e=>issues.push(e.message));
  offline.on('console',m=>{if(m.type()==='error')issues.push(m.text().slice(0,130));});
  await offline.goto(pathToFileURL(file).href);
  const before=offline.locator('[data-lv-tones]');
  await before.waitFor({timeout:4000});
  assert.ok(await before.isChecked());
  const screen=offline.locator('[data-lv-screen]');
  const colored=await screen.screenshot();
  await before.uncheck();
  assert.ok(!colored.equals(await screen.screenshot()));
  assert.deepEqual(issues,[]);
});

test('browser and Godot share level colors while HUD, names and project links stay separate',
  {timeout:180000},async t=>{
  const {writeFile}=await import('node:fs/promises');
  const {promisify}=await import('node:util');
  const {execFile}=await import('node:child_process');
  const {buffer}=await import('node:stream/consumers');
  const {default:yauzl}=await import('yauzl');
  const {portableColor}=await import('../src/look/player-color.mjs');
  const {p,base,store,send}=await studio(t);
  const {active}=choice(store.looks,p);
  const godot=process.env.GAMEBRAIN_TEST_GODOT;
  const scenes={scroll:'Level',stealth:'Level',shooter:'Course',voxel:'Island',life:'Home',quest:'Quest'};
  for(const [genre,scene] of Object.entries(scenes)){
    const saved=store.levels.save(p,level(levelKind(genre).initial,{color:{id:active.id,mix:81}}));
    const res=await send(base.replace('story-lab','levels/')+saved.id+'/course.zip');
    assert.equal(res.status,200);
    const files=new Map();
    const zip=await yauzl.fromBufferPromise(Buffer.from(await res.arrayBuffer()),{strictFileNames:true});
    try{
      for await(const entry of zip.eachEntry()){
        const bytes=await buffer(await promisify(zip.openReadStream.bind(zip))(entry));
        for(const text of ['Private look','Hidden instruction','Hidden exclusion',active.id,saved.id,p])
          assert.ok(!bytes.includes(Buffer.from(text)),entry.fileName);
        files.set(entry.fileName,bytes);
      }
    }finally{zip.close();}
    assert.match(files.get('index.html').toString(),/data-lv-tones checked/);
    assert.doesNotMatch(files.get('level.json').toString(),/levelColors/);
    assert.deepEqual(JSON.parse(files.get('godot/course.json')).levelColors,portableColor(saved.color));
    for(const path of ['LevelColors.gd','LevelColors.gdshader'])assert.ok(files.has('godot/'+path));
    if(!godot)continue;
    const root=await mkdtemp(join(tmpdir(),'gb-tinted-course-'));
    try{
      for(const [path,bytes] of files){
        if(!path.startsWith('godot/'))continue;
        assert.match(path,/^godot\/[A-Za-z0-9_-]+\.[a-z0-9]+$/u);
        await writeFile(join(root,path.slice(6)),bytes);
      }
      const invoke=async args=>{
        const {stdout,stderr}=await promisify(execFile)(godot,['--headless','--path',root,...args],
          {windowsHide:true,timeout:21000});
        assert.doesNotMatch(stdout+stderr,/SCRIPT ERROR|Parse Error|SHADER ERROR|ERROR:/u);
        return stdout;
      };
      await invoke(['--import']);
      await writeFile(join(root,'check.gd'),`extends SceneTree
func _initialize() -> void:
    call_deferred("check_colors")

func check_colors() -> void:
    var room = load("res://${scene}.tscn").instantiate()
    root.add_child(room)
    var colors = room.get_node("LevelColors")
    assert(colors.visible and colors.layer == 1)
    assert(is_equal_approx(colors.panel.material.get_shader_parameter("strength"), 0.81))
    assert(colors.panel.mouse_filter == Control.MOUSE_FILTER_IGNORE)
    if room.has_node("HUD"):
        assert(room.get_node("HUD").layer > colors.layer)
    else:
        assert(colors.panel.get_rect().is_equal_approx(Rect2(room.position, Vector2(1200,700)*room.scale)))
        room.deck.manual = true
        room.deck.arrange()
        assert(colors.panel.get_rect().is_equal_approx(room.deck.field))
        assert(not colors.panel.get_rect().has_point(room.deck.button))
    var key := InputEventKey.new()
    key.keycode = KEY_G
    key.pressed = true
    root.push_input(key)
    assert(not colors.visible)
    print("colors-ok")
    quit()
`);
      assert.match(await invoke(['--script','check.gd','--quit-after','32']),/colors-ok/);
    }finally{await rm(root,{recursive:true,force:true,maxRetries:3});}
  }
});
