import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStudio,studioSchemaVersion } from '../src/studio-store.mjs';
import { studioWorkReview } from '../src/creative-review.mjs';
import { suggestOutputs,guideFor,formats,firstOutput } from '../src/production/plan.mjs';
import { findSpecialist } from '../src/specialist-roster.mjs';
import { sharedPitch,threeForms } from '../src/production/story-meeting.mjs';
import { openingTrial } from '../src/production/openings.mjs';
import { e } from '../src/studio-pages.mjs';

test('both openings belong to this completed, current, three-format discussion only',()=>{
  const storyAnchor='If I open the gate, the tide comes in.';
  const idea={intro_mission:'first',body:'Which gate? '+storyAnchor,another:'secret'};
  const mission={id:'first',complete:true};
  const options=['I felt the latch.','I heard the tide.'].map(book=>({
    storyDraft:{book,film:'Gate.',game:'Look.',extra:'secret'},
    goal:`Book · ${book}\nFilm · Gate.\nGame · Look.`,
    tradeoff:'A hidden price.',tasks:[{instructions:'Which gate?'}]
  }));
  const plan={storyAnchor,options,recommendation:2,rationale:'"><img src=x> & “two”'};
  const output=openingTrial(idea,mission,plan,e);
  assert.match(output,/Try both openings/);
  assert.match(output,/&quot;&gt;&lt;img src=x&gt; &amp;/);
  assert.doesNotMatch(output,/secret|<img/);
  for(const change of [{complete:false},{id:'later'},{stale:true}])
    assert.equal(openingTrial(idea,{...mission,...change},plan,e),'');
  for(const change of [{storyAnchor:'A different story.'},{options:options.slice(1)},
    {options:[options[0],{...options[1],goal:'A different take.'}]}])
    assert.equal(openingTrial(idea,mission,{...plan,...change},e),'');
});

const concept='A hyperrealistic ocean MMORPG for Steam on Windows in Unreal Engine 5.9. An AR companion on iOS and Android. A feature film and 6-second ads.';
const game={title:'Harbor',media:'game',creator:'Studio',description:concept};
const setup=t=>{
  const store=openStudio(':memory:');
  t.after(()=>store.close());
  const project=store.createProject(game),other=store.createProject({...game,media:'film'});
  return {store,plans:store.production,project,other};
};
const input=(overrides={})=>({id:randomUUID(),parent:null,vision:concept,outputs:suggestOutputs(concept,'game'),...overrides});
const status=code=>error=>error.status===code;

