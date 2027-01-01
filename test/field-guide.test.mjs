import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {studio} from './fixtures/scene-studio.mjs';
import {specialistConsultant, specialistNamed} from '../src/specialist-roster.mjs';
import {exercises, guideLimit, indexStudies, readGuide} from '../src/field-guide.mjs';

const row = {
  n: 7, id: 'a_bcdef-ijk', title: 'Window crossing', channel: 'Independent crew',
  length: '1:03', tags: ['T3 Code', 'staging'], technique: 'Is the café sign visible?',
  application: 'Test the first frame.', caution: 'Check the walkthrough.',
  moments: [[0, 'Look at the door.'], [62, 'Check the silhouette.']],
  draft: 'Keep the camera still while I step forward.',
  pair: [['Production','Producer / Coordinator'], ['Post','Editor']],
  links: [['https://example.invalid/private','Private file contents','']]
};
const guide = (...records) => `<!doctype html><img src="https://example.invalid/beacon">
<script>
const studies=${JSON.stringify(records)}, themes=[];
globalThis.intrusion = true;
</script>`;

test('field guide accepts only study data and finds exact numbers, crafts and timed observations', () => {
  const [parsed] = readGuide(guide(row).replaceAll('\n','\r\n'));
  assert.deepEqual(parsed.names, ['Producer','Editor']);
  assert.equal('links' in parsed, false);
  assert.equal(globalThis.intrusion, undefined);
  const find = indexStudies([parsed, ...exercises]);
  for (const term of ['#07', 'producer t3', 'cafe silhouette', 'staging DOOR']) assert.deepEqual(find(term), [parsed]);
  assert.deepEqual(find('#70'), []);
  for (const item of exercises) {
    assert.equal(new Set(item.names).size, 2);
    assert.ok(item.names.every(name => specialistNamed(name)?.focus), item.title);
  }
  for (const bad of [guide(), guide(row, row), guide(row, {...row, n: 8}), guide(row) + '\n' + guide(row),
    'x'.repeat(guideLimit + 1), guide(row).replace('studies=', 'studies=alert(1)+')]) {
    assert.throws(() => readGuide(bad));
  }
  for (const change of [{n: 1.1}, {id: 'bad/external'}, {draft: ''}, {draft: 'a'.repeat(601)},
    {application: 'hidden\u202e'}, {pair: [row.pair[0], ['x','Producer']]}, {moments: [[63, 'At end']]},
    {moments: [[5, 'A'], [5, 'B']]}, {moments: [[null, 'wrong']]}]) {
    assert.throws(() => readGuide(guide(row, {...row, n: 8, id: 'anyone-else', ...change})));
  }
});

const chrome = process.env.GAMEBRAIN_TEST_CHROMIUM;
async function fixture(t, mode) {
  const {chromium} = await import('playwright-core');
  const runner = {validateTask() {}, listAgents: async () => [specialistConsultant]};
  const {p, origin, accessKey, store} = await studio(t, {runner});
  if (mode) store.missions.saveScope(p, {workspace: tmpdir(), mode, agentIds:[specialistConsultant.id], actions:['plan']});
  const browser = await chromium.launch({executablePath: chrome});
  t.after(() => browser.close());
  const page = await browser.newPage({viewport:{width:375, height:812}});
  page.setDefaultTimeout(6500);
  const errors = [], writes = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.request.post(origin + '/studio/sign-in', {form:{key: accessKey}, headers:{Origin: origin}});
  page.on('request', r => {
    if (r.method() !== 'GET' || new URL(r.url()).origin !== origin) writes.push(new URL(r.url()).pathname);
  });
  const base = origin + '/studio/projects/' + p;
  await page.goto(base + '/canvas');
  const dialog = page.getByRole('dialog', {name:'Field guide'});
  const search = dialog.getByRole('searchbox');
  const box = page.locator('#lc-text');
  const open = page.locator('[data-field-guide]');
  const load = async body => {
    const files = dialog.locator('[data-files]');
    if (!await files.evaluate(el => el.open)) await files.locator('summary').click();
    await files.locator('input').setInputFiles({name:'guide.html',mimeType:'text/html',buffer:Buffer.from(body)});
  };
  return {page, p, store, base, dialog, search, box, open, load, errors, writes};
}

