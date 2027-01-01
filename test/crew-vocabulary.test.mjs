import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSpecialist, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { matchBrief, roleTerms } from '../src/crew-vocabulary.mjs';
import { roleSearch } from '../src/crew-search.mjs';
import { suggestCrew } from '../src/crew-suggestions.mjs';
import { guidedCrewLimit, handoffLeads, leadPerspective } from '../src/creative-guide.mjs';
import { lineups } from '../src/team-directory.mjs';

// Creator language. A combined request can have two owners. The repeated
// tasks in a long brief must never create duplicate recipients.
const requests=[
  ['Npcs','npc-behavior-engineer'],
  ['Worldbuilding','worldbuilding-specialist'],
  ['Writing','game-writer'],
  ['Voice','voice-specialist'],
  ['Music/sfx','music-specialist','sound-effects-designer'],
  ['Vfx','vfx-artist'],
  ['Storyline','storyline-specialist'],
  ['Storyboarding','storyboard-artist'],
  ['Levels','level-designer'],
  ['Assets and free assets','asset-librarian','free-asset-scout'],
  ['3d','3d-modeler'],
  ['Steam','steam-release-specialist'],
  ['Platforms','platform-integration-specialist'],
  ['Rendering','rendering-and-shader-specialist'],
  ['Controls','controls-designer'],
  ['Rigging','rigging-specialist'],
  ['Gameplay','gameplay-designer'],
  ['Textures','texture-and-materials-artist'],
  ['Character development','character-development-specialist'],
  ['Cutaways storyline planning','cutaway-and-sequence-planner','storyline-specialist'],
  ['GDD bmad?','gdd-specialist'],
  ['Database','database-engineer'],
  ['Mechanics','mechanics-designer'],
  ['Progression','progression-designer'],
  ['Multiplayer','multiplayer-engineer'],
  ['Online','online-services-engineer'],
  ['Maps','map-designer'],
  ['Physics','physics-engineer'],
  ['Crafting','crafting-designer'],
  ['fp shooter','first-person-shooter-specialist'],
  ['3d sims style','3d-life-simulation-specialist'],
  ['mmorpg','mmorpg-specialist'],
  ['rpg','rpg-specialist'],
  ['sidescroller','sidescroller-specialist'],
  ['metal gear solid type','stealth-action-specialist'],
  ['Voxel specialist','voxel-specialist'],
  ['Director','creative-director'],
  ['Producer','producer-coordinator'],
  ['Score','score-composer'],
  ['Lipsync','lip-sync-timing-specialist'],
  ['Monsters Enemies','monsters-and-enemies-designer'],
  ['Attacks/Weaponry','fictional-attacks-and-weaponry-designer'],
  ['Action Combat','action-combat-designer'],
  ['Animations','animator'],
  ['Lighting','lighting-artist'],
  ['Editing','editor'],
  ['UI/UX / Menus','ui-ux-designer','menu-and-hud-specialist'],
  ['Concept art','concept-artist'],
  ['WorldModel Backdrop','world-model-and-backdrop-specialist'],
  ['Inspiration','inspiration-researcher'],
  ['Dreamer','dreamer'],
  ['Color Gradients','color-gradients-specialist'],
  ['Immersiveness','immersiveness-specialist'],
  ['Playability','playability-specialist'],
  ['Dialogue','dialogue-specialist'],
  ['Styling','styling-specialist'],
  ['Overall design','overall-design-specialist'],
  ['Narration','narrator'],
  ['Marketing','marketing-audience-lead'],
  ['Blender builds','blender-build-specialist'],
  ['Blender shots/camera','blender-camera-and-shots-specialist'],
  ['Editor','editor'],
  ['Council of Judges','judges'],
  ['Improvement Council','improvement'],
  ['Coordinator','production-coordinator'],
  ['prose','prose-writer'],
  ['narrative physics','narrative-systems-designer'],
  ['anime layout','animation-layout-artist'],
  ['hand drawn animation','cel-animator'],
  ['production design','production-designer'],
  ['character design','character-designer'],
  ['environment art','environment-artist'],
  ['prop design','prop-artist'],
  ['look development','look-development-artist'],
  ['rts','real-time-strategy-specialist'],
  ['turn based tactics','turn-based-tactics-specialist'],
  ['puzzle','puzzle-designer'],
  ['survival game','survival-game-specialist'],
  ['roguelike','roguelike-specialist'],
  ['racing game','racing-game-specialist'],
  ['cartoon acting','cartoon-performance-animator'],
  ['anime direction','anime-episode-director'],
  ['feature animation','feature-animation-director'],
  ['photoreal integration','photoreal-integration-supervisor'],
  ['futurist design','futurist-designer'],
  ['stop motion animation','stop-motion-animator'],
  ['virtual production','virtual-production-supervisor'],
  ['pixel artist','pixel-artist'],
  ['low poly artist','low-poly-artist'],
  ['paper cutout animation','paper-cutout-animator'],
  ['motion graphics','motion-graphics-designer'],
  ['inbetweening','inbetween-artist'],
  ['cleanup animation','animation-cleanup-artist'],
  ['ink and paint','ink-and-paint-artist'],
  ['background painting','background-painter'],
  ['drawn effects','2d-effects-animator'],
  ['animation check','animation-checker'],
  ['animation supervision','animation-supervisor'],
  ['movement direction','movement-director'],
  ['motion capture','motion-capture-specialist'],
  ['facial acting','facial-animator'],
  ['gameplay animation','gameplay-animator'],
  ['creature animation','creature-animator'],
  ['sound supervision','supervising-sound-editor'],
  ['dialogue editing','dialogue-editor'],
  ['adr','adr-supervisor'],
  ['foley','foley-artist'],
  ['spatial audio','spatial-audio-designer'],
  ['character sculpt','character-modeler'],
  ['director of photography','cinematographer'],
  ['compositing','compositor'],
  ['color grading','colorist'],
  ['resource balance','game-economy-designer'],
  ['mixed reality','xr-interaction-designer'],
  ['world partition','world-streaming-engineer'],
  ['live ops','live-operations-engineer'],
  ['localization','localization-specialist'],
  ['Casting','casting-director'],
  ['Makeup','makeup-designer'],
  ['Fashion','fashion-and-costume-designer'],
  ['editor manipulation','editor-automation-specialist'],
  ['gameplay systems','gameplay-systems-engineer'],
  ['art','art-assets-lead'],
  ['debugging','debugging-specialist'],
  ['testing','test-engineer'],
  ['QA','qa-playtest-lead'],
  ['Polyhaven textures','texture-and-materials-artist'],
  ['Transparent pngs for icons','icon-artist'],
  ['Earshot skill for sound','sound-effects-designer'],
  ['docs','documentation-researcher'],
  ['Reddit','reddit-researcher'],
  ['forums','forum-researcher'],
  ['cheats fixes','workarounds-and-fixes-specialist'],
  ['opensource projects','open-source-scout']
];

