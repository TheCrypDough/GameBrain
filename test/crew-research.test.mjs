import assert from 'node:assert/strict';
import { test } from 'node:test';
import { namedVersions, researchSetup } from '../src/engine-mentions.mjs';
import { researchReference, deliveryRoles } from '../src/delivery-research.mjs';
import { researchRoles } from '../src/crew-research.mjs';
import { engineReference, findSpecialist, specialistTeams } from '../src/specialist-roster.mjs';

test('the crew offers each eligible research role once, including extra engine and film specialists', () => {
  const roles = specialistTeams.flatMap(team => team.specialists);
  const eligible = roles.filter(researchReference);
  const people = roles.map(role => role.id);
  assert.ok(eligible.length >= 24);
  assert.deepEqual(researchRoles({ people: people.slice(0, 6), later: [...people.slice(6), ...people, 'unknown'] }), eligible);
  assert.deepEqual(researchRoles({ people: ['dreamer'], why: 'Godot 4.8' }), []);
  assert.deepEqual(researchRoles({ people: 'godot-specialist' }), []);
  assert.throws(() => researchSetup(findSpecialist('dreamer'), 'Use UE5.'), /engine specialist/u);
  for (const role of deliveryRoles) {
    assert.ok(eligible.includes(role));
    assert.deepEqual(researchSetup(role,'Godot 4.8 and PlayStation 5 on Windows'),{version:'',target:''});
  }
  assert.deepEqual(namedVersions(findSpecialist('playstation-release-specialist'),'On PlayStation 5'),[]);
  assert.deepEqual(namedVersions(findSpecialist('nintendo-switch-release-specialist'),'On Nintendo Switch 2'),[]);
  assert.deepEqual(namedVersions(findSpecialist('ios-release-specialist'),'For iOS 19.1 only'),['19.1']);
  for (const role of eligible.filter(engineReference)) {
    const name = engineReference(role).product ?? role.name.replace(/ Specialist$/u, '');
    const check = researchSetup(role, name + ' v1.2.3 on Android');
    assert.deepEqual(check, { version: name === 'Custom Engine' ? '' : '1.2.3', target: 'Android' }, role.name);
  }
});

test('explicit build and platform suggestions stay local to the product named in the brief', () => {
  assert.deepEqual(namedVersions(findSpecialist('unity-specialist'), 'Unity LTS 6000.7.1f1 and Unity beta 7000.0.0b2'),
    ['6000.7.1f1', '7000.0.0b2']);
  for (const [id, text, version, target] of [
    ['unreal', 'UE5.9 on Windows 11', '5.9', 'Windows'],
    ['godot', 'Repro on Steam Deck under Godot4.8-rc2', '4.8-rc2', 'Steam Deck'],
    ['unity', 'Unity 6000.7.0f1 targeting ios', '6000.7.0f1', 'iOS'],
    ['unity', 'Unity LTS 6000.7.1f1 on Android', '6000.7.1f1', 'Android'],
    ['unity', 'Unity beta 7000.0.0b2 on Windows', '', 'Windows'],
    ['three-js', '3js r187 for WebGL', 'r187', 'WebGL'],
    ['ren-py', "Ren'Py 8.3.7 for macOS", '8.3.7', 'macOS'],
    ['blender-camera-and-shots', 'Blender 5.3.1 + camera jitter', '', ''],
    ['godot', 'Unity 6.7. Godot version 4.8 for Omarchy. Godot 4.8 too.', '4.8', 'Omarchy'],
    ['godot', 'Steam Deck details. In Godot 4.8 for Mac', '4.8', ''],
    ['unreal', 'UE 5.9 on Windows and Linux', '5.9', ''],
    ['godot', 'Unity 2022.3 on Windows. My Godot build is new.', '', '']
  ]) assert.deepEqual(researchSetup(findSpecialist(id + '-specialist'), text), { version, target }, text);
});

test('a partial, ambiguous, unrelated or unsupported product version leaves a blank', () => {
  for (const text of [
    'UE5.9.1-preview1', 'UE5.9.1+build', 'UE5.9 Preview 2', 'UE5.9-rc.1', 'UE5.9.1.3.4', 'UE5.9.1-custom',
    'UE5.9 or 5', 'UE5.9 vs 5.8', 'Upgrading to UE5.9', 'UE5.9 and Unreal Engine 5.8',
    'Queue5.9', 'Unrealistic 5.9', 'Unreal Engine TBA', 'UE5.9, migrating to another runtime'
  ]) assert.equal(researchSetup(findSpecialist('unreal-specialist'), text).version, '', text);
});
