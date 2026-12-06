import { filmChoiceLimit, filmSceneLimit } from './playable-film.mjs';

const timeout = 7000;
const playerScene = /^s(?:[1-9]|1[0-6])$/u;
const clipPath = /^media\/[0-9a-f-]{36}\.mp4$/u;
const captionPath = /^media\/[0-9a-f]{64}\.vtt$/u;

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
  const paths = new Map([[film.opening, []]]);
  for (const [id, path] of paths) {
    for (const choice of scenes.get(id).choices) {
      if (!paths.has(choice.next)) paths.set(choice.next, [...path, choice]);
    }
  }
  if (paths.size !== scenes.size) throw new Error('The saved opening cannot reach every scene.');
  return { paths, scenes };
}

async function screenScene(frame, scene) {
  await (await frame.waitForFunction(({ label, clip, captions }) => {
    const video = document.querySelector('#screen video');
    const track = video?.querySelector('track');
    return document.getElementById('scene-title')?.textContent === label &&
      video?.getAttribute('src') === clip && !video.error && video.videoWidth > 0 && video.currentTime > 0 &&
      (captions ? track?.getAttribute('src') === captions.path && track.srclang === captions.language &&
        track.label === captions.label && track.readyState === 2 && track.track.cues?.length > 0 : !track);
  }, scene, { timeout })).dispose();
  const decision = frame.locator('#decision');
  const expectedTitle = scene.choices.length ? 'Choose what happens next' : 'The end';
  await frame.locator('#screen video').evaluate(video => {
    if (!video.ended && video.duration - video.currentTime > 0.2) video.currentTime = video.duration - 0.15;
  });
  await decision.getByRole('heading', { name: expectedTitle, exact: true }).waitFor({ timeout });
  const labels = await decision.getByRole('button').allTextContents();
  const expectedLabels = scene.choices.length ? scene.choices.map(choice => choice.label) : ['Start over'];
  if (JSON.stringify(labels) !== JSON.stringify(expectedLabels)) throw new Error('The player displayed the wrong scene choices.');
}

export async function checkPlayableFilm({ frame, page, errors, browserVersion }, assetUrl, profile) {
  const coverage = [];
  const seen = new Set();
  let total = 1;
  let checking = 'Open the saved playable film.';
  let failure;
  const activate = button => button[profile === 'phone' ? 'tap' : 'click']({ timeout });
  try {
    const film = JSON.parse(await frame.locator('#film').textContent({ timeout }));
    const { paths, scenes } = routes(film);
    total = scenes.size + [...scenes.values()].reduce((count, scene) => count + Math.max(scene.choices.length, 1), 0);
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
    const select = label => activate(decision.getByRole('button', { name: label, exact: true }));
    let started = false;
    for (const [id, path] of paths) {
      const scene = scenes.get(id);
      const choices = scene.choices.length ? scene.choices : [{ label: 'Start over', next: film.opening }];
      for (const choice of choices) {
        checking = `Reach ${scene.label} from the opening.`;
        if (started && !(await frame.goto(assetUrl, { timeout: 15_000 }))?.ok()) throw new Error('Could not reopen the saved film.');
        await activate(frame.getByRole('button', { name: 'Start film', exact: true }));
        started = true;
        await play(film.opening);
        for (const step of path) {
          await select(step.label);
          await play(step.next);
        }
        const target = scenes.get(choice.next);
        checking = `Play ${target.label} after choosing ${choice.label} in ${scene.label}.`;
        await select(choice.label);
        await play(choice.next);
        coverage.push({ scene: scene.label, choice: choice.label, target: target.label });
      }
    }
  } catch {
    failure = checking;
  }
  return { outcome: failure ? 'failed' : 'passed', passed: coverage.length, total, errors, browserVersion,
    screenshot: await page.screenshot({ type: 'png', timeout: 5000 }), film: { coverage, ...(failure && { failure }) } };
}