test('starting lineups use real specialists and keep their lead separate',()=>{
  const byTitle = new Map(lineups.map(([title, ...crew])=>[title,crew]));
  assert.equal(byTitle.size,lineups.length,'Each team needs a distinct label');
  for (const title of ['First game loop','Short film','Playable scene','Living character',
    'Engine problem','Platform or film delivery','Launch plan']) assert.ok(byTitle.has(title),title);
  assert.deepEqual(byTitle.get('Bloodshot frame review'),[
    'cinematics-editorial-lead','editor','continuity-editor','sound-effects-designer',
    'playable-film-assembly-specialist','film-delivery-specialist'
  ]);
  for(const [title,lead,...roles] of lineups){
    assert.ok(handoffLeads.includes(findSpecialist(lead)),title);
    assert.ok(roles.length>=2 && roles.length<=guidedCrewLimit,title);
    assert.ok(roles.every(findSpecialist),title);
    assert.equal(new Set([lead,...roles]).size,roles.length+1,title);
  }
  const matches=roleSearch('NPCs');
  for(const role of ['npc-writer','npc-behavior-engineer','live-ai-character-engineer']){
    assert.ok(matches(roleTerms(findSpecialist(role))),role);
  }
});

test('each studio title resolves to its actual lead or specialist',()=>{
  for(const lead of [...studioLeadership,...specialistTeams.map(t=>t.lead)]) {
    const request=matchBrief(lead.name);
    assert.deepEqual(request.namedLeads,[lead.id],lead.name);
    assert.deepEqual(request.matches,[],lead.name);
  }
  for(const team of specialistTeams) for(const role of team.specialists){
    assert.deepEqual(matchBrief(role.name).namedLeads,[],role.name);
  }
});

test('the crew and both search surfaces understand the same craft requests',()=>{
  for(const [phrase,...expected] of requests) {
    const {matches,namedLeads,reviews}=matchBrief(phrase);
    assert.deepEqual([...matches,...namedLeads,...reviews],expected,phrase);
    for(const id of [...matches,...namedLeads]) assert.ok(roleSearch(phrase)(roleTerms(findSpecialist(id))),phrase);
  }
  const all=matchBrief(requests.map(([phrase])=>phrase).join('\n'));
  const expected = new Set(requests.flatMap(([, ...targets])=>targets));
  assert.deepEqual(new Set([...all.matches,...all.namedLeads,...all.reviews]),expected);
  assert.equal(all.matches.length,new Set(all.matches).size);
  assert.equal(all.namedLeads.filter(id=>id==='producer-coordinator').length,1);
});

