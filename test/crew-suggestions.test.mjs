import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchBrief, suggestCrew } from '../src/crew-suggestions.mjs';
import { specialistTeams, engineReference } from '../src/specialist-roster.mjs';

const research=['godot-specialist','documentation-researcher','reddit-researcher','forum-researcher',
  'workarounds-and-fixes-specialist','open-source-scout'];
const question='Godot 4.8 jitter. Check docs, Reddit, forums, fixes and open source projects.';
const direction={lead:'engineering-lead',rationale:'Trace the jump from the controller into the camera transform.',
  check:'Does the camera still jump while you leave the lift?'};
const task=i=>({order:i,why:'Compare a separate part of the turn in take '+i+'.'});

test('an exclusion with an article still names a role, and ends with the sentence',()=>{
  const jobs=matchBrief('Skip the Storyboard Artist and the Film Director. The Editor joins.');
  assert.deepEqual(jobs.omitted,['storyboard-artist','film-director']);
  assert.deepEqual(jobs.matches,['editor']);
  assert.deepEqual(matchBrief('Work without a screenwriter or an animator.').omitted,['screenwriter','animator']);
  assert.ok(matchBrief('Do not invite the Engineering Lead.').omitted.includes('engineering-lead'));
  assert.deepEqual(matchBrief('Here is what to skip. The Animator can help.').omitted,[]);
});

test('all engine specialists and research desks are addressable without matching fragments',()=>{
  for(const role of specialistTeams.flatMap(team=>team.specialists)){
    assert.deepEqual(matchBrief(role.name).matches,[role.id],role.name);
  }
  assert.deepEqual(matchBrief('Continuity Editor and Editor').matches,['continuity-editor','editor']);
  assert.deepEqual(matchBrief('NPC Writer and NPC Behavior Engineer').matches,['npc-writer','npc-behavior-engineer']);
  const targets=specialistTeams.find(team=>team.name==='Engineering').specialists.filter(engineReference);
  assert.ok(targets.length>=22);
  for(const role of targets){
    const product=role.name.replace(/ Specialist$/u,'');
    assert.ok(matchBrief('Use '+product+' for my new game').matches.includes(role.id),product);
  }
  assert.deepEqual(matchBrief(question).matches,research);
  assert.deepEqual(matchBrief('Community feedback about unrealistic steam effects').matches,[]);
  assert.deepEqual(matchBrief('A brutal level. Construct a castle made of glass.').matches,[]);
  assert.deepEqual(matchBrief('Plan mobile release on iOS and Android and a trailer for Steam.').matches,
    ['ios-release-specialist','android-release-specialist','trailer-and-shorts-producer','steam-release-specialist']);
  assert.deepEqual(matchBrief('Make a Blender build and Blender shots, then add makeup, fashion and Earshot.').matches,
    ['blender-build-specialist','blender-camera-and-shots-specialist','makeup-designer','fashion-and-costume-designer','sound-effects-designer']);
  assert.deepEqual(matchBrief('Cover NPC dialogue and online database access').matches,
    ['npc-behavior-engineer','dialogue-specialist','online-services-engineer','database-engineer']);
  assert.deepEqual(matchBrief('Mechanics and progression, mechanics, progression.').matches,['mechanics-designer','progression-designer']);
});

test('named roles cannot be substituted, and specialists beyond the first six stay visible',()=>{
  const advice=suggestCrew(question+' Plus a Blender camera and casting.');
  const assignments=Object.fromEntries(research.map((id,i)=>[id,task(i+1)]));
  assert.equal(advice.format.properties.others,undefined);
  const read=change=>advice.read(JSON.stringify({...direction,...assignments,...change}));
  const {answer,data}=read({});
  assert.ok(read({rationale:'Use missionGoal to define the desired result.'}).answer.includes('Use your brief'));
  assert.throws(()=>read({rationale:'Use availableTeams for the work.'}));
  assert.ok(answer.includes('For a later handoff · Blender Camera and Shots Specialist, Casting Director'));
  assert.deepEqual(data.crewSuggestion,{lead:'engineering-lead',people:research,split:false,
    later:['blender-camera-and-shots-specialist','casting-director']});
  for(const bad of [{lead:'unknown'},{lead:'godot-specialist'},{others:[]},{[research[2]]:task(1)},
    {[research[3]]:undefined},{[research[1]]:null},{[research[0]]:{...task(1),order:7}},{rationale:42},
    {rationale:'<a href="#">store</a>'},{rationale:'We verified the camera was fixed.'},
    {check:'This test has already passed.'},{check:'constructor'}]){
    assert.throws(()=>read(bad));
  }
});

test('open briefs admit local suggestions and check that duties, identities and order stay valid',()=>{
  const advice=suggestCrew('A city under a bus seat. No music. How do I start?');
  const jobs=[{role:'level-designer',...task(2)},{role:'game-writer',...task(1)}];
  const read=(others,extra)=>advice.read(JSON.stringify({...direction,others,...extra}));
  assert.deepEqual(read(jobs).data.crewSuggestion.people,['game-writer','level-designer']);
  for(const role of ['editor-automation','engineering-lead','constructor','music-specialist','game-writer',{}]){
    assert.throws(()=>read([{...jobs[0],role},jobs[1]]));
  }
  for(const others of [null,{},[],[jobs[0]],[...jobs,...jobs],['a',jobs[0]]]) assert.throws(()=>read(others));
  assert.throws(()=>read(jobs,{suggestCrew:true}));
  assert.throws(()=>advice.read('{'));
  assert.equal(matchBrief('A trailer for players of my first game on Steam.').split,false);
  assert.equal(matchBrief('A short film about a child discovering a music box.').split,false);
  assert.equal(matchBrief('Design the ten seconds after I press a button.').split,false);
});

test('the lead chooses a phrase from the creator’s brief for film and play checks',()=>{
  const advice=suggestCrew('I need a playable film. She stops at a gate.');
  const roles=[{role:'editor',...task(1)},{role:'gameplay-designer',...task(2)}];
  const read=patch=>advice.read(JSON.stringify({lead:'creative-director',rationale:direction.rationale,
    others:roles,beat:2,method:'motion',...patch}));
  const {data,answer}=read({});
  assert.equal(data.crewSuggestion.split,true);
  assert.match(answer,/Your beat · “She stops at a gate”\nFilm check · .+\nPlay check · .+/u);
  for(const bad of [{beat:0},{beat:'1'},{beat:3},{method:'constructor'},{method:'unknown'},{filmCheck:'Invented title'}]){
    assert.throws(()=>read(bad));
  }
});