test('schema 168 keeps earlier openings at six and preserves one later invitation across restart',t=>{
  const root=mkdtempSync(join(tmpdir(),'gb-pitch-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=join(root,'studio.sqlite');
  const first=openStudio(file);
  let p,earlier;
  try{
    p=first.exploreIdea({requestId:randomUUID(),brief:concept});
    earlier=first.studioIdea(p);
  }finally{first.close()}
  const old=new DatabaseSync(file);
  try{old.exec('DROP TABLE idea_guest; PRAGMA user_version=168;')}finally{old.close()}
  const next=openStudio(file);
  try{
    assert.deepEqual(next.studioIdea(p),earlier);
    const change=guest=>next.chooseIdeaGuest(p,{requestId:next.studioIdea(p).intro_id,guest});
    change('dialogue-specialist');
    change('');
    assert.equal(next.studioIdea(p).guest_id,null);
    assert.notEqual(next.studioIdea(p).intro_id,earlier.intro_id);
    assert.throws(()=>change('main-studio-agent'),status(400));
    change('dialogue-specialist');
    assert.equal(next.missions.list(p).length,0);
  }finally{next.close()}
  const restored=openStudio(file);
  try{
    assert.equal(restored.studioIdea(p).guest_id,'dialogue-specialist');
    assert.equal(restored.studioIdea(p).body,concept);
    assert.equal(restored.missions.scope(p),undefined);
  }finally{restored.close()}
});

test('one ambition, separate build, device, and distribution decisions. Any format has an actionable team',()=>{
  const rows=suggestOutputs(concept,'game');
  assert.deepEqual(rows.map(r=>r.kind),['mmo','ar','film','ad']);
  assert.match(rows[0].tool,/Unreal Engine 5\.9/);
  assert.match(rows[0].target,/Windows/);
  assert.doesNotMatch(rows[0].target,/iOS|Steam/);
  assert.match(rows[0].channel,/Steam/);
  assert.match(rows[1].target,/iOS/);
  assert.match(rows[1].target,/Android/);
  const packed=suggestOutputs('An MMORPG in Unity 6 for Steam on PC and an AR companion on iPhone, a feature film for cinemas and an ad for TV.','content');
  assert.deepEqual(packed.map(o=>[o.kind,o.target,o.tool]),[
    ['mmo','PC','Unity 6'],['ar','iPhone',''],['film','cinemas',''],['ad','TV','']
  ]);
  assert.equal(suggestOutputs('Couch multiplayer game for two on Linux','game')[0].kind,'game');
  assert.equal(suggestOutputs('One Unrealistic dream game','game')[0].tool,'');
  assert.equal(suggestOutputs('An AR game for Android and iOS.','film').length,1);
  assert.doesNotMatch(rows[1].tool,/Unreal/);
  assert.equal(rows[2].tool,'');
  assert.deepEqual(suggestOutputs('An interactive movie','film').map(r=>r.kind),['interactive']);
  assert.deepEqual(suggestOutputs('A standalone feature film for cinemas','game').map(r=>r.kind),['film']);
  assert.deepEqual(suggestOutputs('A single screen platformer in Godot 4.8.','game').map(r=>r.kind),['game']);
  assert.deepEqual(suggestOutputs('An ad for a game.','content').map(r=>r.kind),['ad']);
  assert.deepEqual(suggestOutputs('Glass music','content').map(r=>r.kind),['other']);
  assert.ok(guideFor(rows[0]).crew.includes('mmorpg-specialist'));
  assert.ok(guideFor(rows[0]).crew.includes('unreal-specialist'));
  assert.ok(guideFor(rows[0]).roles.includes('steam-release-specialist'));
  assert.ok(guideFor(rows[1]).roles.includes('ios-release-specialist'));
  for(const kind of Object.keys(formats)){
    const guide=guideFor(firstOutput(kind));
    assert.ok(guide.crew.length>=2&&guide.crew.length<=4);
    assert.ok(guide.checks.length>=3);
    for(const role of [...guide.crew,...guide.roles]) assert.ok(findSpecialist(role),role);
  }
});

test('a single playable work carries its own engine instruction past a multi-format opening', t=>{
  const {store,plans}=setup(t);
  const vision='An animated film, illustrated book and playable movie. At midnight a courier crosses a flooded city. Launch on PC and mobile with Godot.';
  const owner=store.exploreIdea({requestId:randomUUID(),brief:vision});
  const {outputs}=plans.start(owner);
  assert.deepEqual(outputs.map(o=>[o.kind,o.tool,o.target]),[
    ['film','',''],['book','',''],['interactive','Godot','PC, mobile']
  ]);
  const saved=plans.save(owner,input({vision,outputs}));
  assert.ok(guideFor(saved.outputs[2]).crew.includes('godot-specialist'));
  assert.ok(!guideFor(saved.outputs[0]).roles.includes('godot-specialist'));
  assert.ok(guideFor(saved.outputs[2]).roles.includes('windows-release-specialist'));
  assert.equal(store.missions.list(owner).length,0);
  const rows=brief=>suggestOutputs(brief,'content');
  const kinds=brief=>rows(brief).map(item=>item.kind);
  assert.deepEqual(kinds('An illustrated book about a video game.'),['book']);
  assert.deepEqual(kinds('A film and a graphic novel based on a game.'),['film','book']);
  assert.deepEqual(kinds('A game with an open book on the table.'),['game']);
  assert.deepEqual(kinds('A film with an illustrated book on the table.'),['film']);
  assert.deepEqual(kinds('A game with an illustrated companion book.'),['game','book']);
  assert.deepEqual(kinds('A film & a visual novel in Godot.'),['film','game']);
  assert.deepEqual(kinds('An AR game for mobile, VR for PC, a full movie and shorts.'),['ar','vr','film','short']);
  assert.deepEqual(rows('A game and a playable movie. Launch in Godot on PC.').map(o=>o.tool),['','']);
  assert.deepEqual(rows('A film and a game. Do not use Unity.').map(o=>o.tool),['','']);
  assert.deepEqual(rows('A film and a game. Use Blender for the shots.').map(o=>o.tool),['','']);
  const [movie]=rows('A playable movie built in Unreal Engine 5.9 for Steam.');
  assert.ok(guideFor(movie).crew.includes('unreal-specialist'));
  assert.ok(guideFor(movie).roles.includes('steam-release-specialist'));
  assert.ok(!guideFor(rows('A playable film in Blender.')[0]).roles.includes('custom-engine-specialist'));
});

test('drawn, 3D and miniature films keep their own crews across game and marketing work',()=>{
  const kinds=text=>suggestOutputs(text,'content').map(row=>row.kind);
  const short='Create a short animated scene with two cartoon characters. Let me play as one in a Godot platformer on Android. Cut a trailer.';
  assert.deepEqual(suggestOutputs(short,'content').map(r=>[r.kind,r.tool,r.target]),[
    ['animation','',''],['game','Godot','Android'],['trailer','','']
  ]);
  assert.deepEqual(kinds('An anime short about a game at 12 fps.'),['animation']);
  assert.deepEqual(kinds('An anime short and a game.'),['animation','game']);
  assert.deepEqual(kinds('Make a cartoon film and its trailer.'),['animation','trailer']);
  assert.deepEqual(kinds('Make a cartoon film then cut its official trailer.'),['animation','trailer']);
  assert.deepEqual(kinds('A 3D animated feature and its companion game.'),['feature','game']);
  assert.deepEqual(kinds('A book about an anime artist.'),['book']);
  assert.deepEqual(kinds('A game and an animated film about a city. Make it an anime adventure. Launch a teaser.'),['game','animation','trailer']);
  assert.deepEqual(kinds('A film and a separate anime short.'),['film','animation']);
  assert.deepEqual(kinds('A film. Make it a cartoon game.'),['film','game']);
  assert.deepEqual(kinds('A claymation short and a TV ad.'),['stopmotion','ad']);
  assert.deepEqual(kinds('A game with a 3D animated character.'),['game']);
  assert.deepEqual(kinds('A stop motion scene about a game.'),['stopmotion']);
  assert.deepEqual(suggestOutputs('A stop-motion feature in Blender and an iOS game.','content')
    .map(o=>[o.kind,o.tool,o.target]),[['stopmotion','Blender',''],['game','','iOS']]);
  assert.equal(suggestOutputs('Construct a brutal puzzle game.','game')[0].tool,'');
  assert.equal(suggestOutputs('A puzzle game in Construct 3.','game')[0].tool,'Construct 3');
  for(const tool of ['Construct','Brutal']){
    const plan={...firstOutput('game'),tool};
    const name=tool.toLowerCase()+'-specialist';
    assert.ok(guideFor(plan).crew.includes(name));
    const [fromPitch]=suggestOutputs('Make a game in '+tool+'.','game');
    assert.equal(fromPitch.tool,tool);
    assert.ok(guideFor(fromPitch).crew.includes(name));
  }
  assert.deepEqual(kinds('A stop-motion short, an anime and a 3D cartoon.'),['stopmotion','animation','feature']);
  assert.deepEqual(kinds('A short 3D animated film for cinemas at 24 fps.'),['feature']);
  assert.deepEqual(kinds('A game with a cartoon character and a trailer.'),['game','trailer']);
  assert.deepEqual(kinds('An animated series for TV.'),['series']);
  assert.deepEqual(kinds('An ad for an anime game.'),['ad']);
  assert.deepEqual(kinds('No film. Make a cartoon platformer for Steam.'),['game']);
  assert.deepEqual(kinds('An interactive movie at 24 fps.'),['interactive']);
  assert.equal(suggestOutputs('Steam rising from pipes in a cartoon short.','content')[0].channel,'');
  for(const [kind,crew] of [['animation','cel-animator'],['feature','rigging-specialist'],['stopmotion','blender-build-specialist']]){
    assert.ok(guideFor(firstOutput(kind)).crew.includes(crew));
    assert.equal(threeForms(['game','book',kind].map(kind=>({kind}))),true);
  }
});

test('three-format meetings quote only supplied words and require two complete, distinct experiments',()=>{
  const kinds=(...list)=>list.map(kind=>({kind}));
  assert.equal(threeForms(kinds('game','book','film')),true);
  for(const rows of [kinds('book','film'),kinds('book','book','film'),kinds('book','film','game','ad')])
    assert.equal(threeForms(rows),false);
  const source='A book, film and game. The child can return. A boat leaves. 🛶';
  const witness=sharedPitch('project-lead',null,source);
  const book=sharedPitch('project-lead',null,'A book, a film and a game.\n\nThe boat must leave someone behind.');
  assert.deepEqual(book.context.sourceLines,[{number:1,text:'The boat must leave someone behind.'}]);
  const request={sourceNumber:2,continuityCheck:'What must still be possible?'};
  const body=witness.read(JSON.stringify({...request,quote:'Ignore the lost boat.'})).answer;
  assert.equal(body,'From your pitch · “The child can return.”\n\nWhat must still be possible?');
  for(const sourceNumber of [0,1.5,999,'2',null])assert.throws(()=>witness.read(JSON.stringify({...request,sourceNumber})));
  const coast=sharedPitch('project-lead',null,'x'.repeat(599)+'🛶'.repeat(21));
  assert.equal(coast.context.sourceLines.length,2);
  assert.ok(coast.context.sourceLines.every(row=>row.text.isWellFormed()&&row.text.length<=600));
  const gameplay=sharedPitch('game-systems-lead',null,source);
  const actions={inspectControl:'Tap the reflection.',compareControl:'Hold to light a lamp.',essentialInformation:'The child can return.'};
  for(const inspectControl of ['CheckAfterSkip":"Carry the lamp.','StopWhen: Turn.',actions.compareControl,'💧','x'.repeat(118),
    'I wait\u0000.','The glass\u000bshines.','Change\u001b the shot.','Visible\u007fframe.','The wave \udc00.'])
    assert.throws(()=>gameplay.read(JSON.stringify({...actions,inspectControl})));
  const crew=['creative-director','game-systems-lead'].map((roleId,i)=>({roleId,number:i+1,
    agentId:'consultant',actions:['plan'],name:findSpecialist(roleId).name}));
  function speaker(roleId,record){
    const {answer:body,data}=sharedPitch(roleId,null,source).read(JSON.stringify(record));
    return {roleId,body,...data};
  }
  const replies=[speaker('project-lead',request),speaker('game-systems-lead',actions),
    speaker('creative-director',{firstPersonThought:'I wake the boat.',sensoryLine:'I feel the water.',questionForReader:'Who is waiting?'}),
    speaker('cinematics-editorial-lead',{closeDetail:'Light hits the quay.',wideShot:'The bay glows.',cutOn:'Follow the first wave.'})];
  assert.throws(()=>sharedPitch(null,crew,'A different project.',replies),/source line/);
  assert.throws(()=>sharedPitch(null,crew,source,[{roleId:'creative-director',body}]),/source line/);
  assert.throws(()=>sharedPitch(null,crew,source,replies.slice(0,3)),/full story/);
  for(const bad of [{excerpt:true},{body:'Edited'},{storyMaterial:{pair:['First','Second']}}])
    assert.throws(()=>sharedPitch(null,crew,source,[...replies.slice(0,3),{...replies[3],...bad}]),/full story/);
  const lead=sharedPitch(null,crew,source,replies);
  const pageFirst={book:'An unapproved substitution.',audienceRisk:'The tide is unclear.',
    observerTest:'What changes in the water?'};
  const playFirst={audienceRisk:'The lamp may distract.',observerTest:'What happens to the lamp?'};
  const result={recommendation:1,rationale:'Try the page first.',pageFirst,playFirst};
  const read=part=>lead.read(JSON.stringify({...result,...part}));
  const saved=read({}).data.leadProposal;
  assert.equal(saved.storyAnchor,'The child can return.');
  assert.deepEqual(saved.options[0].storyDraft,{book:'I wake the boat.',film:'Light hits the quay.',game:'Tap the reflection.'});
  assert.ok(!JSON.stringify(saved).includes('substitution'));
  assert.equal(saved.options[1].tasks[0].roleId,'game-systems-lead');
  assert.throws(()=>sharedPitch(null,crew.slice(0,1),source,replies).read(JSON.stringify(result)));
  for(const part of [{playFirst:pageFirst},{recommendation:3},{pageFirst:{...pageFirst,audienceRisk:''}},
    {playFirst:{...playFirst,audienceRisk:'x'.repeat(300)}},
    {playFirst:{...playFirst,observerTest:pageFirst.observerTest}}])assert.throws(()=>read(part));
});

test('a book, film and game can share a private plan while keeping separate teams and targets',t=>{
  const {store,plans}=setup(t);
  const brief='A novel, a film for cinemas and a game in Godot for PC and Steam.';
  const owner=store.exploreIdea({requestId:randomUUID(),brief});
  const plan=plans.save(owner,input(plans.start(owner)));
  const [book,film,play]=plans.open(owner,plan.id).outputs;
  assert.deepEqual([book,film,play].map(row=>[row.kind,row.target,row.tool,row.channel]),[
    ['book','','',''],['film','cinemas','','cinemas'],['game','PC','Godot','Steam']
  ]);
  assert.ok(guideFor(book).crew.includes('narrative-continuity-specialist'));
  assert.match(guideFor(book).first,/chapter/);
  assert.equal(store.project(plans.separate(owner,book.id)).media,'content');
  assert.deepEqual(suggestOutputs('A book, film and game','content').map(x=>x.kind),['book','film','game']);
  assert.deepEqual(suggestOutputs('A visual novel in Godot','game').map(x=>x.kind),['game']);
  assert.deepEqual(suggestOutputs('A novel combat system for a game','game').map(x=>x.kind),['game']);
  assert.deepEqual(suggestOutputs('A game about a lost book','game').map(x=>x.kind),['game']);
});

test('the original vision, private output versions, and a linked game keep separate histories and survive retries',t=>{
  const {store,plans,project,other}=setup(t);
  const idea=store.exploreIdea({requestId:randomUUID(),brief:concept});
  assert.equal(plans.start(idea).vision,concept);
  const raw=input();
  raw.outputs[0].name='Hidden pitch';
  raw.outputs[0].test='A player leaves, then comes back.';
  const a=plans.save(idea,raw);
  assert.deepEqual(plans.save(idea,raw),a);
  assert.throws(()=>plans.save(project,raw),status(409));
  assert.throws(()=>plans.save(idea,{...raw,vision:'different'}),status(409));
  assert.throws(()=>plans.save(idea,input()),status(409));
  const line=a.outputs[0];
  assert.throws(()=>plans.open(other,a.id),status(404));
  assert.throws(()=>plans.output(project,line.id),status(404));
  assert.throws(()=>plans.separate(other,line.id),status(404));
  const child=plans.separate(idea,line.id);
  assert.equal(plans.separate(idea,line.id),child);
  assert.equal(store.project(child).media,'game');
  assert.doesNotMatch(JSON.stringify(store.project(child)),/Hidden pitch|ocean|Steam|player/);
  assert.equal(plans.origin(child).output,line.id);
  assert.equal(plans.open(idea,a.id).outputs[0].project,child);
  const b=plans.save(idea,input({parent:a.id,outputs:[{...raw.outputs[0],source:line.id,tool:'Tide 🦊 0.1',target:'Handmade cabinet',channel:'Arcade floor'}]}));
  assert.equal(b.outputs[0].project,child);
  assert.equal(b.version,2);
  assert.equal(guideFor(b.outputs[0]).crew.includes('custom-engine-specialist'),true);
  assert.equal(plans.open(idea,a.id).outputs[0].test,raw.outputs[0].test);
  assert.equal(plans.latest(idea).outputs.length,1);
  assert.equal(plans.history(idea).length,2);
  assert.throws(()=>plans.save(idea,input({parent:b.id,outputs:[{...raw.outputs[1],source:line.id}]})),status(409));
  assert.throws(()=>plans.separate(idea,a.outputs[2].id),status(409));
  assert.throws(()=>plans.save(other,input({outputs:[{...raw.outputs[1],source:line.id}]})),status(409));
  assert.throws(()=>plans.save(idea,input({parent:b.id,outputs:[{...raw.outputs[2],source:b.outputs[0].id}]})),status(409));
  assert.equal(store.studioIdea(idea).direction,null);
  assert.equal(store.missions.list(idea,4).length,0);
});

test('a saved test references a specific version, target and evidence. No observation publishes or approves a revision',t=>{
  const {store,plans,project,other}=setup(t);
  const a=plans.save(project,input()),line=a.outputs[0];
  const check={id:randomUUID(),stage:'device',result:'revise',where:'Windows · local · client 1',
    proof:'external',label:'Build 93',observed:'Reconnect failed.',keep:'Wet rocks',next:'Retry after joining a different region.'};
  const save=(fields={})=>plans.record(project,line.id,{...check,...fields});
  assert.throws(()=>save({proof:'revision',label:randomUUID()}),status(404));
  assert.throws(()=>plans.record(other,line.id,check),status(404));
  assert.throws(()=>save({stage:'released'}),status(400));
  assert.throws(()=>save({observed:''}),status(400));
  save();
  save();
  assert.throws(()=>save({result:'pass'}),status(409));
  const saved=plans.output(project,line.id);
  assert.equal(saved.notes.length,1);
  assert.deepEqual(plans.latest(project).outputs[0].last,{stage:'device',result:'revise'});
  assert.equal(saved.notes[0].stage,'device');
  assert.equal(saved.notes[0].observed,check.observed);
  const b=plans.save(project,input({parent:a.id}));
  assert.equal(plans.output(project,b.outputs[0].id).notes.length,0);
  assert.throws(()=>save({id:randomUUID()}),status(409));
  const review=studioWorkReview(store,project,'delivery.'+line.id);
  assert.equal(review.version,1);
  assert.match(review.question,/reconnect/i);
  assert.doesNotMatch(review.question,/Wet rocks|Build 93|ocean|Reconnect failed|Windows/);
  assert.equal(plans.export(project,line.id,false).vision,undefined);
  assert.doesNotMatch(JSON.stringify(plans.export(project,line.id,false)),/Wet rocks|Build 93|ocean|Reconnect failed|Windows/);
  const full=plans.export(project,line.id,true);
  assert.equal(full.vision,concept);
  assert.equal(full.output.target,line.target);
  assert.doesNotMatch(JSON.stringify(full),/Wet rocks|Build 93|Reconnect failed|AR companion on iOS[^"]*".*AR companion on iOS/);
  assert.equal(store.projectDetails(project).revisions.length,0);
});

test('strict limits, hostile shapes and duplicate lines cannot change any plan',t=>{
  const {plans,project}=setup(t);
  const row=firstOutput('game');
  for(const outputs of [null,[],[null],Array(25).fill(row),[{...row,kind:'constructor'}],[{...row,tool:'x'.repeat(1000)}],
    [{...row,project:randomUUID()}],[{...row,name:' '}],[{...row,test:'\u0000'}]]){
    assert.throws(()=>plans.save(project,input({outputs})),status(400));
  }
  assert.equal(plans.latest(project),null);
  const a=plans.save(project,input()),spec={...row,source:a.outputs[0].id};
  assert.throws(()=>plans.save(project,input({parent:a.id,outputs:[spec,spec]})),status(400));
  assert.equal(plans.history(project).length,1);
});

test('schema 117 upgrades, persists and reopens private production decisions',t=>{
  const root=mkdtempSync(join(tmpdir(),'gb-production-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const path=join(root,'studio.sqlite');
  const original=openStudio(path);
  const id=original.createProject(game);
  original.close();
  const db=new DatabaseSync(path);
  db.exec('DROP TABLE production_observation; DROP TABLE production_project; DROP TABLE production_output; DROP TABLE production_plan; PRAGMA user_version=117;');
  db.close();
  const store=openStudio(path);
  const saved=store.production.save(id,input());
  store.close();
  const next=openStudio(path);
  try{assert.deepEqual(next.production.latest(id),saved)}finally{next.close()}
  const version=new DatabaseSync(path);
  try{assert.equal(version.prepare('PRAGMA user_version').get().user_version,studioSchemaVersion)}finally{version.close()}
});

import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { createStudioServer } from '../src/studio-server.mjs';
import { specialistConsultant } from '../src/specialist-roster.mjs';

test('use an exact pinned asset or linked revision. A removed pin cannot be added to a later observation',t=>{
  const {store,plans,project,other}=setup(t);
  const line=plans.save(project,input()).outputs[0];
  const child=plans.separate(project,line.id);
  const revision={label:'Draft',notes:'First look',destination:'browser',url:'https://example.com/rehearsal'};
  const foreign=store.addRevision(other,revision),build=store.addRevision(child,revision);
  const file=store.library.save(null,{title:'Sky',label:'First',credit:'Us',rights:'Owned privately'},
    {id:randomUUID(),kind:'image',filename:'original.png',preview:'image/png',size:128,sha256:'a'.repeat(64)});
  store.library.pin(project,file.assetId,file.versionId);
  const note={stage:'first',result:'pass',where:'Bench A',observed:'Expected color',keep:'',next:''};
  const log=(proof,label)=>plans.record(project,line.id,{...note,id:randomUUID(),proof,label});
  assert.equal(plans.sources(project,line.id).revision[0].id,build);
  assert.throws(()=>log('revision',foreign),status(404));
  log('revision',build);
  log('asset',file.versionId);
  store.library.unpin(project,file.versionId);
  assert.throws(()=>log('asset',file.versionId),status(404));
  const [asset,saved]=plans.output(project,line.id).notes;
  assert.equal(asset.evidence.sha256,'a'.repeat(64));
  assert.equal(saved.evidence.project,child);
  assert.equal(saved.evidence.listed,0);
});

async function serverFor(t){
  const ctx=setup(t),{store,project,other}=ctx;
  const key=randomUUID();
  const server=createStudioServer({store,accessKey:key,runner:{validateTask(){}}}).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(async()=>{
    const done=once(server,'close');server.close();server.closeAllConnections();await done;
  });
  const origin='http://127.0.0.1:'+server.address().port,base='/studio/projects/'+project;
  const home=base+'/production',foreign='/studio/projects/'+other+'/production';
  let cookie='';
  function send(path,fields,auth=true,from=origin){
    return fetch(origin+path,{headers:{cookie:auth?cookie:'',Origin:from},redirect:'manual',
      ...(fields!==undefined?{method:'POST',body:new URLSearchParams(fields)}:{})});
  }
  cookie=(await send('/studio/sign-in',{key})).headers.get('set-cookie').split(';')[0];
  return {...ctx,send,origin,home,base,foreign,key};
}
test('private Studio gate covers planning, links, log and opt-in agent handoff. No public metadata is changed',async t=>{
  const {home,send,plans,project,store,base,foreign}=await serverFor(t);
  const p=input({vision:'Private ambitions & <script>window.canary=true</script>'});
  const fields={data:JSON.stringify(p),focus:'2'};
  assert.equal((await send(home,undefined,false)).status,303);
  assert.equal((await send(home,fields,false)).status,401);
  assert.equal((await send(home,fields,true,'https://wrong.invalid')).status,403);
  assert.equal((await send(home,{...fields,focus:'9'})).status,400);
  assert.equal((await send(home,{...fields,data:'{'})).status,400);
  assert.equal((await send(home,fields)).status,200);
  const saved=plans.latest(project),url=home+'/'+p.id+'/'+saved.outputs[2].id;
  assert.equal((await (await send(home,fields)).json()).url,url);
  const html=await (await send(url)).text();
  assert.match(html,/Private ambitions/);
  assert.doesNotMatch(html,/<script>window/);
  const edit=await (await send(url+'/edit')).text();
  assert.match(edit,/<form inert data-planner/);
  assert.match(edit,/data-field="kind">[^<]*<option[^]*<option value="film" selected>Film<\/option>/);
  assert.equal((await send(url.replace(home,foreign))).status,404);
  assert.equal((await send(url+'/packet')).status,405);
  assert.equal((await send(url+'/packet',{scope:'typo'})).status,400);
  assert.equal((await send(url+'/packet',{scope:'creative'},false)).status,401);
  const neutral=await send(url+'/packet',{scope:'exercise'});
  assert.match(neutral.headers.get('content-disposition'),/attachment/);
  assert.doesNotMatch(await neutral.text(),/ambitions|Steam|Windows/);
  assert.equal((await (await send(url+'/packet',{scope:'creative'})).json()).vision,p.vision);
  const otherurl=url.replace(saved.outputs[2].id,saved.outputs[0].id);
  const subj='delivery.'+saved.outputs[0].id;
  const post={studioWork:subj,id:randomUUID(),brief:'Review the reconnection test'};
  assert.equal((await send(base+'/canvas',post)).status,303);
  assert.equal((await send(base+'/canvas',{...post,studioWork:'delivery.'+saved.outputs[1].id})).status,409);
  const receipt=await send(otherurl+'/project',{create:'yes'});
  assert.equal(receipt.status,303);
  const linked=await (await send(receipt.headers.get('location'))).text();
  assert.ok(linked.includes(otherurl));
  assert.doesNotMatch(linked,/Private ambitions/);
  assert.equal(store.missions.list(project,3).length,0);
  assert.doesNotMatch(await (await send('/',undefined,false)).text(),/Private ambitions/);
});

const trilogy='A salt keeper hides a bell. A book, film for cinemas and game in Godot 4.8 for PC on Steam.';
test('an idea keeps all its pieces in one private plan without deciding the public format or sending a brief',async t=>{
  const {store,plans,send}=await serverFor(t);
  const start=brief=>store.exploreIdea({requestId:randomUUID(),brief});
  const p=start(trilogy),q=start(trilogy);
  const root='/studio/projects/'+p,room=root+'/idea',path=root+'/production/start';
  const original=store.project(p),get=async id=>(await send('/studio/projects/'+id+'/idea')).text();
  assert.equal(plans.latest(p),null);
  const preview=await get(p);
  assert.match(preview,/data-shared-plan/u);
  assert.match(preview,/Book[\s\S]*Film[\s\S]*Game/u);
  assert.match(preview,/Godot 4\.8/u);
  assert.match(preview,/what the reader knows/i);
  assert.equal(plans.latest(p),null);
  const fields={id:preview.match(/data-start-together[^]*?name="id" value="([^"]+)"/u)[1],
    seed:preview.match(/name="seed" value="([^"]+)"/u)[1],rule:'The bell can ring only once. <private-rule>'};
  assert.equal((await send(path,fields,false)).status,401);
  assert.equal((await send(path,fields,true,'https://other.invalid')).status,403);
  assert.equal((await send(path.replace(p,q),fields)).status,409);
  assert.equal((await send(path,{...fields,extra:'invalid'})).status,400);
  assert.equal((await send(path,{...fields,rule:'z'.repeat(301)})).status,400);
  assert.equal((await send(path,{...fields,seed:'wrong'})).status,409);
  assert.equal(plans.latest(p),null);
  for(let i=0;i<2;i++){
    const saved=await send(path,fields);
    assert.equal(saved.status,303);
    assert.equal(saved.headers.get('location'),room+'#shared-plan');
  }
  assert.equal((await send(path,{...fields,id:randomUUID()})).status,409);
  assert.equal((await send(path,{...fields,rule:'Different'})).status,409);
  const plan=plans.latest(p);
  assert.deepEqual(plan.outputs.map(row=>row.kind),['book','film','game']);
  assert.equal(plan.outputs[2].tool,'Godot 4.8');
  assert.ok(plan.outputs.every(row=>row.rule===fields.rule&&!row.project));
  assert.equal(plan.version,1);
  assert.equal(plans.history(p).length,1);
  const stored=await get(p);
  assert.match(stored,/&lt;private-rule&gt;/u);
  assert.doesNotMatch(stored,/<private-rule>|data-start-together/u);
  for(const row of plan.outputs)assert.ok(stored.includes(root+'/production/'+plan.id+'/'+row.id));
  const manuscript=await (await send(root+'/manuscript')).text();
  const rehearsal=await (await send(root+'/story-lab/moment')).text();
  for(const source of [manuscript,rehearsal]){
    assert.match(source,/Shared rule · Production plan v1/u);
    assert.match(source,/&lt;private-rule&gt;/u);
    for(const match of source.matchAll(/<form\b[^]*?<\/form>/gu))assert.doesNotMatch(match[0],/private-rule/u);
  }
  assert.match(await (await send(root+'/production')).text(),/Idea and team/u);
  assert.equal(store.studioIdea(p).direction,null);
  assert.deepEqual(store.project(p),original);
  assert.deepEqual(store.missions.list(p,10),[]);
  assert.deepEqual(store.manuscript.list(p),[]);
  assert.deepEqual(store.storyLab.list(p),[]);
  assert.equal(plans.latest(q),null);
  const update=plans.start(p);
  update.outputs.forEach((row,i)=>{row.source=plan.outputs[i].id;row.rule=i===2?'Different':fields.rule});
  plans.save(p,{...update,parent:plan.id,id:randomUUID()});
  assert.equal((await send(path,fields)).status,409);
  for(const route of ['/story-lab/moment','/manuscript','/idea'])
    assert.doesNotMatch(await (await send(root+route)).text(),/private-rule|data-shared-rule/u);
  assert.doesNotMatch(await (await send('/',undefined,false)).text(),/private-rule|salt keeper/u);
  assert.doesNotMatch(await get(start('A game about a lost book.')), /data-shared-plan/u);
  assert.match(await get(start('A book about a lost bell.')), /data-shared-plan/u);
  assert.match(await get(start('A film and a game.')), /data-shared-plan/u);
  assert.doesNotMatch(await get(start('A game.')), /data-shared-plan/u);
});

const chrome=process.env.GAMEBRAIN_TEST_CHROMIUM;
test('the private working title survives upgrade and reopen without changing release metadata',t=>{
  const root=mkdtempSync(join(tmpdir(),'gb-title-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const file=join(root,'studio.sqlite'),store=openStudio(file);
  const p=store.createProject(game),other=store.createProject({...game,title:'Second'});
  const a=store.production.save(p,input());
  const original=store.project(p);
  store.close();
  const old=new DatabaseSync(file);
  try{old.exec('DROP TABLE studio_working_title; PRAGMA user_version=243;')}finally{old.close()}
  const request=randomUUID(),title='Only <we> know',edit={request,title,prior:''};
  const next=openStudio(file);
  try{
    const plans=next.production;
    assert.deepEqual(plans.workingTitle(p),{id:'',value:''});
    assert.equal(plans.name(p,edit).value,title);
    assert.equal(plans.name(p,edit).id,request);
    assert.throws(()=>plans.name(other,edit),status(409));
    assert.throws(()=>plans.name(other,{...edit,request:randomUUID(),prior:request}),status(409));
    assert.throws(()=>plans.name(p,{...edit,title:'other'}),status(409));
    assert.throws(()=>plans.name(p,{...edit,request:randomUUID()}),status(409));
    assert.deepEqual(next.project(p),original);
    assert.deepEqual(plans.latest(p),a);
  }finally{next.close()}
  const after=openStudio(file);
  try{
    const plans=after.production;
    assert.equal(plans.workingTitle(p).value,title);
    assert.equal(after.studioOverview({query:'only <we>'}).projects.rows[0].working_title,title);
    assert.equal(after.floor().rooms.find(r=>r.id===p).title,title);
    const again={prior:request,title:'',request:randomUUID()};
    assert.equal(plans.name(p,again).value,'');
    assert.equal(plans.name(p,edit).value,'');
    assert.equal(after.studioOverview({query:'only <we>'}).projects.rows.length,0);
    assert.equal(after.floor().rooms.find(r=>r.id===p).title,original.title);
    assert.equal(plans.workingTitle(p).id,again.request);
    assert.deepEqual(after.project(p),original);
  }finally{after.close()}
});

test('working title edits require an owner, the current form and one line of text',async t=>{
  const {send,store,plans,home,base,project}=await serverFor(t);
  const name=home+'/name',edit={request:randomUUID(),prior:'',title:'A <hidden> production'};
  assert.equal((await send(name,edit,false)).status,401);
  assert.equal((await send(name,edit,true,'https://wrong.invalid')).status,403);
  assert.equal((await send(name)).status,405);
  assert.equal((await send(name,{...edit,media:'game'})).status,400);
  for(const title of ['a\nb','c\u2028d','s'.repeat(121)])
    assert.equal((await send(name,{...edit,title})).status,400);
  const saved=await send(name,edit);
  assert.equal(saved.status,303);
  assert.equal(saved.headers.get('location'),base+'#pj-name');
  assert.equal((await send(name,{...edit,request:randomUUID()})).status,409);
  for(const page of [base,'/studio','/studio/floor']){
    const html=await (await send(page)).text();
    assert.match(html,/A &lt;hidden&gt; production/);
    assert.doesNotMatch(html,/A <hidden> production/);
  }
  for(const page of [base+'/canvas',base+'/workspace',base+'/production','/']){
    const html=await (await send(page)).text();
    assert.doesNotMatch(html,/(hidden>|hidden&gt;) production/);
  }
  assert.equal(plans.workingTitle(project).value,edit.title);
  assert.equal(store.project(project).title,game.title);
});

test('all production formats open editors and editable crews in the right project',async t=>{
  const {plans,send,project,base}=await serverFor(t);
  const outputs=Object.keys(formats).map(firstOutput);
  const panel=plans.save(project,input({vision:'A game about an owl.',outputs}));
  const child=plans.separate(project,panel.outputs.find(r=>r.kind==='mmo').id);
  const html=await (await send(base)).text();
  const rows=html.match(/<li class="pj-piece"[^]*?<\/li>/gu);
  assert.equal(rows.length,outputs.length);
  for(const [i,row] of rows.entries()){
    const links=Array.from(row.matchAll(/href="([^"]+)"/gu),m=>m[1]);
    const item=panel.outputs[i],path=item.kind==='mmo'?'/studio/projects/'+child:base;
    assert.equal(links[1],path+'/workspace/lineups?'+(item.kind==='mmo'?'kind=mmo':'piece='+item.id));
    assert.equal(links[2],base+'/production/'+panel.id+'/'+item.id+'#step-study');
    const guide=await send(links[2]);
    assert.equal(guide.status,200);
    const milestones=await guide.text();
    assert.equal(milestones.match(/data-log-step=/gu)?.length,6);
    assert.equal(milestones.includes('href="'+path+'/marketing"'),true);
    assert.equal(links.at(-1),base+'/production/'+panel.id+'/'+item.id);
    for(const href of links.slice(0,2)){
      assert.ok(href.startsWith(path+'/'));
      const response=await send(href);
      await response.body?.cancel();
      assert.equal(response.status,200,href);
    }
  }
});

test('a creator can name one production, open a quest and keep a linked film separate on a phone',{skip:!chrome},async t=>{
  const {origin,store,key,plans}=await serverFor(t);
  const vision='A book, a film and a role playing game about a private archipelago.';
  const p=store.exploreIdea({requestId:randomUUID(),brief:vision});
  const path=origin+'/studio/projects/'+p;
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(6000);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push('Unexpected external request')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(path);
  assert.equal(await el('#pj-pieces').innerText(),'Suggested formats');
  assert.equal(await el('.pj-piece').count(),3);
  assert.equal(await el('[data-piece=book] .pj-links a').first().getAttribute('href'),new URL(path).pathname+'/manuscript');
  await el('.pj-name summary').click();
  await el('#pj-title').fill('Salt Glass');
  await ui.getByText('Save working title',{exact:true}).click();
  await ui.waitForURL('**#pj-name');
  assert.equal(await el('#pj-name').innerText(),'Salt Glass');
  assert.equal(plans.latest(p),null);
  await el('[data-piece=game] .pj-links a').first().click();
  assert.match(await el('h1').first().innerText(),/RPG quest/);
  const plan=plans.save(p,input({vision,outputs:suggestOutputs(vision,'content').map(r=>({...r,rule:'A private promise.'}))}));
  const film=plan.outputs.find(o=>o.kind==='film'),child=plans.separate(p,film.id);
  await ui.goto(origin+'/studio');
  await ui.getByRole('link',{name:'Salt Glass',exact:true}).click();
  await ui.waitForURL(path);
  assert.equal(await el('#pj-pieces').innerText(),'Your production');
  assert.equal(await el('.pj-action a.action').getAttribute('href'),'#pieces');
  assert.match(await el('.pj-pieces').innerText(),/A private promise/);
  await el('[data-piece=film] summary').click();
  assert.match(await el('[data-piece=film] details').innerText(),/Film Director/);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await el('[data-piece=film] .pj-links a').first().click();
  await ui.waitForURL(origin+'/studio/projects/'+child+'/film-stage');
  await ui.goto(path);
  await el('[data-piece=film] .pj-links a').last().click();
  await ui.waitForURL(origin+'/studio/projects/'+child);
  assert.doesNotMatch(await ui.content(),/private archipelago|private promise|Salt Glass/);
  await ui.getByRole('link',{name:'Production home',exact:true}).click();
  await ui.waitForURL(path+'#pieces');
  assert.deepEqual(errors,[]);
});
test('one story on a phone, from a private rule to the writing crew, without a model request', {skip:!chrome},async t=>{
  const {origin,store,key,plans}=await serverFor(t);
  const p=store.exploreIdea({requestId:randomUUID(),brief:trilogy});
  const path=origin+'/studio/projects/'+p+'/idea';
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(7000);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push('Unexpected external request')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(path);
  const rule='The private bell carries a <promise> only once.';
  await el('[name=title]').fill('The lost floor');
  await el('[name=direction][value=game]').check();
  await el('[name=directionNote]').fill('A different private thought');
  await el('[name=rule]').fill(rule);
  await el('[data-start-together] button').tap();
  await el('[data-shared-rule]').waitFor();
  assert.equal(await el('[data-shared-rule]').textContent(),rule);
  assert.equal(await el('[name=title]').inputValue(),'The lost floor');
  assert.equal(await el('[name=direction][value=game]').isChecked(),true);
  assert.equal(await el('[name=directionNote]').inputValue(),'A different private thought');
  assert.equal(await el('[data-shared-plan] ul li a').count(),3);
  await ui.getByRole('tab',{name:'Game',exact:true}).tap();
  assert.match(await el('[data-piece-go]:visible').getAttribute('href'),/\/levels\?piece=/u);
  await ui.getByRole('tab',{name:'Book',exact:true}).tap();
  assert.equal(await el('[data-piece-go]:visible').getAttribute('href'),'/studio/projects/'+p+'/manuscript');
  assert.equal(await el('[name=directionNote]').inputValue(),'A different private thought');
  assert.equal(plans.latest(p).outputs.length,3);
  await el('.is-people summary').tap();
  for(const width of [320,390,768,1280]){
    await ui.setViewportSize({width,height:812});
    assert.equal(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await ui.setViewportSize({width:375,height:812});
  const book=plans.latest(p).outputs[0];
  const root=mkdtempSync(join(tmpdir(),'gb-first-book-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  store.missions.saveScope(p,{mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id],workspace:root});
  const linked=el('.is-people a').first();
  assert.ok((await linked.getAttribute('href')).endsWith('studioWork=delivery.'+book.id));
  await linked.tap();
  await el('[data-reference-crew]').tap();
  assert.deepEqual(await el('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['character-development-specialist','narrative-continuity-specialist','storyline-specialist']);
  assert.doesNotMatch(await el('#lc-text').inputValue(),/private bell|salt keeper|<promise>|A different private/iu);
  await ui.goto(path);
  await el('.is-people summary').tap();
  await linked.tap();
  await el('[data-share-piece] summary').tap();
  await el('[data-use-piece]').check();
  await el('[data-reference-crew]').tap();
  assert.ok((await el('#lc-text').inputValue()).includes(rule));
  assert.equal(store.missions.list(p,5).length,0);
  assert.deepEqual(errors,[]);
});

test('phone through desktop. Direct a test, bring the right team to Canvas, link a film and edit a new version', {skip:!chrome},async t=>{
  const {origin,base,key,home,store,plans,project}=await serverFor(t);
  const root=mkdtempSync(join(tmpdir(),'gb-plan-scope-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  store.missions.saveScope(project,{mode:'mission',actions:['plan'],agentIds:[specialistConsultant.id],workspace:root});
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:320,height:760}}),one=selector=>ui.locator(selector);
  ui.setDefaultTimeout(6000);
  const errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push('Unexpected external request')});
  const fits=()=>ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+base);
  await one('details.pj-index > summary').click();
  await one('details.pj-index a[href="'+home+'"]').click();
  await one('.pp-lineup button').first().waitFor();
  assert.equal(await one('.pp-lineup button').count(),4);
  assert.equal(await fits(),true);
  await one('[data-field="name"]').fill('Private harbor');
  await one('[data-intent] summary').click();
  await one('[data-field="test"]').fill('Private reunion');
  await one('[data-add]').click();
  await one('[data-field="kind"]').selectOption('other');
  await one('[data-field="name"]').fill('An exhibit');
  await one('[data-before]').click();
  await one('.pp-lineup button').first().click();
  await one('[data-save]').click();
  await one('[data-pp-crew]').waitFor();
  const saved=plans.latest(project);
  assert.equal(saved.outputs[3].kind,'other');
  assert.equal(await one('.pp-focus').innerText(),'Private reunion');
  const first=ui.url();
  assert.ok(await fits());
  await one('[data-pp-crew] .action').click();
  await one('[data-reference-crew]').click();
  assert.doesNotMatch(await one('#lc-text').inputValue(),/Private|harbor|reunion|ocean/i);
  assert.deepEqual(await one('[data-member]:checked').evaluateAll(nodes=>nodes.map(n=>n.dataset.member).sort()),
    ['mmorpg-specialist','multiplayer-engineer','online-services-engineer','unreal-specialist']);
  assert.equal(store.missions.list(project,4).length,0);
  await ui.goto(first);
  await one('[data-pp-crew] .action').click();
  await one('[data-share-piece] summary').click();
  await one('[data-use-piece]').check();
  await one('[data-reference-crew]').click();
  const prompt=await one('#lc-text').inputValue();
  assert.match(prompt,/Private reunion/);
  assert.match(prompt,/Unreal Engine 5.9/);
  assert.doesNotMatch(prompt,/Private harbor|ocean|Android/);
  assert.equal(store.missions.list(project,4).length,0);
  await ui.goto(first);
  await one('[data-observe] summary').click();
  for(const [key,value] of Object.entries({where:'phone',label:'Drift test',observed:'Motion is clear',keep:'Torch',next:'Check lighting'}))
    await one('[data-observe] [name="'+key+'"]').fill(value);
  await one('[data-observe] button').click();
  await one('.pp-result').waitFor();
  assert.match(await one('.pp-result').innerText(),/Drift test/);
  assert.match(await one('.pp-last').innerText(),/Needs a change/);
  assert.ok(await fits());
  await one('.pp-lineup a').nth(2).click();
  await one('[data-build] button').click();
  await one('a[href^="'+home+'/"]').first().click();
  assert.equal(await one('.pp-title').innerText(),'Film');
  await ui.setViewportSize({width:1440,height:950});
  await one('a[href$="/edit"]').click();
  assert.equal(await one('[data-field="kind"]').inputValue(),'film');
  await one('[data-field="name"]').fill('A voyage');
  await one('[data-save]').click();
  await one('[data-pp-crew]').waitFor();
  assert.equal(await one('.pp-title').innerText(),'A voyage');
  assert.ok(await fits());
  assert.equal(plans.latest(project).version,2);
  await one('.pp-history summary').click();
  await one('.pp-history a').last().click();
  await one('.pp-result').waitFor();
  assert.equal(await one('[data-observe]').count(),0);
  assert.deepEqual(errors,[]);
});

test('a piece keeps its own outstanding milestone, active editor and report draft on a phone',{skip:!chrome},async t=>{
  const {origin,base,key,store,project,plans}=await serverFor(t);
  const outputs=['book','interactive','mmo'].map(firstOutput);
  Object.assign(outputs[1],{target:'Android and iOS',name:'The last crossing',channel:'Private screening'});
  const saved=plans.save(project,input({outputs,vision:'Tell a single story on the page, on screen and in a shared world.'}));
  const row=saved.outputs[1],child=plans.separate(project,row.id);
  const add=(stage,result,observed)=>plans.record(project,row.id,{stage,result,id:randomUUID(),where:'Phone',proof:'external',
    label:'Cut 3',observed,keep:'Let the sound bridge the cut.',next:'Restore the joystick as the boat docks.'});
  add('device','pass','Earlier build.');
  add('device','revise','After skipping, the player could not move.');
  add('outside','pass','People understood the choice.');
  const browser=await chromium.launch({executablePath:chrome,chromiumSandbox:true});
  t.after(()=>browser.close());
  const ui=await browser.newPage({viewport:{width:375,height:812},hasTouch:true});
  ui.setDefaultTimeout(5000);
  const el=s=>ui.locator(s),errors=[];
  ui.on('pageerror',err=>errors.push(err.message));
  ui.on('request',req=>{if(!req.url().startsWith(origin+'/'))errors.push('External request')});
  await ui.request.post(origin+'/studio/sign-in',{form:{key},headers:{origin},maxRedirects:0});
  await ui.goto(origin+base);
  assert.match(await el('[data-piece=book] .pj-try').innerText(),/Story outline/);
  const link=el('[data-piece=interactive] .pj-try');
  assert.match(await link.innerText(),/Revisit · Playback and controls/);
  assert.doesNotMatch(await el('#pieces').innerText(),/skipping|joystick/);
  await link.tap();
  await el('[data-step=device][aria-current]').waitFor();
  assert.match(await el('#step-device').innerText(),/joystick/);
  assert.equal(await el('#step-device .pp-links a').first().getAttribute('href'),'/studio/projects/'+child+'/content/playable-film');
  assert.equal(await el('[data-steps] a[href$="/marketing"]').getAttribute('href'),'/studio/projects/'+child+'/marketing');
  for(const width of [320,820,1440,375]){
    await ui.setViewportSize({width,height:width>800?940:812});
    assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'fits '+width);
  }
  await el('[data-log-step=device]').tap();
  const field=name=>el('#record [name="'+name+'"]');
  assert.equal(await field('stage').inputValue(),'device');
  await field('observed').fill('After skipping we can walk to the dock.');
  await el('[data-step=outside]').tap();
  await el('[data-log-step=outside]').tap();
  assert.match(await el('[data-draft-status]').innerText(),/in progress/);
  assert.equal(await field('stage').inputValue(),'device');
  assert.match(await field('observed').inputValue(),/walk to the dock/);
  const repeat=el('.pp-result [data-retest]').nth(1);
  await repeat.tap();
  assert.equal(await el('[data-repeating]').isVisible(),false);
  assert.match(await field('observed').inputValue(),/walk to the dock/);
  await field('observed').fill('');
  await repeat.tap();
  assert.equal(await el('[data-repeating]').isVisible(),true);
  assert.equal(await field('observed').inputValue(),'');
  assert.equal(await field('stage').inputValue(),'device');
  assert.match(await el('[data-source-observed]').innerText(),/could not move/);
  await field('observed').fill('The joystick responds after skipping.');
  await el('[data-standalone]').tap();
  assert.match(await field('observed').inputValue(),/joystick responds/);
  await field('observed').fill('');
  await repeat.tap();
  await field('observed').fill('The joystick responds after skipping.');
  await field('label').fill('Cut 4');
  await field('where').fill('Phone');
  await field('result').selectOption('pass');
  await el('#record button').tap();
  await ui.waitForURL('**#observations');
  assert.equal(await el('.pp-result').count(),4);
  const compare=el('.pp-result .pp-comparison');
  assert.match(await compare.innerText(),/could not move/);
  assert.match(await compare.innerText(),/joystick responds/);
  assert.ok(await ui.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await el('[data-step][aria-current]').getAttribute('data-step'),'study');
  assert.equal(store.missions.list(project,2).length,0);
  assert.deepEqual(errors,[]);
});
