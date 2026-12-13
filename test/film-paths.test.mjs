import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkFilmPath, filmPathFormat, filmPathHandoff, lockedFilmRoutes } from '../src/film-paths.mjs';

const source = { title: 'Last Fare', opening: 's5',
  scenes: ['The passenger', 'Fifth Avenue', 'Outside the breakwater', 'Off duty', 'The meter'].map((label, i) =>
    ({ id: 's' + (i + 1), label, renderId: 'pinned-' + i, choices: [] })) };
const writer = {
  name: 'Two signals', note: 'Pick a signal, then answer it.',
  links: { s1: [], s2: [{ label: 'Stop the taxi', next: 's1' }, { label: 'Cancel the fare', next: 's4' }],
    s3: [{ label: 'Call him home', next: 's1' }, { label: 'Turn off the radio', next: 's4' }], s4: [],
    s5: [{ label: 'Follow the cab', next: 's2' }, { label: 'Launch the boat', next: 's3' }] }
};

test('a five-scene film with a late opening and shared endings preserves every branch', () => {
  const handoff = filmPathHandoff(source, JSON.stringify(writer));
  assert.deepEqual(handoff.data.filmPath, writer);
  assert.match(handoff.answer, /Launch the boat → Outside the breakwater/u);
  const director = structuredClone(writer);
  for (const list of Object.values(director.links)) for (const c of list) c.label = 'Quickly ' + c.label;
  assert.deepEqual(checkFilmPath(source, director, writer), director);
  director.links.s5[0].label = 'FOLLOW   the CAB!';
  assert.throws(() => checkFilmPath(source, director, writer), /Replace every choice/u);
  assert.ok(source.scenes.every(s => !s.choices.length));
});

test('locked destinations need no labels and allow no model-defined targets', () => {
  const connected = { ...source, scenes: source.scenes.map(s => ({ ...s,
    choices: writer.links[s.id].map(c => ({ label: '', next: c.next })) })) };
  const routes = lockedFilmRoutes(connected);
  const context = { ...connected, routes };
  const format = filmPathFormat(context);
  assert.equal(format.properties.links, undefined);
  assert.deepEqual(format.properties.actions.required, ['s2_to_s1','s2_to_s4','s3_to_s1','s3_to_s4','s5_to_s2','s5_to_s3']);
  const { links, ...response } = writer;
  response.actions = Object.fromEntries(Object.entries(routes).map(([k, route]) => [k,
    links[route.from].find(c => c.next === route.next).label]));
  assert.deepEqual(filmPathHandoff(context, JSON.stringify(response)).data.filmPath, writer);
  assert.throws(() => filmPathHandoff(context, JSON.stringify(writer)), /invalid film proposal/u);
  const swapped = structuredClone(writer);
  swapped.links.s5.reverse();
  assert.throws(() => checkFilmPath(context, swapped), /destinations changed/u);
  delete response.actions.s2_to_s1;
  assert.throws(() => filmPathHandoff(context, JSON.stringify(response)), /invalid film proposal/u);
  assert.throws(() => lockedFilmRoutes(source), /at least one scene/u);
});

test('the Creative Director must cite a choice from the recommended version', () => {
  const director = structuredClone(writer);
  director.links.s5[0].label = 'I can catch him!';
  const context = { ...source, writer, director };
  const pick = { recommend: 'B', reason: '“I can catch him!” gives the chase urgency.' };
  assert.deepEqual(filmPathHandoff(context, JSON.stringify(pick)).data.filmPick, pick);
  assert.throws(() => filmPathHandoff(context, JSON.stringify({ ...pick, recommend: 'A' })), /Quote one button/u);
  assert.throws(() => filmPathHandoff(context, JSON.stringify({ ...pick, recommend: 'C' })), /Recommend version/u);
});

test('invalid film team handoffs cannot change footage, create traps or omit scenes', () => {
  for (const change of [
    p => { p.links.s1 = [{ label: 'Loop', next: 's1' }]; },
    p => { p.links.s2[0].next = 's99'; },
    p => { p.links.s2[1].label = p.links.s2[0].label; },
    p => { p.links.s2[1].label = 'STOP  the taxi!'; },
    p => { p.links.s2[0].label = 'The passenger'; },
    p => { p.links.s3[1].next = 's1'; },
    p => { p.links.s3[0].renderId = 'substitute'; },
    p => { p.links.s5.push({ label: 'Hidden', next: 's1' }, { label: 'Fourth', next: 's4' }); },
    p => { p.links.s1 = [{ label: 'Continue', next: 's4' }]; },
    p => { p.links.s5.pop(); },
    p => { delete p.links.s2; },
    p => { p.links.s2 = null; },
    p => { p.opening = 's1'; }
  ]) {
    const plan = structuredClone(writer);
    change(plan);
    assert.throws(() => filmPathHandoff(source, JSON.stringify(plan)), /Screenwriter returned an invalid film proposal/u);
  }
});
