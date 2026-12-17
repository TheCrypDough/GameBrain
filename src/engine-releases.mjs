import { StudioError } from './studio-fields.mjs';

// A release notice describes a target, never a measurement of a workstation.
// Store the dated reference in each study so later catalog edits cannot change it.
export const releaseCheckDate = '2026-12-17';
const releases = {
  Unity: ['6000.7.1f1', 'Unity 6.7 LTS', 'https://unity.com/releases/editor/whats-new/6000.7.1f1'],
  Unreal: ['5.9.0', 'Unreal Engine 5.9', 'https://forums.unrealengine.com/t/unreal-engine-5-9-released/2880274'],
  Godot: ['4.8', 'Godot 4.8 stable', 'https://godotengine.org/download/archive/4.8-stable/'],
  'Three.js': ['0.187.0', 'Three.js r187', 'https://github.com/mrdoob/three.js/releases/tag/r187'],
  Blender: ['5.3.1', 'Blender 5.3.1', 'https://download.blender.org/release/Blender5.3/']
};

export function releaseReference(product) {
  if (!Object.hasOwn(releases, product)) return;
  const [version, label, source] = releases[product];
  return { version, label, source, checked: releaseCheckDate };
}

export const previousUnityEditors = Object.freeze(['6000.7.0f1', '6000.6.12f1']);
export const previousEditors = Object.freeze({ unity: previousUnityEditors[0], unreal: '5.8.4', godot: '4.7.2' });
const editors = { unity: 'Unity', unreal: 'Unreal', godot: 'Godot' };
export const legacyUnrealPreview = '5.9.0';

export function editorTarget(engine, { version, channel = 'stable' } = {}) {
  if (!Object.hasOwn(editors, engine)) throw new StudioError('Select an editor.', 400);
  const name = editors[engine];
  const current = releaseReference(name).version;
  if (version === undefined) version = current;
  const earlier = engine === 'unity' ? previousUnityEditors : [previousEditors[engine]];
  if (channel === 'stable' && (version === current || earlier.includes(version))) return { version, channel };
  if (engine === 'unreal' && channel === 'preview' && version === legacyUnrealPreview) return { version, channel };
  throw new StudioError(`Choose a listed ${name} version and release channel.`, 400);
}

export function downloadTarget(engine, params) {
  const versions = params.getAll('version');
  const channels = params.getAll('channel');
  if (versions.length > 1 || channels.length > 1 || params.getAll('format').length > 1) {
    throw new StudioError('Choose a single editor target.', 400);
  }
  const [version] = versions;
  const archived = engine === 'unreal-preview';
  // Existing 5.9 links predate general availability. Only an explicit stable
  // channel changes their meaning. The default Unreal link follows stable.
  const oldLink = engine === 'unreal' && version === legacyUnrealPreview && !channels.length;
  if (archived && channels.length && channels[0] !== 'preview') throw new StudioError('Choose the preview channel.', 400);
  return editorTarget(archived ? 'unreal' : engine, {
    version: version ?? (archived ? legacyUnrealPreview : undefined),
    channel: archived || oldLink ? 'preview' : channels[0]
  });
}