test('product names, discipline names, exclusions and ordinary gameplay stay distinct',()=>{
  for(const sentence of ['Save my high score.', 'Score 100 points.', 'Raise the audio levels.',
    'A bridge of moving platforms.', 'Smooth the normal maps.', 'No voice or lip sync.']) {
    assert.deepEqual(matchBrief(sentence).matches,[],sentence);
  }
  assert.deepEqual(matchBrief('No Producer or Director, ask Marketing.').namedLeads,['marketing-audience-lead']);
  assert.deepEqual(matchBrief('No voice or lip sync. And editing.').matches,['editor']);
  assert.deepEqual(matchBrief('No Steam, Godot or Unity.').omitted,
    ['steam-release-specialist','godot-specialist','unity-specialist']);
  assert.deepEqual(matchBrief('Compose the film score and check audio levels.').matches,['score-composer']);
  assert.deepEqual(matchBrief('Writing for a short film.').matches,['screenwriter']);
  assert.deepEqual(matchBrief('Use RPG Maker.').matches,['rpg-maker-specialist']);
  assert.deepEqual(matchBrief('Film Director and Casting Director').namedLeads,[]);
  assert.deepEqual(matchBrief('Technical Art Lead and Concept Art').namedLeads,['technical-art-lead']);
  assert.deepEqual(matchBrief('3D sims style with a 3D avatar.').matches,['3d-life-simulation-specialist','3d-modeler']);
  assert.ok(!roleSearch('rpg')('MMORPG Specialist'));
});

test('a request to invite leads cannot become a scene in the rehearsal',()=>{
  const brief='Ask the Producer and Director. The ferry is empty. In the film, reveal a violin at the bell. '+
    'In play, let the player turn to discover it. How should editing and score work together? Save it for the Council of Judges.';
  const request=suggestCrew(brief);
  assert.deepEqual(Object.values(request.packet.beats),['The ferry is empty','In the film, reveal a violin at the bell',
    'In play, let the player turn to discover it']);
  for (const timing of ['3 seconds','12 frames','500ms','three seconds']) {
    assert.throws(()=>request.read(JSON.stringify({lead:'creative-director',rationale:'Make the choice visible.',
      editor:{order:1,why:'Reveal the violin '+timing+' after the second bell.'},
      'score-composer':{order:2,why:'Hold one note over the cut.'},others:[],beat:1,method:'choice'})),/timing/u);
  }
  const empty=suggestCrew('Ask the Director about a playable film.');
  assert.deepEqual(empty.packet.beats,{});
  assert.equal(empty.format.properties.beat,undefined);
  const answer=empty.read(JSON.stringify({ lead:'creative-director',rationale:'Join the shot and its playable response.',method:'choice',
    others:[{role:'editor',order:1,why:'Propose a short cut that makes the decision visible.'},
      {role:'gameplay-designer',order:2,why:'Sketch how the player can try the other path.'}] }));
  assert.match(answer.answer,/Choose a moment/u);
  assert.doesNotMatch(answer.answer,/Your beat/u);
});

test('group replies offer a proposal, its reason and a check without manufactured evidence',()=>{
  const director=leadPerspective(findSpecialist('creative-director'));
  const producer=leadPerspective(findSpecialist('producer-coordinator'));
  assert.throws(()=>leadPerspective(findSpecialist('animator')));
  assert.notEqual(director.guidance,producer.guidance);
  const idea='Cut from the empty seat to the moving bow.';
  const read=(guide,comparison)=>guide.read(JSON.stringify({comparison,reason:'The bow suggests a hidden musician.',
    check:'When do you notice the bow?'}));
  assert.throws(()=>read(producer,'delay'));
  const both=leadPerspective(findSpecialist('producer-coordinator'),true);
  assert.throws(()=>read(both,'constructor'));
  for(const id of both.format.properties.comparison.enum) {
    const result=read(both,id);
    assert.equal(result.data.leadComparison,id);
    const [a,b]=result.answer.split('\n');
    assert.notEqual(a.slice(4),b.slice(4));
    assert.match(result.answer,/^A · .+\nB · .+\nKeep fixed · .+\nWhy · .+\nTry this · /u);
  }
  assert.match(read(both,'delay').answer,/Wait through the cue/u);
  const select=patch=>director.read(JSON.stringify({firstImage:idea,reveal:'The player uncovers the violin.',reason:'The bow suggests the missing musician.',
    check:'Watch once on mute and identify the change.',...patch}));
  assert.match(select({}).answer,/^Frame · .+\nReveal · .+\nWhy · .+\nTry this · /u);
  for(const patch of [{firstImage:'We heard it on the last screening.'},{reason:idea},{role:'creator'},{firstImage:'*a name*'},
    {check:'See missionGoal for details.'},{check:'x'.repeat(170)},{reason:null},{firstImage:'First line\nthen another'}]){
    assert.throws(()=>select(patch));
  }
});

