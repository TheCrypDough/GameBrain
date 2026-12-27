import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isAbsolute } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { isDeepStrictEqual } from 'node:util';
import { createLocalWorker } from './local-worker.mjs';
import { checkPlayerStep, playAsAgent } from './agent-playtest.mjs';
import { inspectCanvas, verifyCanvasInput } from './canvas-player.mjs';
import { browserQaAccessibleTarget, browserQaPixel, browserQaStep } from './browser-qa-plan.mjs';
import { checkPlayableFilm } from './playable-film-checks.mjs';
import { readStory } from './story-game.mjs';
import { storyChecks } from './story-playtest.mjs';
import { courierChecks, courierVersion } from './sky-courier.mjs';
import { serveRehearsal, webBuildFingerprint } from './web-build.mjs';
import { rehearsalEntry } from './game-cinematics.mjs';
import { eventRoute, returnSummary } from './cinematic-check.mjs';
import { retestPlan } from './return-retest.mjs';

const profiles = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
};
const timeout = 3500;

async function servePlaytest(webBuilds, build, eventName) {
  const rehearsal = eventName && await rehearsalEntry(webBuilds, build);
  const prefix = `/${randomBytes(18).toString('base64url')}/`;
  const assetPrefix = `${prefix}game/`;
  const shell = `${prefix}play`;
  let origin;
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD'].includes(request.method) || request.headers.host !== `127.0.0.1:${server.address()?.port}`) {
      return response.writeHead(404).end();
    }
    try {
      const url = new URL(request.url, origin);
      if (url.origin !== origin) return response.writeHead(404).end();
      if (url.pathname === shell) {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; frame-src 'self'; style-src 'unsafe-inline'" });
        return response.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
          <style>html,body,iframe{margin:0;width:100%;height:100%;border:0}iframe{display:block}</style>
          <iframe title="Private browser playtest" sandbox="allow-scripts allow-pointer-lock" src="${assetPrefix}"></iframe>`);
      }
      if (rehearsal && (url.pathname === assetPrefix || url.pathname === assetPrefix + 'index.html')) {
        return serveRehearsal(request, response, rehearsal, origin, assetPrefix);
      }
      if (url.pathname.startsWith(assetPrefix)) return await webBuilds.serve(request, response, build, url.pathname.slice(assetPrefix.length), origin, assetPrefix);
      return response.writeHead(404).end();
    } catch (error) {
      if (response.headersSent || response.destroyed) return response.destroy();
      return response.writeHead(error.status === 409 ? 409 : 404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, shell: origin + shell, assets: origin + assetPrefix, eventName,
    async stop() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    } };
}

function stepTarget(frame, step) {
  const target = browserQaAccessibleTarget(step.selector);
  return target?.role ? frame.getByRole(target.role, { name: target.name, exact: true })
    : target?.text ? frame.getByText(target.text, { exact: true }) : frame.locator(`css=${step.selector}`);
}

async function runStep(frame, step, guard) {
  if (step.playerCheck) {
    await checkPlayerStep(frame, step, guard);
    if (step.operation === 'expect text') return;
  }
  const locator = stepTarget(frame, step);
  const options = { timeout };
  switch (step.operation) {
    case 'click':
    case 'tap': {
      const [x, y] = step.value?.split(',').map(Number) ?? [];
      guard?.();
      await locator[step.operation](x === undefined ? options : { ...options, position: { x, y } });
      break;
    }
    case 'press':
      if (step.canvasCheck && !await locator.evaluate(el => el === document.activeElement, undefined, options)) {
        throw new Error('The canvas lost keyboard focus.');
      }
      guard?.();
      await locator.press(step.value, options);
      break;
    case 'select': await locator.selectOption(step.value, options); break;
    case 'expect visible': await locator.waitFor({ ...options, state: 'visible' }); break;
    case 'expect hidden': await locator.waitFor({ ...options, state: 'hidden' }); break;
    default:
      await (await frame.waitForFunction(({ operation, selector, value }) => {
        const matches = document.querySelectorAll(selector);
        if (matches.length !== 1) return false;
        const element = matches[0];
        return operation === 'expect value' ? element.value === value : element.textContent.trim() === value;
      }, step, options)).dispose();
  }
}

async function usePlaytest(chromium, executable, origin, profile, use, observeLog) {
  const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true, timeout: 15_000 });
  try {
    const context = await browser.newContext({ ...profiles[profile], serviceWorkers: 'block', acceptDownloads: false });
    await context.route('**/*', route => {
      const target = route.request().url();
      return target === origin.shell || target.startsWith(origin.assets) ? route.continue() : route.abort();
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    // Mark the actual input, not the start of Playwright's wait for the
    // control. The frame posts these markers and its calls in dispatch order.
    if (origin.eventName || origin.sceneUrl) await page.addInitScript(({ name, sceneUrl }) => {
      if (window !== top) {
        if (window.parent !== top) return;
        // The saved player owns the exit reason. Observe an actual playback
        // event from its packaged file, without replacing any game methods.
        if (sceneUrl) {
          const scene = window.qaScene = { inputs: 0 };
          window.addEventListener('playing', event => {
            const video = event.target;
            if (!event.isTrusted || scene.started || !video.matches?.('#gb-cinematic[open] video')) return;
            scene.started = true;
            scene.input = scene.inputs;
            scene.event = video.closest('#gb-cinematic').dataset.gbEvent;
            if (video.currentSrc !== sceneUrl || !window.GameBrainCinematics?.active) return;
            scene.matched = true;
            video.addEventListener('ended', end => { if (end.isTrusted) scene.ended = true; }, true);
            window.GameBrainCinematics.finished.then(reason => { scene.exit = reason; });
          }, true);
        }
        for (const type of ['pointerdown', 'keydown', 'input']) {
          window.addEventListener(type, event => {
            if (window.pendingQaInput !== type || (!event.isTrusted && type !== 'input')) return;
            window.pendingQaInput = null;
            if (sceneUrl) window.qaScene.inputs++;
            else parent.postMessage({ type: 'gamebrain:input' }, location.origin);
          }, true);
        }
        return;
      }
      if (!name) return;
      window.gameInput = 0;
      window.addEventListener('message', event => {
        if (event.origin !== 'null' || event.source !== document.querySelector('iframe')?.contentWindow) return;
        if (event.data?.type === 'gamebrain:input') window.gameInput++;
        if (event.data?.type === 'gamebrain:rehearsal' && event.data.name === name) {
          window.firstEventInput ??= window.gameInput;
        }
      });
    }, { name: origin.eventName, sceneUrl: origin.sceneUrl });
    const errors = [];
    page.on('pageerror', error => { if (errors.length < 4) errors.push(error.message.slice(0, 200)); });
    if (observeLog) page.on('console', observeLog);
    const [gameResponse, opening] = await Promise.all([
      page.waitForResponse(response => response.url() === origin.assets && response.request().isNavigationRequest(), { timeout: 15_000 }),
      page.goto(origin.shell, { timeout: 15_000 })
    ]);
    const frame = page.frames().find(candidate => candidate.parentFrame() === page.mainFrame() && candidate.url() === origin.assets);
    if (!opening?.ok() || !gameResponse.ok() || !frame) throw new Error('The saved browser revision did not open in the playtest frame.');
    return await use({ frame, page, errors, browserVersion: browser.version() });
  } finally {
    await browser.close();
  }
}

async function inspectControls(frame, profile) {
  const abort = new AbortController();
  try {
    return await Promise.race([
      scanControls(frame, profile === 'phone'),
      wait(timeout, null, { signal: abort.signal }).then(() => { throw new Error('The browser control inspection did not finish.'); })
    ]);
  } finally {
    abort.abort();
  }
}

async function scanControls(frame, useTouch) {
  const interactive = 'button, [role="button"], a[href], select, canvas, input[type="range"], input[type="checkbox"], input[type="radio"]';
  const query = ':is(' + interactive + ', output, [role="status"]):not([id])';
  const candidates = await frame.evaluate(({ useTouch, interactive, query }) => {
    // Scan separately so a crowd of anonymous controls cannot displace existing ID targets.
    const elements = Array.from(document.querySelectorAll(query)).slice(0, 256);
    const identified = Array.from(document.querySelectorAll('[id]')).slice(0, 256).filter(element =>
      /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/.test(element.id) && document.querySelectorAll('#' + element.id).length === 1);
    const prioritizeInputs = group => [...group.filter(el => el.matches(interactive)), ...group.filter(el => !el.matches(interactive))];
    const ordered = [...prioritizeInputs(identified), ...prioritizeInputs(elements)].filter(element =>
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) &&
      !element.matches('input:not([type="range"], [type="checkbox"], [type="radio"]), textarea, iframe, script, style'));
    const unique = (element, selector) => element.matches(selector) && document.querySelectorAll(selector).length === 1;
    function describe(element) {
      const operations = ['expect visible'];
      const text = element.innerText?.trim().slice(0, 120);
      const label = (element.getAttribute('aria-label') || element.labels?.[0]?.innerText)?.trim().slice(0, 100);
      const kind = element.tagName.toLowerCase();
      const role = element.getAttribute('role')?.trim().slice(0, 40);
      let selector = element.id && '#' + element.id;
      let index;
      if (!selector) {
        selector = ['canvas', 'output', '[role="status"]'].find(css => unique(element, css));
        if (!selector) {
          const type = role === 'button' ? 'button' : ({ button: 'button', a: 'link', select: 'combobox',
            input: element.type === 'range' ? 'slider' : element.type })[kind];
          const name = (label || (['button', 'link'].includes(type) && text) || '').replace(/\s+/g, ' ').trim();
          if (!type || !name || name.length > 100 || /["\\\u0000-\u001f\u007f]|>>| \| /.test(name)) return;
          selector = 'role=' + type + '[name="' + name + '"]';
          index = elements.indexOf(element);
        }
      }
      // Named locators support inputs and visibility. The exact text/value checks use CSS.
      if (index === undefined && (text || element.matches('output, [role="status"]'))) operations.push('expect text');
      const select = kind === 'select';
      const value = (select || element.matches('input[type="range"]')) ? element.value.slice(0, 120) : undefined;
      if (value !== undefined && index === undefined) operations.push('expect value');
      const options = select ? [...element.options].filter(option => !option.disabled && option.value.trim() &&
        option.value.length <= 100 && !/[\u0000-\u001f\u007f]/.test(option.value)).slice(0, 16)
        .map(option => ({ value: option.value, label: option.text.trim().slice(0, 100) })) : undefined;
      if (!element.matches(':disabled, [aria-disabled="true"]') && element.matches(interactive)) {
        if (select) {
          if (options.length) operations.push('select');
        } else {
          operations.push('click', 'press');
          if (useTouch) operations.push('tap');
        }
      }
      return { index, selector, kind, operations,
        ...(label && { label }), ...(role && { role }), ...(text && { text }), ...(value !== undefined && { value }), ...(options && { options }) };
    }
    const controls = [];
    for (const element of ordered) {
      const control = describe(element);
      if (control) controls.push(control);
      if (controls.length === 48) break;
    }
    return controls;
  }, { useTouch, interactive, query });
  const controls = [];
  let size = 0;
  for (const { index, ...item } of candidates) {
    // Verify the actual playback locator, including ambiguity outside the bounded scan.
    // The DOM position is only for inspection. Never replay by position.
    if (index !== undefined) {
      const target = browserQaAccessibleTarget(item.selector);
      if (!target?.role || !await frame.getByRole(target.role, { name: target.name, exact: true }).evaluateAll(
        (matches, { query, index }) => matches.length === 1 && matches[0] === document.querySelectorAll(query)[index],
        { query, index })) continue;
    }
    const control = { number: controls.length + 1, ...item };
    size += Buffer.byteLength(JSON.stringify(control));
    if (size > 8000) break;
    controls.push(control);
    if (controls.length === 24) break;
  }
  return controls;
}

async function waitForLog(logs, expected) {
  const until = performance.now() + 10_000;
  do {
    const index = logs.indexOf(expected);
    if (index !== -1) {
      logs.splice(0, index + 1);
      return true;
    }
    await wait(50);
  } while (performance.now() < until);
  return false;
}

async function checkCanvasPixel(frame, page, step, sampleOnce = false) {
  const point = browserQaPixel(step.value);
  const canvas = frame.locator(`css=${step.selector}`).and(frame.locator('canvas'));
  const viewport = page.viewportSize();
  const until = performance.now() + timeout;
  let color;
  do {
    const remaining = Math.max(1, Math.ceil(until - performance.now()));
    const box = await canvas.boundingBox({ timeout: remaining }).catch(() => null);
    if (box && point.x < box.width && point.y < box.height) {
      const x = Math.floor(box.x + point.x);
      const y = Math.floor(box.y + point.y);
      if (x >= 0 && y >= 0 && x < viewport.width && y < viewport.height) {
        const screenshotTime = Math.max(1, Math.ceil(until - performance.now()));
        const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 }, scale: 'css', timeout: screenshotTime })
          .catch(() => null);
        if (!png) break;
        // Decode the browser's screenshot in the trusted outer page, not in the game frame.
        const channels = await page.evaluate(async encoded => {
          const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const context = new OffscreenCanvas(1, 1).getContext('2d');
          context.drawImage(bitmap, 0, 0);
          bitmap.close();
          return Array.from(context.getImageData(0, 0, 1, 1).data.slice(0, 3));
        }, png.toString('base64'));
        color = '#' + channels.map(channel => channel.toString(16).padStart(2, '0')).join('');
        if (channels.every((channel, index) => Math.abs(channel - point.channels[index]) <= point.tolerance)) {
          return { matched: true, color };
        }
      }
    }
    if (sampleOnce) break;
    await wait(100);
  } while (performance.now() < until);
  return { matched: false, color };
}

function observeGameLogs(origin, expectedLogs, logs) {
  return expectedLogs.size ? message => {
    if (!['log', 'info'].includes(message.type()) || !message.location().url.startsWith(origin.assets)) return;
    const text = message.text().trim();
    if (expectedLogs.has(text)) {
      if (logs.length >= 128) logs.shift();
      logs.push(text);
    }
  } : undefined;
}

// A tap can scroll its target into view. Measure before tapping to catch initially unreachable controls.
async function touchProblem(frame, page, selector) {
  const control = frame.locator(`css=${selector}`);
  await control.waitFor({ state: 'visible', timeout });
  const box = await control.boundingBox({ timeout });
  if (!box) return { message: 'The touch target is hidden.' };
  const { width, height } = page.viewportSize();
  if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) {
    return { kind: 'overflow', message: `The control is outside the ${width} × ${height} screen. Fit all controls without scrolling.` };
  }
  if (box.width < 44 || box.height < 44) {
    return { kind: 'size', message: `The control measures ${Math.floor(box.width)} × ${Math.floor(box.height)} CSS pixels. Give touch controls at least 44 × 44 pixels.` };
  }
  const reachable = await control.evaluate(node => {
    const rect = node.getBoundingClientRect();
    return node.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
  }, undefined, { timeout });
  return reachable ? undefined : { message: 'The center of the touch target is covered or does not receive input.' };
}

async function checkExit(frame, inputs, { skip, profile, event, sharedFile }, guard) {
  await frame.waitForFunction(() => window.qaScene?.started, undefined, { timeout: 6000 });
  const reported = await frame.evaluate(() => window.qaScene.event);
  if (reported === undefined && sharedFile) return 'This older player cannot identify repeated shots. Save a new cinematic revision.';
  if (reported !== undefined && reported !== event) return 'The video started at a different game event. Check the trigger in the saved build.';
  if (!await frame.evaluate(count => window.qaScene.matched && window.qaScene.input === count, inputs)) {
    return 'The wrong scene played or it started before the last move.';
  }
  guard();
  if (skip) await frame.locator('#gb-cinematic[open] #gb-skip')[profile === 'phone' ? 'tap' : 'click']({ timeout });
  await frame.waitForFunction(() => !!window.qaScene.exit, undefined, { timeout: skip ? timeout : 65_000 });
  const exit = await frame.evaluate(() => {
    const { exit, ended } = window.qaScene;
    if (window.GameBrainCinematics.active || document.getElementById('gb-cinematic')) return;
    return exit === 'ended' && ended ? 'watch' : exit === 'skipped' && !ended ? 'skip' : undefined;
  });
  if (exit !== (skip ? 'skip' : 'watch')) return 'The player did not confirm this exit. Check media playback and the Skip control.';
}

// Sample after the control becomes available. Focus changes and delayed
// updates during the return to play should not earn a pass for the first move.
async function beforeMove(frame, page, { action, expected }) {
  const control = stepTarget(frame, action);
  if (action.operation === 'press') await control.focus({ timeout });
  else if (action.operation === 'select') await control.waitFor({ state: 'visible', timeout });
  else await control[action.operation]({ trial: true, timeout });
  if (expected.operation === 'expect pixel') {
    const sample = await checkCanvasPixel(frame, page, expected, true);
    if (!sample.color) return 'The check point was outside the visible canvas after playback.';
    if (!sample.matched) return;
  } else if (!await stepTarget(frame, expected).isVisible()) return;
  return 'The expected result was already visible. Choose a change caused by the first move.';
}

// A freshly shown sandbox can be visible before Chromium routes touch
// input into it. Wait once in the outer page before the first tap. A
// repeated tap could spend an item or commit a second story decision.
export async function readyForTouch(page) {
  const state = await page.evaluateHandle(() => ({}));
  try {
    const ready = await page.waitForFunction(sample => {
      const frame = document.querySelector('iframe');
      const box = frame.getBoundingClientRect();
      const key = [box.left, box.top, box.width, box.height].join(',');
      if (!box.width || !box.height || document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== frame) {
        sample.box = null;
        return false;
      }
      if (sample.box !== key) {
        sample.box = key;
        sample.since = performance.now();
        return false;
      }
      // Short intervals (120 ms) still dropped touches in repeated cold
      // launches on Linux. Measure from the last change in the shell.
      return performance.now() - sample.since >= 550;
    }, state, { timeout });
    await ready.dispose();
  } finally {
    await state.dispose();
  }
}

async function playtest(chromium, executable, origin, plan, footage, guard) {
  const expectedLogs = new Set(plan.steps.filter(step => step.operation === 'expect log').map(step => step.value));
  const logs = [];
  return usePlaytest(chromium, executable, origin, plan.profile, async ({ frame, page, errors, browserVersion }) => {
    // Overlap stabilization with startup checks and recording. Keep the
    // opening observable, even if the first assertion ends the test.
    const touchReady = plan.profile === 'phone' && plan.steps.some(step => step.operation === 'tap')
      ? readyForTouch(page).then(() => true, () => false) : null;
    let passed = 0;
    let recording = plan.record && await footage?.capture(page).catch(() => null);
    let capture, inputs = 0;
    const hold = ms => recording && inputs ? recording.hold(ms) : wait(ms);
    let observedText, observedOption, layoutProblem, layoutIssue, sceneProblem;
    const pixels = [];
    for (const step of plan.steps) {
      guard?.();
      try {
        if (step.operation === 'expect exit') {
          sceneProblem = await checkExit(frame, inputs, plan.cinematicReturn, guard);
          if (sceneProblem) break;
        } else if (step.operation === 'expect touch') {
          const problem = await touchProblem(frame, page, step.selector);
          layoutProblem = problem?.message;
          layoutIssue = problem?.kind;
          if (layoutProblem) break;
        } else if (step.operation === 'expect log') {
          if (!await waitForLog(logs, step.value)) break;
        } else if (step.operation === 'expect event') {
          if (origin.eventName !== step.value) break;
          await page.waitForFunction(() => window.firstEventInput !== undefined, undefined, { timeout });
          if (await page.evaluate(() => window.firstEventInput) !== inputs) break;
        } else if (step.operation === 'expect pixel') {
          const result = await checkCanvasPixel(frame, page, step);
          if (result.color) pixels.push({ step: passed + 1, color: result.color });
          if (!result.matched) break;
        } else {
          if (!step.operation.startsWith('expect ')) {
            if (step.operation === 'tap' && touchReady && !await touchReady) break;
            if (step === plan.cinematicReturn?.action) {
              sceneProblem = await beforeMove(frame, page, plan.cinematicReturn);
              if (sceneProblem) break;
            }
            if (plan.record && (!plan.opening || inputs < 2)) await hold(plan.pauseMs ?? 700);
            if (plan.opening && inputs === 1 && recording) {
              // Stop before the second move, then finish testing the remaining decisions off camera.
              capture = await recording.stop().catch(() => null);
              recording = null;
            }
            inputs++;
            if (origin.eventName || origin.sceneUrl) await frame.evaluate(operation => {
              window.pendingQaInput = operation === 'press' ? 'keydown' : operation === 'select' ? 'input' : 'pointerdown';
            }, step.operation);
            logs.length = 0;
          }
          if (step.canvasCheck) await verifyCanvasInput({ frame, page }, step, guard);
          await runStep(frame, step, guard);
          if (step === plan.cinematicReturn?.action && await frame.evaluate(() => window.qaScene.inputs) !== inputs) {
            sceneProblem = 'The game did not receive the expected input after playback.';
            break;
          }
        }
      } catch {
        guard?.();
        if (step.operation === 'expect touch') layoutProblem = 'No single visible control matched the touch target.';
        if (step.operation === 'expect text' && !step.playerCheck) {
          const actual = await frame.locator(`css=${step.selector}`).textContent({ timeout: 300 }).catch(() => null);
          if (actual !== null) observedText = actual.trim().slice(0, 160);
        }
        if (step.operation === 'expect value' && !step.playerCheck) {
          // Report the visible selection only. Never capture typed field values.
          const selected = await frame.locator(`css=${step.selector}`).evaluate(el =>
            el instanceof HTMLSelectElement && !el.multiple && el.getClientRects().length && el.selectedOptions.length
              ? el.selectedOptions[0].label.trim().slice(0, 120) : null, undefined, { timeout: 300 }).catch(() => null);
          if (selected) observedOption = selected;
        }
        break;
      }
      passed++;
      if (errors.length) break;
    }
    if (plan.record && !plan.opening && passed === plan.steps.length && !errors.length) await hold(Math.max(1100, plan.pauseMs ?? 700));
    if (recording) capture = await recording.stop().catch(() => null);
    const screenshot = await page.screenshot({ type: 'png', timeout: 5000 });
    return { outcome: passed === plan.steps.length && !errors.length ? 'passed' : 'failed', passed,
      capture, ...(sceneProblem && { sceneProblem }),
      total: plan.steps.length, errors, browserVersion, screenshot, ...(pixels.length && { pixels }),
      ...(observedText !== undefined && { observedText }), ...(observedOption && { observedOption }), ...(layoutProblem && { layoutProblem }),
      ...(layoutIssue && { layoutIssue }) };
  }, observeGameLogs(origin, expectedLogs, logs));
}

async function compareExits(chromium, executable, server, plan, guard) {
  const { route, file, event, action, expected, reportId } = plan.cinematicReturn;
  const origin = { ...server, sceneUrl: server.assets + 'gb-cinematics/' + file };
  const steps = [...route, { operation: 'expect exit' }, action, expected];
  const trials = [];
  const errors = [];
  let frame;
  for (const skip of [false, true]) {
    guard();
    const result = await playtest(chromium, executable, origin,
      { profile: plan.profile, steps, cinematicReturn: { ...plan.cinematicReturn, skip } }, null, guard);
    guard();
    const problem = result.outcome === 'passed' ? undefined : result.sceneProblem ||
      (result.errors.length ? 'A browser error interrupted the test.' :
        result.passed < route.length ? `The game stopped on approach step ${result.passed + 1}.` :
        result.passed === route.length ? 'The clip or its exit could not be confirmed. Check playback, duration and Skip.' :
        result.passed === route.length + 1 ? 'The first control was unavailable. Check its label, focus and position.' :
        'The expected change did not appear after the move. Check the game state and controls.');
    const color = result.pixels?.find(pixel => pixel.step === steps.length)?.color;
    trials.push({ skip, problem, ...(color && { color }) });
    errors.push(...result.errors);
    if (!frame || frame.outcome === 'passed') frame = result;
  }
  const passed = trials.filter(item => !item.problem).length;
  return { outcome: passed === 2 ? 'passed' : 'failed', total: 2, passed, errors,
    browserVersion: frame.browserVersion, screenshot: frame.screenshot,
    cinematicReturn: { event, action, expected, reportId, trials, frame: trials[0].problem ? 'Watch' : 'Skip',
      ...(plan.cinematicReturn.baseline && { baseline: plan.cinematicReturn.baseline }) } };
}

export function createBrowserQaRunner({ jobs, webBuilds, workbenchFiles, getRevision, getCandidate, executable, footage, backends, visionBackend }) {
  const players = new Map(backends);
  if (visionBackend) players.set('@vision', visionBackend);
  if (!isAbsolute(executable)) throw new Error('Set GAMEBRAIN_BROWSER_EXECUTABLE to the absolute path to Chromium or Chrome.');
  async function ready() {
    if (!(await stat(executable)).isFile()) return false;
    await access(executable, constants.X_OK);
    return Boolean((await import('playwright-core')).chromium);
  }
  async function perform(job) {
    let plan = job.input.browserQa;
    const target = plan.candidate ? getCandidate(plan.projectId, plan.revisionId) : getRevision(plan.projectId, plan.revisionId);
    if (!target) throw new Error('The approved staged build was not available for retest.');
    const { build } = target;
    if (build.id !== plan.buildId || webBuildFingerprint(build) !== plan.manifestSha256) throw new Error('The approved browser revision changed. Draft a new playtest.');
    if (plan.recordOf) {
      const report = jobs.get(plan.projectId, plan.recordOf);
      if (report.outcome !== 'passed' || report.revisionId !== plan.revisionId || report.manifestSha256 !== plan.manifestSha256 ||
          report.profile !== plan.profile || !isDeepStrictEqual(report.steps, plan.steps)) {
        throw new Error('The recording no longer matches its source playtest.');
      }
    }
    const baseline = plan.film && plan.baselineReport ? jobs.get(plan.projectId, plan.baselineReport) : null;
    if (baseline && (baseline.outcome !== 'failed' || !baseline.film?.failure || baseline.revisionId !== plan.baselineRevision ||
      (plan.originalFilmCheck !== undefined && plan.originalFilmCheck !== baseline.film.failure) ||
      baseline.manifestSha256 !== webBuildFingerprint(getRevision(plan.projectId, plan.baselineRevision).build))) {
      throw new Error('The original playable film check differs from its saved report. Draft a new retest.');
    }
    await webBuilds.verify(build);
    if (plan.courierRun) {
      if (build.modelTrial?.courierVersion !== courierVersion) throw new Error('The courier rules changed. Build a new flight.');
      plan = { ...plan, steps: courierChecks(build.modelTrial.courier, plan.courierRun) };
    }
    if (plan.storyRun) {
      const game = await readStory(webBuilds, build);
      const steps = storyChecks(game, plan.storyRun, plan.profile);
      plan = { ...plan, steps, ...(plan.record && { pauseMs: !plan.opening && game.turns.length === 6 ? 1800 : 3500 }) };
    }
    const { chromium } = await import('playwright-core');
    if (plan.cinematicReturn) {
      const { requestId, scopeId, start, ...check } = plan.cinematicReturn;
      const { action, expected, ...route } = check;
      const matches = check.baseline
        ? isDeepStrictEqual(retestPlan(jobs, plan.projectId, check.baseline.id, plan.revisionId), check)
        : isDeepStrictEqual(eventRoute(build, jobs.get(plan.projectId, route.reportId)), route);
      if (plan.steps || plan.record || plan.profile !== route.profile || !matches) {
        throw new Error('The event rehearsal changed. Reopen Canvas to test both exits.');
      }
    }
    const eventName = plan.steps?.find(step => step.operation === 'expect event')?.value;
    const server = await servePlaytest(webBuilds, build, eventName);
    let result, playerTrace, playerSheet;
    async function saveSheet() {
      if (playerSheet) playerTrace.sheet = await workbenchFiles.save(
        new File([playerSheet], 'moves.jpg', { type: 'image/jpeg' }), saved => saved);
    }
    const guard = (plan.player || plan.cinematicReturn) && (() => jobs.checkPlayer(job));
    try {
      if (plan.player) {
        guard();
        const attempt = await usePlaytest(chromium, executable, server, plan.profile,
          session => playAsAgent(session, plan, players, guard));
        playerTrace = attempt.trace;
        await webBuilds.verify(build);
        guard();
        playerSheet = attempt.sheet;
        if (!attempt.steps) {
          await saveSheet();
          return { status: 'completed', answer: playerTrace.reason + ' No QA verdict. Review the attempt in this mission.', data: { playerTrace } };
        }
        plan = { ...plan, steps: attempt.steps };
      }
      const startupLogs = [];
      const expected = new Set(plan.readyLog ? [plan.readyLog] : []);
      result = plan.inspect ? await usePlaytest(chromium, executable, server, plan.profile, async ({ frame, page, errors }) => {
        if (plan.readyLog && !await waitForLog(startupLogs, plan.readyLog)) throw new Error('The game did not emit the expected startup message.');
        if (plan.visual) {
          const captured = await inspectCanvas(frame, page, plan.profile);
          if (errors.length) throw new Error('The game reported an error before canvas inspection finished.');
          return captured;
        }
        const controls = await inspectControls(frame, plan.profile);
        if (errors.length || !controls.length) throw new Error('The build did not expose testable controls. Use manual steps for this revision.');
        return controls;
      }, observeGameLogs(server, expected, startupLogs)) : plan.film
        ? await usePlaytest(chromium, executable, server, plan.profile, session => checkPlayableFilm(session, server.assets, plan.profile, baseline?.film))
        : plan.cinematicReturn ? await compareExits(chromium, executable, server, plan, guard)
        : await playtest(chromium, executable, server, plan, footage, guard);
    }
    finally { await server.stop(); }
    await webBuilds.verify(build);
    if (plan.inspect) {
      if (plan.visual) {
        const { controls, width, height, screenshot } = result;
        const image = await workbenchFiles.save(new File([screenshot], 'canvas.png', { type: 'image/png' }), saved => saved);
        return { status: 'completed', answer: `Captured the ${width} × ${height} canvas from the saved build.`,
          data: { browserQaInventory: { manifestSha256: plan.manifestSha256, controls, frame: { width, height, image } } } };
      }
      return { status: 'completed', answer: 'Observed ' + result.length + ' visible elements or controls in the saved build.',
        data: { browserQaInventory: { manifestSha256: plan.manifestSha256, controls: result } } };
    }
    const { screenshot, capture, ...evidence } = result;
    if (playerTrace) {
      guard();
      await saveSheet();
      evidence.playerModel = plan.player.ref;
      evidence.steps = plan.steps;
    }
    if (plan.courierRun) {
      evidence.courierRun = plan.courierRun;
      evidence.steps = plan.steps;
    }
    if (plan.storyRun) {
      evidence.storyRun = plan.storyRun;
      evidence.steps = plan.steps;
      if (plan.opening) evidence.opening = true;
      if (plan.record) evidence.pauseMs = plan.pauseMs;
    }
    if (baseline) evidence.film.originalCheck = baseline.film.failure;
    const image = await workbenchFiles.save(new File([screenshot], 'playtest.png', { type: 'image/png' }), snapshot => snapshot);
    if (plan.record && evidence.outcome === 'passed') {
      if (capture?.frames) evidence.clip = await footage.encode(capture).catch(() => null);
      if (!evidence.clip) evidence.recordingError = capture?.error ?? 'No clip saved. Check Chromium, FFmpeg, ffprobe and available storage.';
    }
    const firstFailed = plan.steps?.[evidence.passed];
    const checkName = plan.cinematicReturn ? 'Return to play' : eventName ? 'Event rehearsal without a clip' : plan.film ? 'Playable film QA' : playerTrace ? 'Independent replay' : 'Browser QA';
    const unit = plan.cinematicReturn ? 'exits' : plan.film ? 'scene and choice checks' : 'steps';
    const answer = `${checkName} ${evidence.outcome}. ${evidence.passed} of ${evidence.total} ${unit} passed.` +
      (evidence.cinematicReturn ? '\n' + returnSummary(evidence.cinematicReturn) : '') +
      (evidence.film?.failure ? `\nFirst unfinished check: ${evidence.film.failure}` : '') +
      (firstFailed ? `\nFirst unfinished step: ${browserQaStep(firstFailed)}` : '') +
      (evidence.layoutProblem ? `\n${evidence.layoutProblem}` : '') +
      (evidence.clip ? '\nSaved a private silent MP4 of this playtest.' : '') +
      (evidence.recordingError ? '\n' + evidence.recordingError : '') +
      (evidence.errors.length ? `\nBrowser error: ${evidence.errors[0]}` : '');
    return { status: 'completed', answer, data: { ...(playerTrace && { playerTrace }), browserQa: { ...evidence, ...(firstFailed && { firstFailed }), image,
      profile: plan.profile, revisionId: plan.revisionId,
      manifestSha256: plan.manifestSha256 } } };
  }
  return { ...createLocalWorker({ jobs, perform }), ready, canRecord: Boolean(footage), canPlay: Boolean(players.size),
    visionPlayer: visionBackend?.model };
}
