import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { constants } from 'node:fs';
import { access, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { isAbsolute } from 'node:path';
import { createLocalWorker } from './local-worker.mjs';
import { webBuildFingerprint } from './web-build.mjs';

const profiles = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }
};
const timeout = 3500;

async function servePlaytest(webBuilds, build) {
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
  return { origin, shell: origin + shell, assets: origin + assetPrefix,
    async stop() {
      const closed = once(server, 'close');
      server.close();
      server.closeAllConnections();
      await closed;
    } };
}

async function runStep(frame, step) {
  const locator = frame.locator(`css=${step.selector}`);
  const options = { timeout };
  switch (step.operation) {
    case 'click':
    case 'tap': {
      const [x, y] = step.value?.split(',').map(Number) ?? [];
      await locator[step.operation](x === undefined ? options : { ...options, position: { x, y } });
      break;
    }
    case 'press': await locator.press(step.value, options); break;
    case 'select': await locator.selectOption(step.value, options); break;
    case 'expect visible': await locator.waitFor({ ...options, state: 'visible' }); break;
    default:
      await (await frame.waitForFunction(({ operation, selector, value }) => {
        const matches = document.querySelectorAll(selector);
        if (matches.length !== 1) return false;
        const element = matches[0];
        return operation === 'expect value' ? element.value === value : element.textContent.trim() === value;
      }, step, options)).dispose();
  }
}

async function playtest(chromium, executable, origin, plan) {
  const browser = await chromium.launch({ executablePath: executable, chromiumSandbox: true, timeout: 15_000 });
  try {
    const context = await browser.newContext({ ...profiles[plan.profile], serviceWorkers: 'block', acceptDownloads: false });
    await context.route('**/*', route => {
      const target = route.request().url();
      return target === origin.shell || target.startsWith(origin.assets) ? route.continue() : route.abort();
    });
    await context.routeWebSocket('**/*', socket => socket.close());
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => { if (errors.length < 4) errors.push(error.message.slice(0, 200)); });
    const [gameResponse, opening] = await Promise.all([
      page.waitForResponse(response => response.url() === origin.assets && response.request().isNavigationRequest(), { timeout: 15_000 }),
      page.goto(origin.shell, { timeout: 15_000 })
    ]);
    const frame = page.frames().find(candidate => candidate.parentFrame() === page.mainFrame() && candidate.url() === origin.assets);
    if (!opening?.ok() || !gameResponse.ok() || !frame) throw new Error('The saved browser revision did not open in the playtest frame.');
    let passed = 0;
    for (const step of plan.steps) {
      try { await runStep(frame, step); } catch { break; }
      passed++;
      if (errors.length) break;
    }
    const screenshot = await page.screenshot({ type: 'png', timeout: 5000 });
    return { outcome: passed === plan.steps.length && !errors.length ? 'passed' : 'failed', passed,
      total: plan.steps.length, errors, browserVersion: browser.version(), screenshot };
  } finally {
    await browser.close();
  }
}

export function createBrowserQaRunner({ jobs, webBuilds, workbenchFiles, getRevision, executable }) {
  if (!isAbsolute(executable)) throw new Error('Set GAMEBRAIN_BROWSER_EXECUTABLE to the absolute path to Chromium or Chrome.');
  async function ready() {
    if (!(await stat(executable)).isFile()) return false;
    await access(executable, constants.X_OK);
    return Boolean((await import('playwright-core')).chromium);
  }
  async function perform(job) {
    const plan = job.input.browserQa;
    const { build } = getRevision(plan.projectId, plan.revisionId);
    if (build.id !== plan.buildId || webBuildFingerprint(build) !== plan.manifestSha256) throw new Error('The approved browser revision changed. Draft a new playtest.');
    await webBuilds.verify(build);
    const { chromium } = await import('playwright-core');
    const server = await servePlaytest(webBuilds, build);
    let result;
    try { result = await playtest(chromium, executable, server, plan); }
    finally { await server.stop(); }
    await webBuilds.verify(build);
    const { screenshot, ...evidence } = result;
    const image = await workbenchFiles.save(new File([screenshot], 'playtest.png', { type: 'image/png' }), snapshot => snapshot);
    const firstFailed = plan.steps[evidence.passed];
    const answer = `Browser QA ${evidence.outcome}. ${evidence.passed} of ${evidence.total} steps passed.` +
      (firstFailed ? `\nFirst unfinished step: ${[firstFailed.operation, firstFailed.selector, firstFailed.value].filter(Boolean).join(' ')}.` : '') +
      (evidence.errors.length ? `\nBrowser error: ${evidence.errors[0]}` : '');
    return { status: 'completed', answer, data: { browserQa: { ...evidence, ...(firstFailed && { firstFailed }), image,
      profile: plan.profile, revisionId: plan.revisionId,
      manifestSha256: plan.manifestSha256 } } };
  }
  return { ...createLocalWorker({ jobs, perform }), ready };
}
