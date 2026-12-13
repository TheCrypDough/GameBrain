import { filmChoiceLimit, filmSceneLimit, validateFilmTiming } from './playable-film.mjs';

const timeout = 7000;
const playerScene = /^s(?:[1-9]|1[0-6])$/u;
const clipPath = /^media\/[0-9a-f-]{36}\.mp4$/u;
const captionPath = /^media\/[0-9a-f]{64}\.vtt$/u;
const openFilm = { description: 'Open the saved playable film.' };

function routes(film) {
  if (!Array.isArray(film?.scenes) || !film.scenes.length || film.scenes.length > filmSceneLimit) {
    throw new Error('The player did not expose a valid saved film.');
  }
  const scenes = new Map(film.scenes.map(scene => [scene?.id, scene]));
  if (scenes.size !== film.scenes.length || !scenes.has(film.opening) || film.scenes.some(scene =>
    !playerScene.test(scene?.id) || typeof scene.label !== 'string' || !scene.label || !clipPath.test(scene.clip) ||
    (scene.captions && !captionPath.test(scene.captions.path)) || !Array.isArray(scene.choices) ||
    scene.choices.length > filmChoiceLimit || scene.choices.some(choice =>
      typeof choice?.label !== 'string' || !choice.label || !scenes.has(choice.next)))) {
    throw new Error('The player did not expose a valid saved scene and choice list.');
  }
  validateFilmTiming(scenes);
  const paths = new Map([[film.opening, []]]);
  for (const [id, path] of paths) {
    for (const choice of scenes.get(id).choices) {
      if (!paths.has(choice.next)) paths.set(choice.next, [...path, { ...choice, from: id }]);
    }
  }
  if (paths.size !== scenes.size) throw new Error('The saved opening cannot reach every scene.');
  return { paths, scenes };
}

function sceneChoices(film, scene) {
  if (scene.timing) return [...scene.choices, { next: scene.timing.next, withoutInput: true }];
  return scene.choices.length ? scene.choices : [{ label: 'Start over', next: film.opening }];
}

function choiceCheck(scenes, from, { label, next, withoutInput }) {
  const scene = scenes.get(from);
  const target = scenes.get(next);
  if (withoutInput) {
    const { mode, seconds } = scene.timing;
    const trigger = mode === 'after' ? `after a ${seconds}-second hold` : `at the cut (last ${seconds} seconds)`;
    return { description: `Play ${target.label} without input in ${scene.label} ${trigger}.`,
      key: JSON.stringify(['no-input', from, next, mode, seconds]) };
  }
  return { description: `Play ${target.label} after choosing ${label} in ${scene.label}.`, key: JSON.stringify([from, label, next]) };
}

function preservesCheck(film, scenes, opening, baseline) {
  const checks = [openFilm, opening];
  for (const scene of scenes.values()) {
    // Reports from older players recorded just this description when a route failed.
    checks.push({ description: `Reach ${scene.label} from the opening.` });
    for (const choice of sceneChoices(film, scene)) checks.push(choiceCheck(scenes, scene.id, choice));
  }
  return checks.filter(check => check.description === baseline.failure &&
    (!baseline.checkKey || check.key === baseline.checkKey)).length === 1;
}

