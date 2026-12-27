import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { liveCanvasFeed } from '../src/live-canvas-page.mjs';
import { createStudioServer } from '../src/studio-server.mjs';
import { openStudio } from '../src/studio-store.mjs';

async function instance(t) {
  const store = openStudio(':memory:');
  const accessKey = randomUUID();
  const server = createStudioServer({ store, accessKey, runner: {} }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
    store.close();
  });
  const projects = ['film', 'game'].map(media => '/studio/projects/' + store.createProject({
    title: media === 'film' ? 'Last train' : 'Turn back', media, creator: 'Studio', description: 'A rehearsal'
  }));
  return {origin: 'http://127.0.0.1:' + server.address().port, accessKey, projects};
}

test('the shared shell permits the exact guide script on otherwise script-free pages', async t => {
  const {origin} = await instance(t);
  const script = await fetch(origin + '/studio-guide.js');
  assert.equal(script.headers.get('cross-origin-resource-policy'), 'same-origin');
  const hash = 'sha256-' + createHash('sha256').update(await script.bytes()).digest('base64');
  for (const path of ['/', '/community', '/studio/sign-in']) {
    const response = await fetch(origin + path);
    const markup = await response.text();
    assert.ok(markup.includes('integrity="' + hash + '"'));
    const policy = response.headers.get('content-security-policy');
    assert.equal(policy.split('; ').find(p => p.startsWith('script-src ')), "script-src '" + hash + "'");
    assert.ok(policy.includes("default-src 'none'"));
  }
});

