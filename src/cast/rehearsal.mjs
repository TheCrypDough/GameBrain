import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { StudioError } from '../studio-fields.mjs';
import { mouthMarks } from './cues.mjs';

const runtime = ['project.godot', 'main.tscn', 'main.gd', 'actor.gd', 'smoke.gd', 'README.md'];
// Pin exactly the built-in runtime we will stage, across queued work and host restarts.
const source = Object.fromEntries(await Promise.all([...runtime, 'measure.gd'].map(async name => {
  const text = await readFile(new URL('./godot/' + name, import.meta.url), 'utf8');
  return [name, text.replaceAll('\r\n', '\n')];
})));
export const performanceRuntime = createHash('sha256').update(JSON.stringify(source)).digest('hex');
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const changed = () => new StudioError('Reopen the saved performance and check its Library pins.', 409);

export function savedCues(settings, result) {
  const marks = mouthMarks(settings.levels, settings.voice?.articulation);
  const peak = result?.measurement?.peak;
  const first = result?.comparison?.first;
  if (first && first !== peak?.frame && !marks.some(item => item.frame === first)) {
    marks.push({ key:'repeat', frame:first, label:'Repeat', hint:'First difference between the two runs at the same import rate.' });
    marks.sort((a,b) => a.frame - b.frame);
  }
  if (peak && !marks.some(item => item.frame === peak.frame)) {
    marks.push({ key:'import', frame:peak.frame, label:'Shift', hint:'Largest change at 30 fps. Check the sound against the original shape here.' });
    marks.sort((a,b) => a.frame - b.frame);
  }
  if (result?.question) {
    const focus = marks.find(item => item.frame === (peak?.frame ?? result.mark.frame));
    if (focus) focus.hint = 'Cinematics lead · ' + result.question;
  }
  return marks;
}

export function rehearsalMarks(settings, result) {
  const marks = savedCues(settings, result);
  return marks.length ? marks : [{ frame: 48, label: 'Gesture' }];
}

// The engine gets only the numeric tracks and the labels generated in Studio.
// Keep even a voiced performance useful without distributing the recording.
function measurements(settings, mark, sound, result) {
  const { levels } = settings;
  const opening = levels?.opening ?? levels ?? [];
  const width = levels?.width ?? [];
  const valid = (samples, min, max) => Array.isArray(samples) && samples.length === 96 &&
    samples.every(value => Number.isInteger(value) && value >= min && value <= max);
  if ((levels && !valid(opening, 0, 100)) || (levels?.width && !valid(width, 60, 115))) throw changed();
  const marks = rehearsalMarks(settings, result).map(({ label, frame }) => ({ label, frame }));
  const start = marks.findIndex(item => String(item.frame) === mark);
  if (start < 0) throw new StudioError('Choose a mark from this performance.');
  return json({ schema: 1, fps: 24, frames: 96, sound, start, marks, opening, width });
}

export function performanceSource({ projectId, cardId, fields, store, runner, libraryFiles, authorize, measure = false }) {
  const { take, recording } = fields;
  const { designs, library } = store;
  authorize();
  const saved = designs.get(projectId, cardId, take ?? '');
  if (!libraryFiles || !saved.hasModel || designs.card(projectId, cardId).version !== saved.card_version) throw changed();
  const model = library.version(saved.modelAsset, saved.model_id);
  if (model.sha256 !== saved.modelHash || model.size > 16 * 1024 * 1024) throw changed();
  let voice;
  if (recording !== undefined) {
    if (measure || !recording || recording !== saved.voice_id || recording !== saved.settings.voice?.id || !runner.portraitWave) throw changed();
    voice = designs.voice(projectId, recording);
    if (voice.sha256 !== saved.settings.voice.sha256) throw changed();
  }
  return { saved, model, voice };
}

export async function rehearsal(options) {
  const { projectId, cardId, fields, store, runner, libraryFiles, measure = false } = options;
  const { take, mark } = fields;
  const { saved, model, voice } = performanceSource(options);
  const result = fields.review && store.missions.syncReviews.resultFor(projectId, cardId, take, fields.review);
  const files = {
    'performance.json': measurements(saved.settings, mark, Boolean(voice), result),
    'gamebrain-godot.json': json({ smokeScript: 'smoke.gd', startupMarker: 'GameBrain performance ready.' })
  };
  for (const name of runtime) files[name] = Buffer.from(source[name]);
  if (measure) files['measure.gd'] = Buffer.from(source['measure.gd']);
  const chunks = [];
  for await (const chunk of libraryFiles.archiveChunks(model)) chunks.push(chunk);
  files['actor.glb'] = Buffer.concat(chunks);
  if (voice) files['take.wav'] = await runner.portraitWave(voice);
  const current = performanceSource(options);
  if (current.saved.fingerprint !== saved.fingerprint || current.model.id !== model.id ||
      current.model.sha256 !== model.sha256 || current.voice?.sha256 !== voice?.sha256) throw changed();
  return files;
}