async function screenScene(frame, scene) {
  await (await frame.waitForFunction(({ id, label, clip, captions }) => {
    const video = document.querySelector('#screen video');
    const track = video?.querySelector('track');
    const playing = document.getElementById('screen')?.dataset.scene;
    return (!playing || playing === id) && document.getElementById('scene-title')?.textContent === label &&
      video?.getAttribute('src') === clip && !video.error && video.videoWidth > 0 && video.currentTime > 0 &&
      (captions ? track?.getAttribute('src') === captions.path && track.srclang === captions.language &&
        track.label === captions.label && track.readyState === 2 && track.track.cues?.length > 0 : !track);
  }, scene, { timeout })).dispose();
  const decision = frame.locator('#decision');
  const expectedTitle = scene.choices.length ? 'Choose what happens next' : 'The end';
  // Stop inside the selection window so even a short clip can be tested
  // reliably. The actual media end still performs the transition.
  await frame.locator('#screen video').evaluate((video, moving) => {
    if (moving) {
      video.pause();
      video.currentTime = Math.max(0, video.duration - 0.75);
    } else if (!video.ended && video.duration - video.currentTime > 0.2) video.currentTime = video.duration - 0.15;
  }, scene.timing?.mode === 'during');
  await decision.getByRole('heading', { name: expectedTitle, exact: true }).waitFor({ timeout });
  const labels = await decision.getByRole('button').allTextContents();
  const expectedLabels = scene.choices.length ? scene.choices.map(choice => choice.label) : ['Start over'];
  if (JSON.stringify(labels) !== JSON.stringify(expectedLabels)) throw new Error('The player displayed the wrong scene choices.');
}

export async function checkPlayableFilm({ frame, page, errors, browserVersion }, assetUrl, profile, baseline) {
  const coverage = [];
  const seen = new Set();
  let total = 1;
  let checking = openFilm;
  let failure;
  const activate = button => button[profile === 'phone' ? 'tap' : 'click']({ timeout });
  try {
    const film = JSON.parse(await frame.locator('#film').textContent({ timeout }));
    const { paths, scenes } = routes(film);
    total = scenes.size + [...scenes.values()].reduce((count, scene) => count + sceneChoices(film, scene).length, 0);
    const opening = { description: `Play ${scenes.get(film.opening).label} from the opening.`, key: film.opening };
    if (baseline && !preservesCheck(film, scenes, opening, baseline)) {
      checking = { description: `Restore the original check before retesting. ${baseline.failure}` };
      throw new Error(checking.description);
    }
    async function play(id) {
      const scene = scenes.get(id);
      await screenScene(frame, scene);
      if (errors.length) throw new Error('The player reported a script error.');
      if (!seen.has(id)) {
        coverage.push({ scene: scene.label });
        seen.add(id);
      }
    }
    const decision = frame.locator('#decision');
    async function follow(from, step) {
      checking = choiceCheck(scenes, from, step);
      const { timing } = scenes.get(from);
      const held = timing?.mode === 'after';
      if (!step.withoutInput) await activate(decision.getByRole('button', { name: step.label, exact: true }));
      if (timing) {
        if (!held) await frame.locator('#screen video').evaluate(video => video.play());
        const extra = step.withoutInput && held ? timing.seconds * 1000 : 0;
        await (await frame.waitForFunction(id => document.getElementById('screen').dataset.scene === id,
          step.next, { timeout: timeout + extra })).dispose();
      }
      await play(step.next);
    }
    let started = false;
    for (const [id, path] of paths) {
      const scene = scenes.get(id);
      for (const choice of sceneChoices(film, scene)) {
        checking = openFilm;
        if (started && !(await frame.goto(assetUrl, { timeout: 15_000 }))?.ok()) throw new Error('Could not reopen the saved film.');
        checking = opening;
        await activate(frame.getByRole('button', { name: 'Start film', exact: true }));
        started = true;
        await play(film.opening);
        for (const step of path) await follow(step.from, step);
        const target = scenes.get(choice.next);
        await follow(id, choice);
        coverage.push({ scene: scene.label, target: target.label, ...(choice.withoutInput
          ? { withoutInput: true, seconds: scene.timing.seconds, mode: scene.timing.mode } : { choice: choice.label }) });
      }
    }
  } catch {
    failure = checking.description;
  }
  return { outcome: failure ? 'failed' : 'passed', passed: coverage.length, total, errors, browserVersion,
    screenshot: await page.screenshot({ type: 'png', timeout: 5000 }),
    film: { coverage, ...(failure && { failure, ...(checking.key && { checkKey: checking.key }) }) } };
}
