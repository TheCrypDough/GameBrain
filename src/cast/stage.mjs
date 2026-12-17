import * as T from './three.module.js';
import { acting, makeCharacter, performance as animate } from './model.mjs';
import { cueControls } from './cues.mjs';

const find = name => document.querySelector('[data-' + name + ']');
const form = document.querySelector('#cast-form');
const canvas = document.querySelector('#portrait');
const notice = find('render-info');
const audio = find('take');
const voice = form.elements.voiceId;
const report = find('take-info');
const pose = form.elements.pose;
const scrub = find('scrub');
const play = find('gesture');
const turn = find('turn');
const light = find('light');
const face = find('face');

function portrait() {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1.85, 1.85, 3.6, -.1, .1, 60);
  camera.position.set(0, 0, 9);
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(1024, 1024, false);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.21;
  const sky = new T.HemisphereLight('#ffe4dd', '#4c548a', 1.04);
  scene.add(sky);
  function directional(color, power, x, y, z) {
    const source = new T.DirectionalLight(color, power);
    source.position.set(x, y, z);
    scene.add(source);
    return source;
  }
  const key = directional('#ffe6bf', 2.65, -3.5, 4, 4);
  const rim = directional('#ffc454', 3.6, -3.4, 2, -3.2);
  const fill = directional('#90dbff', 3.2, 3.4, 1, -2);
  const setups = {
    dusk: ['#ffe4dd', '#4c548a', 1.04, '#ffe6bf', '#ffc454', '#90dbff'],
    sun: ['#e2f6ff', '#ffe5bf', 1.53, '#fff4da', '#faffff', '#9ee1ff'],
    stage: ['#fcf5e4', '#656680', 1.15, '#ffebe5', '#db8bbf', '#f9cb9f']
  };
  function lights() {
    const [top, floor, intensity, main, left, right] = setups[light.value];
    sky.color.set(top);
    sky.groundColor.set(floor);
    sky.intensity = intensity;
    key.color.set(main);
    rim.color.set(left);
    fill.color.set(right);
    canvas.parentNode.dataset.castBackground = light.value;
  }
  let rig, mixer;
  function reset() {
    if (!rig) return;
    mixer.stopAllAction();
    mixer.uncacheRoot(rig.base);
    scene.remove(rig.base);
    const materials = new Set();
    rig.base.traverse(obj => {
      if (!obj.isMesh) return;
      obj.geometry.dispose();
      materials.add(obj.material);
    });
    materials.forEach(mat => mat.dispose());
  }
  function build(levels, gesture, expression) {
    reset();
    const look = Object.fromEntries(new FormData(form));
    if (expression) look.expression = expression;
    rig = makeCharacter(T, look);
    scene.add(rig.base);
    mixer = new T.AnimationMixer(rig.base);
    mixer.clipAction(animate(T, rig, gesture, levels)).play();
    find('pose').textContent = acting[gesture][0];
  }
  function render() {
    const frame = Number(scrub.value);
    const zoom = face.checked ? 2.35 : 1;
    if (camera.zoom !== zoom) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
    }
    find('frame').textContent = String(frame).padStart(2, '0') + ' / 96';
    mixer.setTime((frame - 1) / 24);
    rig.base.rotation.y = Number(turn.value) * Math.PI / 180;
    renderer.render(scene, camera);
  }
  lights();
  return { build, render, lights, close() { reset(); renderer.dispose(); } };
}