test('a private lesson becomes just the reviewed question and real crew on Canvas', {skip:!chrome}, async t => {
  const {page,p,store,dialog,search,box,open,load,errors,writes} = await fixture(t,'mission');
  await page.getByRole('button',{name:'Open Studio guide'}).click();
  await page.locator('.gb-ask summary').click();
  await page.locator('.gb-ask button[aria-haspopup=dialog]').click();
  await search.waitFor();
  await load(guide({...row, title:'<img src="https://example.invalid/injected">', draft:'Unreviewed draft',
    pair:[['Art','Cartoon Performance Animator'],['Film','Continuity Editor']]}));
  await dialog.getByText('Playlist guide · 1 study').waitFor();
  assert.match(await dialog.locator('h3').textContent(), /<img/u);
  assert.equal(await dialog.locator('img, script, iframe').count(), 0);
  await dialog.locator('[data-watch] summary').click();
  assert.equal(await dialog.getByRole('link').last().getAttribute('href'), 'https://www.youtube.com/watch?v=a_bcdef-ijk&t=62s');
  const draft = dialog.getByRole('textbox', {name:'Question for this project'});
  await draft.fill('Propose two poses. Which hand holds the weight?');
  await search.fill('no matches in this library');
  assert.equal(await draft.isVisible(), false);
  await search.fill('#7');
  await search.press('Enter');
  assert.equal(await draft.inputValue(), 'Propose two poses. Which hand holds the weight?');
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  await dialog.getByText('Draft and review crew').click();
  const names = await page.locator('.lc-picker[open] [data-member]:checked').evaluateAll(nodes => nodes.map(n => n.dataset.member).sort());
  assert.deepEqual(names, ['cartoon-performance-animator','continuity-editor']);
  await page.locator('[data-apply]').click();
  await open.click();
  await dialog.getByText('Draft and review crew').click();
  assert.match(await dialog.getByRole('alert').textContent(), /current Canvas draft/);
  await page.keyboard.press('Escape');
  assert.equal(await box.inputValue(), 'Propose two poses. Which hand holds the weight?');
  assert.equal(store.missions.list(p).length, 0);
  assert.deepEqual(writes, []);
  await page.locator('[data-send]').click();
  await page.getByText('Review mission ↗').first().waitFor();
  const [mission] = store.missions.list(p);
  assert.equal(mission.state, 'draft');
  const {tasks,goal} = store.missions.details(p,mission.id);
  assert.deepEqual(tasks.map(task => task.specialist).sort(), ['Cartoon Performance Animator','Continuity Editor']);
  assert.equal(goal, 'Propose two poses. Which hand holds the weight?');
  assert.doesNotMatch(JSON.stringify({tasks,mission}), /Unreviewed draft|Independent crew|Private file contents|example.invalid|café sign/u);
  assert.deepEqual(writes, ['/studio/projects/' + p + '/canvas']);
  assert.deepEqual(errors, []);
});

test('lesson shelf is keyboard usable without a provider and an invalid replacement cannot lose a draft', {skip:!chrome}, async t => {
  const {page,dialog,search,box,open,load,errors,writes} = await fixture(t);
  await open.press('Enter');
  await search.waitFor();
  await search.press('Tab');
  const entries = dialog.getByRole('toolbar');
  await page.keyboard.press('End');
  assert.equal(await entries.locator('button:focus').textContent(), exercises.at(-1).title);
  await page.keyboard.press('Enter');
  assert.equal(await dialog.locator('h3:focus').textContent(), exercises.at(-1).title);
  const editor = dialog.getByRole('textbox', {name:'Question for this project'});
  await editor.fill('My question about the tool.');
  await load('<html>wrong file</html>');
  await dialog.getByText(/intact GameBrain/).waitFor();
  assert.equal(await editor.inputValue(), 'My question about the tool.');
  await load(guide(row));
  await dialog.getByText('Playlist guide · 1 study').click();
  await dialog.getByText('Remove from tab').click();
  await search.fill('tool earns');
  assert.equal(await editor.inputValue(), 'My question about the tool.');
  await dialog.getByText('Move draft to Canvas').click();
  assert.equal(await box.inputValue(), 'My question about the tool.');
  assert.ok(await box.evaluate(node => node === document.activeElement));
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
});

test('automatic mode still requires Send and preserves the existing recipients', {skip:!chrome}, async t => {
  const {page,p,store,base,dialog,open,load,writes,errors} = await fixture(t, 'yolo');
  await page.setViewportSize({width:1280,height:800});
  await page.goto(base + '/canvas#field-guide');
  await load(guide({...row, pair:[['Crew','Unknown role'],['Post','Editor']]}));
  await dialog.getByText('Playlist guide · 1 study').waitFor();
  await dialog.getByText('Draft and review crew').click();
  assert.match(await dialog.getByRole('alert').textContent(), /unavailable/u);
  await dialog.getByRole('searchbox').fill('cartoon');
  await dialog.getByText('Draft and review crew').click();
  await page.locator('[data-apply]').click();
  await page.locator('#lc-text').clear();
  const saved = await page.locator('[data-selected]').textContent();
  assert.match(saved, /Cartoon Performance Animator/);
  await open.click();
  await dialog.getByRole('searchbox').fill('trailer');
  await dialog.getByText('Draft and review crew').click();
  assert.match(await dialog.getByRole('alert').textContent(), /recipients/);
  assert.equal(await page.locator('[data-selected]').textContent(), saved);
  assert.equal(store.missions.list(p).length, 0);
  assert.deepEqual(writes, []);
  assert.deepEqual(errors, []);
});
