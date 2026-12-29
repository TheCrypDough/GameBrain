import assert from 'node:assert/strict';
import {test} from 'node:test';
import {matchBrief} from '../src/crew-vocabulary.mjs';
import {roleSkill} from '../src/role-skills.mjs';
import {specialty} from '../src/workspace/crafts/index.mjs';
import {suggestConnections} from '../src/workspace/connections/suggest.mjs';
import {rankDirectory} from '../src/workspace/entrance.mjs';
import {firstPass,startingSteps} from '../src/workspace/paths.mjs';
import {productionRoute} from '../src/workspace/production-route.mjs';
import {positivePitch} from '../src/workspace/screen.mjs';
import {startingTeams} from '../src/workspace/starting-teams.mjs';
import {suggest,workflowCatalog} from '../src/workspace/suggest.mjs';
import {styleTeams} from '../src/workspace/style-teams.mjs';
import {matchingTeams,matchPeople} from '../src/workspace/team-matches.mjs';
import {workflows} from '../src/workspace/workflows.mjs';

const catalog=workflowCatalog();
const entries=new Map(catalog.workflows.map(w=>[w.key,{roles:w.ids,name:w.title}]));
for(const person of catalog.people)entries.set('@'+person.id,{roles:[person.id],name:person.name});
const teams=new Map(startingTeams(catalog.workflows).map(team=>[team.key,team]));
const matches=text=>matchingTeams(text,teams,matchPeople(text,catalog),entries).map(row=>row.pick.key);

test('each style names a specialist, passing five assignments from a source to a reviewer',()=>{
  assert.equal(new Set(styleTeams.map(t=>t.role)).size,11);
  assert.equal(new Set(styleTeams.map(t=>t.style)).size,11);
  for(const {key,role,kind,terms,order,check} of styleTeams){
    const crew=workflows.get(key),team=teams.get(key);
    assert.equal(crew.jobs[0][0],role);
    assert.equal(crew.test,check);
    assert.equal(crew.jobs.length,5);
    assert.equal(team.group,'Visual styles');
    assert.deepEqual(team.steps,order.split(' '));
    assert.equal(firstPass(kind,terms[0]).steps.join(' '),order,key);
    assert.ok(startingSteps(kind,terms[0]).includes(key));
    const route=productionRoute(key);
    assert.equal(route.owner,role);
    assert.deepEqual(team.steps,['@'+route.start,key,'@'+route.end]);
    const fields=specialty(role).map(row=>row[0]);
    assert.ok(route.answers.every(field=>fields.includes(field)));
    const links=suggestConnections(crew);
    assert.equal(links.length,4);
    const used=links.flatMap(link=>link.read.filter(v=>v.from===role).map(v=>v.key));
    assert.deepEqual(new Set(used),new Set(fields),key);
    assert.notEqual(roleSkill(role).peerId,role);
    assert.ok(catalog.people.some(p=>p.id===roleSkill(role).peerId));
  }
});

test('home, direct conversations, workspace and starting teams agree on style phrases',()=>{
  for(const {key,role,terms} of styleTeams){
    const find=(q,solo)=>rankDirectory(catalog,q,solo,'',true,positivePitch)[0];
    for(const q of terms){
      assert.equal(find(q,true).id,role,q);
      assert.equal(find(q,false).key,key,q);
      assert.deepEqual(matchBrief(q).matches,[role],q);
      assert.equal(suggest(q,'film',null).key,key,q);
      assert.equal(matches(q)[0],key,q);
    }
    const omit='Try cel animation. No '+terms[0]+'.';
    assert.ok(!matchBrief(omit).matches.includes(role));
    assert.ok(!matches(omit).includes(key));
    assert.ok(!startingSteps('film',omit).includes(key));
    assert.equal(suggest(role.replaceAll('-',' '),'game',null).key,key);
  }
});

test('pair scenes and playable drawings keep priority over a style adjective',()=>{
  assert.deepEqual(matches('An anime platformer'),['playhero']);
  assert.deepEqual(matches('Two cartoon characters'),['duet']);
  assert.deepEqual(matches('Paper cutout animation'),['paperjoint']);
  assert.deepEqual(matches('Feature animation'),['featurepose']);
  assert.equal(matchBrief('anime layout').matches[0],'animation-layout-artist');
  assert.deepEqual(matches('An anime cut, a futuristic city and a pixel art game. No cartoon.').sort(),
    ['animecut','futurekit','spritegrid']);
  assert.equal(suggest('A cartoon about a pixel artist','film',null).key,'toonacting');
  assert.deepEqual(matches('A cartoon about a pixel artist'),['toonacting']);
  assert.deepEqual(matchBrief('A documentary about a cartoon animator').matches,[]);
  assert.deepEqual(matches('A documentary about anime'),[]);
  for(const text of ['A documentary about anime','A documentary about a cartoon animator']){
    const job=rankDirectory(catalog,text,false,'',true,positivePitch)[0];
    const person=rankDirectory(catalog,text,true,'',true,positivePitch)[0];
    assert.ok(!styleTeams.some(t=>t.key===job?.key||t.role===person?.id));
  }
  assert.equal(rankDirectory(catalog,'anime',true,'',false,positivePitch)[0].id,'anime-episode-director');
  assert.ok(!matches('Anime without a cel animator').includes('animecut'));
});