test('local teaching respects drafts, keyboard focus, small screens and subscription boundaries',
  {skip: !process.env.GAMEBRAIN_TEST_CHROMIUM, timeout: 45000}, async t => {
    const {origin, accessKey, projects} = await instance(t);
    const {chromium} = await import('playwright-core');
    const browser = await chromium.launch({executablePath: process.env.GAMEBRAIN_TEST_CHROMIUM, chromiumSandbox: true});
    t.after(() => browser.close());
    const page = await browser.newPage({viewport: {width: 360, height: 740}, reducedMotion: 'reduce'});
    page.setDefaultTimeout(4000);
    await page.goto(origin+'/studio/sign-in');
    await page.getByRole('button',{name:'Studio sign-in guide'}).click();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('button',{name:'Open Studio'}).count(),1);
    await page.request.post(origin + '/studio/sign-in', {form: {key: accessKey}, headers: {origin}, maxRedirects: 0});
    const failures = [];
    page.on('pageerror', e => failures.push(e.message));
    await page.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
      failures.push(request.method());
      return route.abort();
    });
    const open = page.getByRole('button', {name: 'Open Studio guide'});
    const panel = page.locator('.gb-tutor');
    const act = name => panel.getByRole('button', {name, exact: true}).click();
    const visit = async path => {
      await page.goto(origin + path);
      await open.waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, path);
    };
    for (const path of ['/', '/community', '/studio', '/studio/idea', '/studio/idea/video',
      '/studio/library', projects[0], projects[0] + '/team', projects[0] + '/providers']) {
      await visit(path);
      await open.click();
      assert.ok(await panel.isVisible());
      assert.ok(await panel.evaluate(node => node.scrollWidth <= node.clientWidth));
      await page.keyboard.press('Escape');
      assert.ok(await open.evaluate(node => node === document.activeElement));
    }
    await open.click();
    await act('Hide floating guide');
    await visit('/studio/idea/video');
    assert.equal(await open.getAttribute('data-dock'), 'off');
    const brief = page.locator('main textarea[name=brief]').first();
    await brief.fill('Wait for the green signal.');
    await open.click();
    await act('Float guide');
    await open.click();
    await act('Show me where');
    assert.ok(await brief.evaluate(node => node === document.activeElement));
    assert.equal(await brief.inputValue(), 'Wait for the green signal.');
    for (const [i, project] of projects.entries()) {
      await page.setViewportSize({width: i ? 1280 : 320, height: i ? 820 : 640});
      await visit(project + '/canvas');
      const note = page.locator('#lc-text');
      await open.click();
      assert.match(await panel.locator('h2').innerText(), i ? /player/iu : /shots/iu);
      if (i) {
        await act('Move left');
        assert.equal(await open.getAttribute('data-dock'), 'left');
      }
      await panel.locator('summary').click();
      const question = panel.getByRole('searchbox');
      await question.fill('How can I use Claude?');
      await act('Find a working client');
      assert.match(await panel.locator('.gb-tip').innerText(), /Antigravity/);
      await panel.locator('summary').click();
      const text = 'Can the editor explain the cut? <b>Just a question</b>';
      await question.fill(text);
      await act('Use my question as the team draft');
      await act('Move draft to Canvas');
      assert.equal(await note.inputValue(), text);
      assert.ok(await note.evaluate(node => node === document.activeElement));
      await open.click();
      await panel.locator('textarea').fill('Another thought');
      await act('Move draft to Canvas');
      assert.match(await panel.getByRole('status').innerText(), /unchanged/);
      assert.equal(await note.inputValue(), text);
      await page.keyboard.press('Escape');
      await note.fill('');
    }
    // Simulate the observed Editor response in an isolated, narrow Canvas.
    await page.setViewportSize({width: 320, height: 690});
    await page.evaluate(() => localStorage.removeItem('gamebrain.guide.v1'));
    const recent = [{id: 'check', kind: 'handoff', author: 'Editor',
      created_at: '2026-12-20T12:00:00Z', body: 'Sound cue enters at frame 45 (0:09), timed with hand movement.'}];
    const {posts} = liveCanvasFeed('studio', {recent}, [], {});
    // The isolated reply is fixed for this layout check. A poll with an
    // unchanged ETag has no JSON body and must not replace our fixture.
    await page.route('**/canvas/feed*', route => route.fulfill({status: 304}));
    await visit(projects[0] + '/canvas');
    await page.locator('[data-posts]').evaluate((node, html) => { node.innerHTML = html; }, posts);
    await page.locator('.lc-frame-check summary').click();
    assert.ok(await page.locator('.lc-frame-check').evaluate(node => node.clientWidth >= node.scrollWidth));
    await page.waitForFunction(() => {
      const guide = document.querySelector('.gb-coach').getBoundingClientRect();
      const controls = document.querySelectorAll('.lc-frame-check table, [data-compose] a, #lc-text');
      return [...controls].every(el => {
        const box = el.getBoundingClientRect();
        return box.left >= guide.right || box.right <= guide.left || box.top >= guide.bottom || box.bottom <= guide.top;
      });
    });
    // Changing a scene to play mode can cover all eight docking points
    // without a scroll, a focus change or a viewport resize.
    await visit('/studio');
    const preference = await page.evaluate(() => localStorage.getItem('gamebrain.guide.v1'));
    for (const [width,height] of [[320,640],[360,740],[375,812],[320,690]]) {
      await page.setViewportSize({width,height});
      await page.waitForFunction(() => {
        const guide = document.querySelector('.gb-coach');
        const box = guide.getBoundingClientRect();
        return guide.dataset.dock !== 'off' && box.top >= 0 && box.bottom <= innerHeight &&
          [...document.querySelectorAll('.studio-entry a, .idea-start button, #idea-note, #idea-brief')].every(control => {
            const r = control.getBoundingClientRect();
            return box.left >= r.right || box.right <= r.left || box.top >= r.bottom || box.bottom <= r.top;
          });
      });
    }
    const dock = await open.getAttribute('data-dock');
    assert.notEqual(dock, 'off');
    const headerHeight = () => page.locator('.site-header').evaluate(node => node.offsetHeight);
    const originalHeight = await headerHeight();
    await page.locator('main').evaluate(node => {
      const game = document.createElement('iframe');
      game.id = 'full-player';
      Object.assign(game.style, {position:'fixed',inset:'0',width:'100vw',height:'100vh'});
      node.append(game);
    });
    await page.locator('body > .gb-coach[data-dock=off]').waitFor({state:'attached'});
    assert.equal(await headerHeight(), originalHeight);
    assert.equal(await page.evaluate(() => localStorage.getItem('gamebrain.guide.v1')), preference);
    await page.locator('#full-player').evaluate(node => node.remove());
    await page.locator('.gb-coach[data-dock=' + dock + ']').waitFor();
    assert.equal(await headerHeight(), originalHeight);
    assert.deepEqual(failures, []);
  });
