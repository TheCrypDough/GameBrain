import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findSpecialist, specialistTeams, studioLeadership } from '../src/specialist-roster.mjs';
import { matchBrief, roleTerms } from '../src/crew-vocabulary.mjs';
import { roleSearch } from '../src/crew-search.mjs';
import { suggestCrew } from '../src/crew-suggestions.mjs';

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
  ['Coordinator','producer-coordinator'],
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
