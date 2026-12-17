import { readFile } from 'node:fs/promises';
import { StudioError } from '../studio-fields.mjs';
import { reviewMarks } from './sync.mjs';

const runtime = ['project.godot', 'main.tscn', 'main.gd', 'actor.gd', 'smoke.gd', 'README.md'];
const json = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
const changed = () => new StudioError('Reopen the saved performance and check its Library pins.', 409);

export function rehearsalMarks(settings) {
  const marks = reviewMarks(settings);
  return marks.length ? marks : [{ frame: 48, label: 'Gesture' }];
}

// The engine gets only the numeric tracks and the labels generated in Studio.
// Keep even a voiced performance useful without distributing the recording.
function measurements(settings, mark, sound) {
  const { levels } = settings;
  const opening = levels?.opening ?? levels ?? [];
  const width = levels?.width ?? [];
  const valid = (samples, min, max) => Array.isArray(samples) && samples.length === 96 &&
    samples.every(value => Number.isInteger(value) && value >= min && value <= max);
  if ((levels && !valid(opening, 0, 100)) || (levels?.width && !valid(width, 60, 115))) throw changed();
  const marks = rehearsalMarks(settings).map(({ label, frame }) => ({ label, frame }));
  const start = marks.findIndex(item => String(item.frame) === mark);
  if (start < 0) throw new StudioError('Choose a mark from this performance.');
  return json({ schema: 1, fps: 24, frames: 96, sound, start, marks, opening, width });
}

export async function rehearsal({ projectId, cardId, fields, store, runner, libraryFiles, authorize }) {
  const { take, mark, recording } = fields;
  const { designs, library } = store;
  function select() {
    authorize();
    const saved = designs.get(projectId, cardId, take ?? '');
    if (!libraryFiles || !saved.hasModel || designs.card(projectId, cardId).version !== saved.card_version) throw changed();
    const model = library.version(saved.modelAsset, saved.model_id);
    if (model.sha256 !== saved.modelHash || model.size > 16 * 1024 * 1024) throw changed();
    let voice;
    if (recording !== undefined) {
      if (!recording || recording !== saved.voice_id || recording !== saved.settings.voice?.id || !runner.portraitWave) throw changed();
      voice = designs.voice(projectId, recording);
      if (voice.sha256 !== saved.settings.voice.sha256) throw changed();
    }
    return { saved, model, voice };
  }

  const { saved, model, voice } = select();
  const files = {
    'performance.json': measurements(saved.settings, mark, Boolean(voice)),
    'gamebrain-godot.json': json({ smokeScript: 'smoke.gd', startupMarker: 'GameBrain performance ready.' })
  };
  for (const name of runtime) {
    const source = await readFile(new URL('./godot/' + name, import.meta.url), 'utf8');
    files[name] = Buffer.from(source.replaceAll('\r\n', '\n'));
  }
  const chunks = [];
  for await (const chunk of libraryFiles.archiveChunks(model)) chunks.push(chunk);
  files['actor.glb'] = Buffer.concat(chunks);
  if (voice) files['take.wav'] = await runner.portraitWave(voice);
  const current = select();
  if (current.saved.fingerprint !== saved.fingerprint || current.model.id !== model.id ||
      current.model.sha256 !== model.sha256 || current.voice?.sha256 !== voice?.sha256) throw changed();
  return files;
}