test('a named lead keeps a film cue and a player action independent, including the single retry', () => {
  const cues = { film:'At the second bell', play:'Only when I turn' };
  const cuesIn = answer => assert.deepEqual(answer.split('\n').slice(0,2), ['Film · At the second bell','Play · Only when I turn']);
  const director = leadPerspective(findSpecialist('creative-director'),true,cues);
  const reading = patch => director.read(JSON.stringify({
    firstImage:'Frame the empty ferry between two pilings.', reveal:'Show a violin behind the prow.',
    reason:'The empty seat invites a closer look.',check:'wait', ...patch
  }));
  cuesIn(reading({}).answer);
  for (const invalid of ['Only when I turn.', 'At the second bell, the violin appears.',
    'The player has three seconds.', 'A delay of 24 frames.', 'A violin confirms alignment with the score.']) {
    assert.throws(() => reading({reveal:invalid}));
  }
  const producer = leadPerspective(findSpecialist('producer-coordinator'),true,cues);
  assert.throws(() => producer.read(JSON.stringify({comparison:'delay',reason:'Match the player to the bell.'})));
  const all = new Set();
  for (const role of [...studioLeadership,...specialistTeams.map(team=>team.lead)]) {
    const attempt = leadPerspective(role,true,cues);
    assert.equal(leadPerspective(role,false).repair, undefined);
    const repair = attempt.repair();
    const {properties} = repair.format;
    const answers = new Set();
    assert.ok(properties.exercise.enum.length >= 2, role.name);
    for (const exercise of properties.exercise.enum) {
      const fields = {exercise,...(properties.check && {check:'control'})};
      const result = repair.read(JSON.stringify(fields));
      cuesIn(result.answer);
      assert.equal(result.status,'completed');
      assert.equal(result.data.selectedExercise,true);
      assert.match(result.answer,/\(Studio exercise\)$/u);
      assert.doesNotMatch(result.answer,/undefined|\[object Object\]/u);
      answers.add(result.answer);
      all.add(result.answer);
      for (const bad of [{exercise:'constructor'},{check:'__proto__'},{reason:'Just say it is fixed.'}]) {
        assert.throws(() => repair.read(JSON.stringify({...fields,...bad})));
      }
    }
    assert.equal(answers.size,properties.exercise.enum.length,role.name);
  }
  assert.ok(all.size>=34);
});

test('an exercise can quote a subject only from the creator’s own questions', () => {
  const cues = {film:'At the second bell',play:'Only when I turn'};
  const producer = leadPerspective(findSpecialist('producer-coordinator'),true,cues);
  const retry = producer.repair('An ivory violin appears.', 'The harbor is empty.');
  const select = focus => retry.read(JSON.stringify({exercise:'input',focus})).answer;
  assert.match(select('IVORY VIOLIN'),/Focus · “ivory violin”/u);
  assert.match(select('harbor'),/Focus · “harbor”/u);
  for (const bad of ['','bells','viol','harb','At the second bell','fireflies','ivory\nviolin','<b>violin</b>']) {
    assert.doesNotMatch(select(bad),/Focus ·/u);
  }
});

test('a lead and councils each have their own job and cannot be invented by a model',()=>{
  const text='Ask the Producer and Director for editing and narration. Council of Judges then Improvement Council.';
  const advice=suggestCrew(text);
  const ids=['producer-coordinator','creative-director'];
  assert.deepEqual(advice.format.properties.lead.enum,ids);
  assert.deepEqual(Object.keys(advice.packet.named),['editor','narrator']);
  const read=patch=>advice.read(JSON.stringify({ lead:'producer-coordinator',rationale:'Time the cut around the last breath.',
    editor:{order:1,why:'Hold the close shot until the sentence ends.'},
    narrator:{order:2,why:'Try a breath before the last word.'},others:[],check:'Can you hear the last word?',...patch }));
  const result=read({});
  assert.deepEqual(result.data.crewSuggestion,{lead:ids[0],people:['editor','narrator'],split:false,namedLeads:ids,reviews:['judges','improvement']});
  assert.throws(()=>read({lead:'project-lead'}));
  assert.throws(()=>read({reviews:['judges']}));
  assert.throws(()=>read({others:[{role:'improvement',order:3,why:'Approve this revision.'}]}));
  assert.deepEqual(suggestCrew('QA and rendering').packet.leads,['qa-playtest-lead']);
  assert.ok(!suggestCrew('No director or producer, just dialogue').packet.leads.includes('producer-coordinator'));
});