// A conversation can still be rehearsed in text if WebGL is unavailable.
function conversation() {
  for (const outfit of form.querySelectorAll('[data-outfit]')) {
    outfit.addEventListener('click', () => {
      for (const [field, value] of Object.entries(JSON.parse(outfit.dataset.outfit))) form.elements[field].value = value;
      form.elements.wardrobe.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  const panel = find('scene');
  if (!panel) return {};
  const choices = [...panel.querySelectorAll('[data-answer]')];
  const replay = find('replay');
  let answer = '';
  let change;
  function update() {
    find('speaker').textContent = answer ? 'Reply ' + answer : 'Opening line';
    find('line').textContent = form.elements[answer ? 'reply' + answer : 'greeting'].value;
    for (const button of choices) {
      const key = button.dataset.answer;
      const line = form.elements['choice' + key].value.trim();
      button.textContent = line || 'Choice ' + key;
      button.disabled = !line || !form.elements['reply' + key].value.trim();
      button.setAttribute('aria-pressed', String(answer === button.dataset.answer));
    }
    replay.hidden = !answer;
  }
  function choose(key) {
    answer = key;
    update();
    if (!key) choices[0].focus({ preventScroll: true });
    change?.();
  }
  for (const button of choices) button.addEventListener('click', () => choose(button.dataset.answer));
  replay.addEventListener('click', () => choose(''));
  form.querySelector('[data-scene-choices]').addEventListener('input', update);
  update();
  return {
    get reaction() { return answer && form.elements['pose' + answer].value; },
    get expression() { return answer && form.elements['expression' + answer].value; },
    onChange(callback) { change = callback; }
  };
}

function start(dialogue) {
  const stage = portrait();
  let levels = audio.dataset.levels ? JSON.parse(audio.dataset.levels) : null;
  let marks = audio.dataset.cueList ? JSON.parse(audio.dataset.cueList) : [];
  const poses = find('import-poses');
  let second = poses && JSON.parse(poses.dataset.importPoses);
  let rate = '24';
  let clip;
  let startTime, pending, cursor, animation, playing;
  const controls = cueControls({
    box: find('lip-check'), face, scrub, seek, redraw: stage.render,
    stop() { if (clip) seek(clip.frame); },
    replay(span) {
      if (clip) return seek(clip.frame);
      seek(span.start);
      clip = span;
      controls.playing(true);
      play.click();
    }
  });
  function seek(frame) {
    pause();
    scrub.value = String(frame);
    controls.update();
    stage.render();
  }
  function pause() {
    clip = undefined;
    controls.playing(false);
    playing = false;
    cancelAnimationFrame(animation);
    audio.pause();
    play.textContent = 'Play take';
  }
  function tick() {
    if (!playing) return;
    let seconds = (performance.now() - startTime) / 1000;
    if (!dialogue.reaction && levels && !audio.ended && !audio.paused) {
      seconds = audio.currentTime;
      startTime = performance.now() - seconds * 1000;
    }
    if (clip && seconds >= clip.stop) return seek(clip.frame);
    const frame = Math.min(96, Math.floor(seconds * 24) + 1);
    if (frame !== Number(scrub.value)) {
      scrub.value = frame;
      controls.update();
      stage.render();
    }
    if (seconds >= 4) return pause();
    animation = requestAnimationFrame(tick);
  }
  play.addEventListener('click', () => {
    if (playing) return pause();
    if (scrub.value === '96') scrub.value = '1';
    playing = true;
    play.textContent = 'Pause';
    const offset = (Number(scrub.value) - 1) / 24;
    startTime = performance.now() - offset * 1000;
    if (!dialogue.reaction && levels && !(offset >= audio.duration)) {
      audio.currentTime = offset;
      void audio.play().catch(() => {
        if (playing && !dialogue.reaction) report.textContent = 'Audio playback failed. Showing the saved movement silently.';
      });
    }
    tick();
  });
  function applyPose() {
    const track = dialogue.reaction ? null : rate === '30' ? second : levels;
    if (poses) {
      poses.hidden = find('rate-help').hidden = !second || Boolean(dialogue.reaction);
      for (const button of poses.querySelectorAll('[data-bake]')) {
        button.setAttribute('aria-pressed', String(button.dataset.bake === rate));
      }
    }
    controls.set(track, marks);
    stage.build(track, dialogue.reaction || pose.value, dialogue.expression);
    stage.render();
  }
  for (const button of poses?.querySelectorAll('[data-bake]') ?? []) {
    button.addEventListener('click', () => {
      if (!second || dialogue.reaction || button.dataset.bake === rate) return;
      // Only the measured mouth tracks change. The voice and clip clock
      // keep running, including during a one-second replay.
      rate = button.dataset.bake;
      applyPose();
    });
  }
  const rebuild = () => {
    pause();
    applyPose();
  };
  dialogue.onChange?.(() => {
    scrub.value = '1';
    rebuild();
    if (dialogue.reaction && !matchMedia('(prefers-reduced-motion: reduce)').matches) play.click();
  });
  function selectVoice() {
    if (!voice?.value) return audio.removeAttribute('src');
    audio.src = voice.selectedOptions[0].dataset.source;
  }
  async function timing() {
    pause();
    levels = null;
    selectVoice();
    const version = voice.value;
    const key = ++pending;
    report.textContent = version ? 'Checking speech timing…' : '';
    play.disabled = find('save').disabled = Boolean(version);
    rebuild();
    if (!version) return;
    try {
      const response = await fetch(form.action + '/timing', {
        method: 'POST', headers: { Accept: 'application/json' }, body: new URLSearchParams({ voiceId: version })
      });
      const data = await response.json();
      if (key !== pending) return;
      if (!response.ok || !data.levels) throw new Error(data.error);
      levels = data.levels;
      marks = data.marks;
      report.textContent = levels.width ? 'Speech sounds mapped. Watch for a closed mouth on m, p and b.' :
        'Voice timing ready. Play the take to check it.';
      play.disabled = find('save').disabled = false;
      rebuild();
    } catch (error) {
      if (key !== pending) return;
      report.textContent = (error.message || 'Could not check timing.') + ' Choose another take or no voice.';
    }
  }
  pending = 0;
  selectVoice();
  rebuild();
  const lipCheck = find('lip-check');
  if (scrub.hasAttribute('data-marked')) {
    if (poses) face.checked = true;
    lipCheck.open = true;
  }
  if (poses) lipCheck.addEventListener('toggle', () => {
    if (!lipCheck.open && rate !== '24') {
      rate = '24';
      rebuild();
    }
  });
  form.addEventListener('change', event => {
    if (second && event.target.matches('select:not([name="output"])')) {
      second = null;
      rate = '24';
    }
    if (event.target === voice) void timing();
    else if (event.target.matches('select:not([name="output"])')) rebuild();
  });
  scrub.addEventListener('input', () => seek(scrub.value));
  turn.addEventListener('input', stage.render);
  find('home').addEventListener('click', () => { turn.value = '0'; stage.render(); });
  light.addEventListener('change', () => { stage.lights(); stage.render(); });
  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    cursor = { x: event.clientX, turn: Number(turn.value) };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('lostpointercapture', () => { cursor = null; });
  canvas.addEventListener('pointermove', event => {
    if (!cursor || !canvas.hasPointerCapture(event.pointerId)) return;
    turn.value = cursor.turn + 240 * (event.clientX - cursor.x) / canvas.clientWidth;
    stage.render();
  });
  find('png').addEventListener('click', () => {
    pause();
    stage.render();
    canvas.toBlob(blob => {
      if (!blob) { notice.textContent = 'PNG unavailable. Check the preview.'; return; }
      const anchor = document.createElement('a');
      anchor.href = URL.createObjectURL(blob);
      anchor.download = 'portrait-' + scrub.value.padStart(2, '0') + '.png';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(anchor.href), 20000);
    }, 'image/png');
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
  window.addEventListener('pagehide', event => { pause(); if (!event.persisted) stage.close(); });
  const label = find('save').textContent;
  form.addEventListener('submit', () => { pause(); find('save').textContent = 'Saving…'; });
  window.addEventListener('pageshow', () => { find('save').textContent = label; });
  play.disabled = find('home').disabled = find('png').disabled = false;
  notice.textContent = '';
}

try { start(conversation()); }
catch {
  notice.textContent = 'The 3D preview needs WebGL 2. You can still choose a design and save the model.';
}
